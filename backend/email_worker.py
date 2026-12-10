
import email
import hashlib
import imaplib
import logging
import os
import signal
import ssl
import threading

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


# ============================================================
# LOGGING
# ============================================================

logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s - %(levelname)s - %(message)s",
)

logger = logging.getLogger(__name__)


# ============================================================
# ENVIRONMENT CONFIGURATION
# ============================================================

def env_flag(name, default="false"):
    return (
        os.getenv(name) or default
    ).strip().lower() == "true"


def env_int(name, default):
    raw = (os.getenv(name) or "").strip()

    try:
        return int(raw) if raw else default
    except ValueError:
        logger.warning(
            "Invalid integer for %s. Using %s",
            name,
            default
        )
        return default


IMAP_HOST = (
    os.getenv("IMAP_HOST") or "imap.gmail.com"
).strip()

IMAP_PORT = env_int("IMAP_PORT", 993)

POLL_INTERVAL = max(
    10,
    env_int("EMAIL_POLL_INTERVAL", 30)
)

MONITOR_INBOX_EMAILS = env_flag(
    "MONITOR_INBOX_EMAILS",
    "true"
)

MONITOR_SENT_EMAILS = env_flag(
    "MONITOR_SENT_EMAILS",
    "false"
)

INBOX_LOOKBACK_DAYS = max(
    1,
    env_int("INBOX_LOOKBACK_DAYS", 2)
)

SENT_LOOKBACK_DAYS = max(
    1,
    env_int("SENT_LOOKBACK_DAYS", 1)
)

GMAIL_SENT_FOLDER = (
    os.getenv("GMAIL_SENT_FOLDER")
    or "[Gmail]/Sent Mail"
).strip()

shutdown_event = threading.Event()

_worker_thread = None


# ============================================================
# SHUTDOWN HANDLING
# ============================================================

def handle_shutdown(signum, _frame):

    logger.info(
        "Received signal %s. Stopping email worker",
        signum
    )

    shutdown_event.set()


# ============================================================
# CONNECT TO GMAIL IMAP
# ============================================================

def connect_mailbox():

    if not MAILBOX or not EMAIL_PASSWORD:
        raise RuntimeError(
            "Set MAILBOX and EMAIL_PASSWORD "
            "on the Render Background Worker"
        )

    logger.info(
        "Connecting to IMAP server %s:%s",
        IMAP_HOST,
        IMAP_PORT
    )

    mailbox = imaplib.IMAP4_SSL(
        IMAP_HOST,
        IMAP_PORT,
        ssl_context=ssl.create_default_context(),
        timeout=30,
    )

    try:

        mailbox.login(
            MAILBOX,
            EMAIL_PASSWORD
        )

        logger.info(
            "Successfully authenticated Gmail mailbox: %s",
            MAILBOX
        )

    except Exception:

        try:
            mailbox.shutdown()
        except Exception:
            pass

        logger.exception(
            "Gmail IMAP authentication failed"
        )

        raise

    return mailbox


# ============================================================
# DETECT GMAIL SENT FOLDER
# ============================================================

def get_sent_folder(mailbox):

    status, folders = mailbox.list()

    if status == "OK":

        for folder in folders or []:

            if not isinstance(folder, bytes):
                continue

            listing = folder.decode(
                errors="replace"
            )

            flags, separator, remainder = (
                listing.partition(") ")
            )

            if not separator:
                continue

            folder_flags = (
                flags.lstrip("(").lower().split()
            )

            if "\\sent" in folder_flags:

                _, separator, name = (
                    remainder.partition(" ")
                )

                if separator and name:
                    return name.strip()

    logger.warning(
        "Could not detect Gmail Sent folder. "
        "Using configured folder: %s",
        GMAIL_SENT_FOLDER
    )

    return f'"{GMAIL_SENT_FOLDER}"'


# ============================================================
# EMAIL ADDRESS EXTRACTION
# ============================================================

