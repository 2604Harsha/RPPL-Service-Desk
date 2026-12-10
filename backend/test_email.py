import os

from dotenv import load_dotenv

load_dotenv()

from email_worker import (
    connect_mailbox,
    get_sent_folder
)

from email_service import send_smtp_email


# ==========================================
# TEST GMAIL IMAP
# ==========================================

def test_imap():

    mailbox = None

    try:

        mailbox = connect_mailbox()

        status, _ = mailbox.select(
            "INBOX",
            readonly=True
        )

        if status != "OK":

            raise RuntimeError(
                "Unable to open Inbox"
            )

        print(
            "SUCCESS: Gmail IMAP connected"
        )

        sent_folder = get_sent_folder(
            mailbox
        )

        status, _ = mailbox.select(

            sent_folder,

            readonly=True
        )

        if status != "OK":

            raise RuntimeError(
                "Unable to open Sent folder"
            )

        print(
            "SUCCESS: Gmail Sent folder connected"
        )

        print(
            f"Sent folder: {sent_folder}"
        )

        return True

    except Exception as error:

        print(
            "FAILED: IMAP connection"
        )

        print(error)

        return False

    finally:

        if mailbox:

            try:

                mailbox.logout()

            except Exception:

                pass


# ==========================================
# TEST GMAIL SMTP
# ==========================================

def test_smtp():

    try:

        recipient = os.getenv(
            "MAILBOX", ""
        )

        send_smtp_email(

            recipient=recipient,

            subject=(
                "RPPL Service Desk - Gmail Test"
            ),

            body="""Hello,

Your RPPL Service Desk Gmail SMTP
integration is working successfully.

Regards,
RPPL Service Desk
"""
        )

        print(
            "SUCCESS: Gmail SMTP connected"
        )

        print(
            "SUCCESS: Test email sent"
        )

        return True

    except Exception as error:

        print(
            "FAILED: SMTP connection"
        )

        print(error)

        return False


# ==========================================
# MAIN ENTRY POINT
# ==========================================

if __name__ == "__main__":

    print("=" * 50)

    print("RPPL GMAIL CONNECTION TEST")

    print("=" * 50)

    imap_result = test_imap()

    smtp_result = test_smtp()

    print("=" * 50)

    if imap_result and smtp_result:

        print(
            "ALL EMAIL CONNECTION TESTS PASSED"
        )

    else:

        print(
            "EMAIL CONNECTION TEST FAILED"
        )

    print("=" * 50)

    raise SystemExit(
        0 if imap_result and smtp_result else 1
    )