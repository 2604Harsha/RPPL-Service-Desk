import email
import hashlib
import imaplib
import logging
import os
import ssl
import time
from datetime import datetime, timedelta
from email import policy
from email.utils import getaddresses, parseaddr

from bs4 import BeautifulSoup
from dotenv import load_dotenv

load_dotenv()

from database import SessionLocal
from email_service import (
    EMAIL_PASSWORD,
    MAILBOX,
    SUPPORT_TICKET_EMAIL,
    create_ticket_from_email,
    is_allowed_sender,
    now,
    send_smtp_email,
)
from models import EmailMessage, EmailOutbox


logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger(__name__)


def env_flag(name, default):
    return os.getenv(name, default).strip().lower() == "true"


IMAP_HOST = os.getenv("IMAP_HOST", "imap.gmail.com")
IMAP_PORT = int(os.getenv("IMAP_PORT", "993"))
POLL_INTERVAL = max(10, int(os.getenv("EMAIL_POLL_INTERVAL", "30")))

MONITOR_INBOX_EMAILS = env_flag("MONITOR_INBOX_EMAILS", "true")
MONITOR_SENT_EMAILS = env_flag("MONITOR_SENT_EMAILS", "true")

INBOX_LOOKBACK_DAYS = max(1, int(os.getenv("INBOX_LOOKBACK_DAYS", "2")))
SENT_LOOKBACK_DAYS = max(0, int(os.getenv("SENT_LOOKBACK_DAYS", "1")))
GMAIL_SENT_FOLDER = os.getenv("GMAIL_SENT_FOLDER", "[Gmail]/Sent Mail")


def connect_mailbox():
    if not MAILBOX or not EMAIL_PASSWORD:
        raise RuntimeError("Set MAILBOX and EMAIL_PASSWORD in .env")

    mailbox = imaplib.IMAP4_SSL(
        IMAP_HOST,
        IMAP_PORT,
        ssl_context=ssl.create_default_context(),
        timeout=30,
    )

    try:
        mailbox.login(MAILBOX, EMAIL_PASSWORD)
    except Exception:
        mailbox.shutdown()
        raise

    return mailbox


def get_sent_folder(mailbox):
    status, folders = mailbox.list()

    if status == "OK":
        for folder in folders or []:
            if not isinstance(folder, bytes):
                continue

            listing = folder.decode(errors="replace")
            flags, separator, remainder = listing.partition(") ")
            if not separator:
                continue

            if "\\sent" in flags.lstrip("(").lower().split():
                _, separator, name = remainder.partition(" ")
                if separator and name:
                    return name

    return f'"{GMAIL_SENT_FOLDER}"'


def extract_addresses(message, header):
    return [
        address.strip().lower()
        for _, address in getaddresses(message.get_all(header, []))
        if address
    ]


def extract_body(message):
    part = message.get_body(preferencelist=("plain", "html"))
    if part is None:
        return ""

    content = part.get_content()
    if isinstance(content, bytes):
        content = content.decode(errors="replace")

    if part.get_content_type() == "text/html":
        return BeautifulSoup(content, "html.parser").get_text(
            separator="\n", strip=True
        )

    return content.strip()


def mark_as_read(mailbox, uid):
    status, _ = mailbox.uid("store", uid, "+FLAGS.SILENT", r"(\Seen)")
    if status != "OK":
        logger.warning("Unable to mark UID %s as read", uid)