def extract_addresses(message, header):

    return [
        address.strip().lower()

        for _, address in getaddresses(
            message.get_all(header, [])
        )

        if address
    ]


# ============================================================
# EXTRACT EMAIL BODY
# ============================================================

def extract_body(message):

    part = message.get_body(
        preferencelist=("plain", "html")
    )

    if part is None:
        return ""

    try:

        content = part.get_content()

    except Exception:

        payload = part.get_payload(
            decode=True
        )

        if not payload:
            return ""

        charset = part.get_content_charset() or "utf-8"

        content = payload.decode(
            charset,
            errors="replace"
        )

    if isinstance(content, bytes):

        content = content.decode(
            errors="replace"
        )

    if part.get_content_type() == "text/html":

        return BeautifulSoup(
            content,
            "html.parser"
        ).get_text(
            separator="\n",
            strip=True
        )

    return content.strip()


# ============================================================
# MARK EMAIL AS READ
# ============================================================

def mark_as_read(mailbox, uid):

    status, _ = mailbox.uid(
        "store",
        uid,
        "+FLAGS.SILENT",
        r"(\Seen)"
    )

    if status != "OK":

        logger.warning(
            "Unable to mark UID %s as read",
            uid
        )


# ============================================================
# PROCESS INCOMING EMAIL
# ============================================================

def process_email(mailbox, uid, source):

    status, data = mailbox.uid(
        "fetch",
        uid,
        "(BODY.PEEK[])"
    )

    if status != "OK":

        logger.warning(
            "Unable to fetch %s UID %s",
            source,
            uid
        )

        return False

    raw = next(
        (
            item[1]
            for item in data or []
            if isinstance(item, tuple)
        ),
        None
    )

    if not raw:
        return False

    message = email.message_from_bytes(
        raw,
        policy=policy.default
    )

    # --------------------------------------------------------
    # Extract recipients
    # --------------------------------------------------------

    recipients = extract_addresses(
        message,
        "To"
    )

    cc = extract_addresses(
        message,
        "Cc"
    )

    # Support address can be in To OR CC.
    all_recipients = set(
        recipients + cc
    )

    if SUPPORT_TICKET_EMAIL not in all_recipients:

        logger.debug(
            "Skipping UID %s: support address not found",
            uid
        )

        return False

    # --------------------------------------------------------
    # Extract sender
    # --------------------------------------------------------

    sender_name, sender = parseaddr(
        str(message.get("From", ""))
    )

    sender = sender.strip().lower()

    if not is_allowed_sender(sender):

        logger.warning(
            "Skipping unauthorized sender: %s",
            sender
        )

        return False

    # Sent folder validation
    if source == "SENT" and sender != MAILBOX:
        return False

    # --------------------------------------------------------
    # Prevent automated email loops
    # --------------------------------------------------------

    auto_submitted = (
        str(
            message.get("Auto-Submitted", "no")
        ).strip().lower()
    )

    system_message = (
        str(
            message.get("X-RPPL-System", "")
        ).strip().lower()
    )

    if auto_submitted != "no":
        return False

    if system_message == "true":
        return False

    subject = (
        str(
            message.get("Subject", "")
        ).strip()
        or "No subject"
    )

    if subject.upper().startswith("[RPPL-"):
        return False

    # --------------------------------------------------------
    # Unique message ID
    # --------------------------------------------------------

    message_id = str(
        message.get("Message-ID", "")
    ).strip()

    if not message_id:

        message_id = hashlib.sha256(
            raw
        ).hexdigest()

    # --------------------------------------------------------
    # Database processing
    # --------------------------------------------------------

    db = SessionLocal()

    try:

        existing = (
            db.query(EmailMessage)
            .filter_by(
                message_id=message_id
            )
            .first()
        )

        if existing:

            logger.info(
                "Duplicate email ignored: %s",
                message_id
            )

            if source == "INBOX":
                mark_as_read(mailbox, uid)

            return False

        ticket = create_ticket_from_email(
            db=db,
            sender=sender,
            sender_name=sender_name,
            recipients=recipients,
            cc=cc,
            subject=subject,
            body=extract_body(message),
            message_id=message_id,
        )

        if ticket is None:

            return False

        logger.info(
            "%s UID %s -> Ticket created: %s",
            source,
            uid,
            ticket.ticket_number
        )

        if source == "INBOX":
            mark_as_read(mailbox, uid)

        return True

    except Exception:

        db.rollback()

        logger.exception(
            "Database processing failed for UID %s",
            uid
        )

        raise

    finally:

        db.close()


# ============================================================
# SCAN EMAIL FOLDER
# ============================================================

def scan_folder(
    mailbox,
    folder,
    source,
    lookback_days
):

    logger.info(
        "Scanning %s folder: %s",
        source,
        folder
    )

    status, _ = mailbox.select(
        folder,
        readonly=(source == "SENT")
    )

    if status != "OK":

        logger.error(
            "Unable to open %s folder: %s",
            source,
            folder
        )

        return

    since = (
        datetime.now() - timedelta(
            days=lookback_days
        )
    ).strftime("%d-%b-%Y")

    # Search recent emails.
    # Recipient filtering happens inside process_email.
    status, messages = mailbox.uid(
        "search",
        None,
        "SINCE",
        since
    )

    if status != "OK":

        logger.error(
            "Email search failed for %s",
            source
        )

        return

    email_ids = (
        messages[0].split()
        if messages and messages[0]
        else []
    )

    created = 0

    logger.info(
        "%s: Found %d recent emails",
        source,
        len(email_ids)
    )

    for uid in email_ids:

        if shutdown_event.is_set():
            break

        try:

            if process_email(
                mailbox,
                uid,
                source
            ):
                created += 1

        except Exception:

            logger.exception(
                "Failed to process %s UID %s",
                source,
                uid
            )

    logger.info(
        "%s: %d recent messages, %d new tickets",
        source,
        len(email_ids),
        created
    )


# ============================================================
# FETCH INBOX
# ============================================================

def fetch_inbox(mailbox):

    scan_folder(
        mailbox,
        "INBOX",
        "INBOX",
        INBOX_LOOKBACK_DAYS
    )


# ============================================================
# FETCH SENT EMAILS
# ============================================================

def fetch_sent_emails(mailbox):

    sent_folder = get_sent_folder(
        mailbox
    )

    scan_folder(
        mailbox,
        sent_folder,
        "SENT",
        SENT_LOOKBACK_DAYS
    )


# ============================================================
# FETCH ALL EMAILS
# ============================================================

def fetch_emails():

    mailbox = connect_mailbox()

    try:

        if (
            MONITOR_INBOX_EMAILS
            and not shutdown_event.is_set()
        ):

            fetch_inbox(mailbox)

        if (
            MONITOR_SENT_EMAILS
            and not shutdown_event.is_set()
        ):

            fetch_sent_emails(mailbox)

    finally:

        try:
            mailbox.logout()

        except Exception:

            logger.warning(
                "IMAP connection closed during logout"
            )


# ============================================================
# PROCESS OUTGOING EMAIL QUEUE
# ============================================================

def process_outbox():

    for _ in range(20):

        if shutdown_event.is_set():
            return

        db = SessionLocal()

        try:

            item = (
                db.query(EmailOutbox)
                .filter(
                    EmailOutbox.status.in_(
                        ["Pending", "Retry"]
                    ),
                    EmailOutbox.attempts < 3,
                )
                .order_by(
                    EmailOutbox.id
                )
                .with_for_update(
                    skip_locked=True
                )
                .first()
            )

            if item is None:
                return

            item.attempts += 1

            try:

                send_smtp_email(
                    item.recipient,
                    item.subject,
                    item.body
                )

            except Exception as error:

                item.status = (
                    "Failed"
                    if item.attempts >= 3
                    else "Retry"
                )

                item.error_message = (
                    f"{type(error).__name__}: {error}"
                )[:250]

                logger.exception(
                    "Outgoing email %s failed",
                    item.id
                )

                db.commit()

                continue

            item.status = "Sent"
            item.sent_at = now()
            item.error_message = None

            # Remove sensitive email content
            # after successful sending.
            item.body = "[Email content removed]"

            try:

                db.commit()

                logger.info(
                    "Outgoing email %s successfully sent",
                    item.id
                )

            except Exception:

                logger.critical(
                    "Email sent for outbox item %s, "
                    "but DB commit failed",
                    item.id
                )

                raise

        except Exception:

            db.rollback()

            logger.exception(
                "Outbox processing failed"
            )

            return

        finally:

            db.close()