def process_email(mailbox, uid, source):
    status, data = mailbox.uid("fetch", uid, "(BODY.PEEK[])")
    if status != "OK":
        logger.warning("Unable to fetch %s UID %s", source, uid)
        return False

    raw = next(
        (item[1] for item in data or [] if isinstance(item, tuple)),
        None,
    )
    if not raw:
        return False

    message = email.message_from_bytes(raw, policy=policy.default)
    cc = extract_addresses(message, "Cc")

    # The IMAP search can return partial matches. Require an exact address.
    if SUPPORT_TICKET_EMAIL not in cc:
        return False

    sender_name, sender = parseaddr(str(message.get("From", "")))
    sender = sender.strip().lower()

    if not is_allowed_sender(sender):
        return False

    if source == "SENT" and sender != MAILBOX:
        return False

    subject = str(message.get("Subject", "")).strip() or "No subject"
    auto_submitted = str(message.get("Auto-Submitted", "no")).strip().lower()
    system_message = str(message.get("X-RPPL-System", "")).strip().lower()

    if auto_submitted != "no" or system_message == "true":
        return False

    if subject.upper().startswith("[RPPL-"):
        return False

    message_id = str(message.get("Message-ID", "")).strip()
    if not message_id:
        message_id = hashlib.sha256(raw).hexdigest()

    db = SessionLocal()
    try:
        existing = db.query(EmailMessage).filter_by(message_id=message_id).first()
        if existing:
            return False

        ticket = create_ticket_from_email(
            db=db,
            sender=sender,
            sender_name=sender_name,
            recipients=extract_addresses(message, "To"),
            cc=cc,
            subject=subject,
            body=extract_body(message),
            message_id=message_id,
        )

        if ticket is None:
            return False

        if source == "INBOX":
            mark_as_read(mailbox, uid)

        logger.info("%s UID %s -> %s", source, uid, ticket.ticket_number)
        return True

    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def scan_folder(mailbox, folder, source, lookback_days):
    status, _ = mailbox.select(folder, readonly=(source == "SENT"))
    if status != "OK":
        logger.warning("Unable to open %s folder %s", source, folder)
        return

    since = (datetime.now() - timedelta(days=lookback_days)).strftime("%d-%b-%Y")

    # Include recently read messages as well as unread messages.
    status, messages = mailbox.uid(
        "search",
        None,
        "SINCE",
        since,
        "CC",
        f'"{SUPPORT_TICKET_EMAIL}"',
    )

    if status != "OK":
        logger.warning("Email search failed for %s", source)
        return

    email_ids = messages[0].split() if messages and messages[0] else []
    created = 0

    for uid in email_ids:
        try:
            if process_email(mailbox, uid, source):
                created += 1
        except Exception:
            logger.exception("Failed to process %s UID %s", source, uid)

    logger.info(
        "%s: %d matching messages, %d new tickets",
        source, len(email_ids), created,
    )


def fetch_inbox(mailbox):
    scan_folder(mailbox, "INBOX", "INBOX", INBOX_LOOKBACK_DAYS)


def fetch_sent_emails(mailbox):
    scan_folder(mailbox, get_sent_folder(mailbox), "SENT", SENT_LOOKBACK_DAYS)


def fetch_emails():
    mailbox = connect_mailbox()
    try:
        if MONITOR_INBOX_EMAILS:
            fetch_inbox(mailbox)
        if MONITOR_SENT_EMAILS:
            fetch_sent_emails(mailbox)
    finally:
        try:
            mailbox.logout()
        except (OSError, imaplib.IMAP4.error):
            logger.warning("IMAP connection closed during logout")


def process_outbox():
    for _ in range(20):
        db = SessionLocal()
        try:
            item = (
                db.query(EmailOutbox)
                .filter(
                    EmailOutbox.status.in_(["Pending", "Retry"]),
                    EmailOutbox.attempts < 3,
                )
                .order_by(EmailOutbox.id)
                .with_for_update(skip_locked=True)
                .first()
            )

            if item is None:
                return

            item.attempts += 1

            try:
                send_smtp_email(item.recipient, item.subject, item.body)
            except Exception as error:
                item.status = "Failed" if item.attempts >= 3 else "Retry"
                item.error_message = type(error).__name__
                logger.exception("Outgoing email %s failed", item.id)
                db.commit()
                return

            item.status = "Sent"
            item.sent_at = now()
            item.error_message = None
            item.body = "[Email content removed]"
            db.commit()

        except Exception:
            db.rollback()
            logger.exception("Outbox processing failed")
            return
        finally:
            db.close()


def run_worker():
    if not env_flag("EMAIL_ENABLED", "false"):
        logger.info("Set EMAIL_ENABLED=true to start the email worker")
        return

    if env_flag("DEMO_MODE", "false"):
        logger.info("Set DEMO_MODE=false to process live mail")
        return

    if not SUPPORT_TICKET_EMAIL:
        raise RuntimeError("Set SUPPORT_TICKET_EMAIL in .env")

    logger.info(
        "Mailbox=%s | Required CC=%s | Inbox=%s | Sent=%s | Poll=%ss",
        MAILBOX,
        SUPPORT_TICKET_EMAIL,
        MONITOR_INBOX_EMAILS,
        MONITOR_SENT_EMAILS,
        POLL_INTERVAL,
    )

    try:
        while True:
            try:
                fetch_emails()
            except Exception:
                logger.exception("Mailbox polling failed")

            try:
                process_outbox()
            except Exception:
                logger.exception("Outgoing email processing failed")

            time.sleep(POLL_INTERVAL)

    except KeyboardInterrupt:
        logger.info("Email worker stopped")


if __name__ == "__main__":
    run_worker()