# ============================================================
# MAIN EMAIL WORKER
# ============================================================

def run_worker(register_signals=True):

    if not env_flag(
        "EMAIL_ENABLED",
        "false"
    ):

        logger.warning(
            "EMAIL_ENABLED is not true. Worker not started."
        )

        return

    if env_flag(
        "DEMO_MODE",
        "false"
    ):

        logger.warning(
            "DEMO_MODE is true. Live email processing disabled."
        )

        return

    if not SUPPORT_TICKET_EMAIL:

        raise RuntimeError(
            "Set SUPPORT_TICKET_EMAIL"
        )

    if register_signals:

        if threading.current_thread() is threading.main_thread():

            signal.signal(
                signal.SIGINT,
                handle_shutdown
            )

            signal.signal(
                signal.SIGTERM,
                handle_shutdown
            )

    logger.info(
        "================================================"
    )

    logger.info(
        "RPPL SERVICE DESK EMAIL WORKER STARTED"
    )

    logger.info(
        "Mailbox: %s",
        MAILBOX
    )

    logger.info(
        "Support address: %s",
        SUPPORT_TICKET_EMAIL
    )

    logger.info(
        "IMAP server: %s:%s",
        IMAP_HOST,
        IMAP_PORT
    )

    logger.info(
        "Polling interval: %s seconds",
        POLL_INTERVAL
    )

    logger.info(
        "Inbox monitoring: %s",
        MONITOR_INBOX_EMAILS
    )

    logger.info(
        "Sent monitoring: %s",
        MONITOR_SENT_EMAILS
    )

    logger.info(
        "================================================"
    )

    # Continuous polling
    while not shutdown_event.is_set():

        try:

            fetch_emails()

        except Exception:

            logger.exception(
                "Mailbox polling failed"
            )

        if not shutdown_event.is_set():

            try:

                process_outbox()

            except Exception:

                logger.exception(
                    "Outgoing email processing failed"
                )

        # Wait before next polling cycle
        shutdown_event.wait(
            POLL_INTERVAL
        )

    logger.info(
        "RPPL Service Desk Email Worker stopped"
    )


# ============================================================
# BACKGROUND THREAD SUPPORT
# ============================================================

def start_worker_in_background():

    global _worker_thread

    if (
        _worker_thread
        and _worker_thread.is_alive()
    ):
        logger.info(
            "Email worker is already running"
        )
        return

    shutdown_event.clear()

    _worker_thread = threading.Thread(
        target=run_worker,
        kwargs={
            "register_signals": False
        },
        name="email-worker",
        daemon=True,
    )

    _worker_thread.start()

    logger.info(
        "Email worker background thread started"
    )


def stop_worker_in_background():

    shutdown_event.set()

    if (
        _worker_thread
        and _worker_thread.is_alive()
    ):

        _worker_thread.join(
            timeout=5
        )

    logger.info(
        "Email worker shutdown requested"
    )


# ============================================================
# EXECUTION ENTRY POINT
# ============================================================

if __name__ == "__main__":

    try:

        run_worker(
            register_signals=True
        )

    except KeyboardInterrupt:

        logger.info(
            "Email worker interrupted"
        )

        shutdown_event.set()

    except Exception:

        logger.exception(
            "Email worker terminated unexpectedly"
        )

        raise
