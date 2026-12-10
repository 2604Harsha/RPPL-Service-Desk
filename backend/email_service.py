
import logging
import os
import uuid
import base64

from datetime import datetime, timedelta, timezone
from email.message import EmailMessage as SMTPMessage
from email.utils import formatdate

import requests
from dotenv import load_dotenv
from sqlalchemy import func

load_dotenv()

from models import (
    Department,
    EmailMessage,
    EmailOutbox,
    FeedbackToken,
    PasswordToken,
    Ticket,
    TicketHistory,
    User,
)

from security import generate_token, hash_token


logger = logging.getLogger(__name__)


# ============================================================
# ENVIRONMENT CONFIGURATION
# ============================================================

MAILBOX = os.getenv(
    "MAILBOX", ""
).strip().lower()

# Required by email_worker.py for Gmail IMAP
EMAIL_PASSWORD = "".join(
    os.getenv("EMAIL_PASSWORD", "").split()
)

# Retained for compatibility with existing code
SMTP_HOST = os.getenv(
    "SMTP_HOST", "smtp.gmail.com"
).strip()

SMTP_PORT = int(
    os.getenv("SMTP_PORT", "587").strip()
)
EMAIL_FROM = (
    os.getenv("EMAIL_FROM") or MAILBOX
).strip()

EMAIL_PROVIDER = os.getenv(
    "EMAIL_PROVIDER", "gmail_api"
).strip().lower()

# Gmail API OAuth credentials
GMAIL_CLIENT_ID = os.getenv(
    "GMAIL_CLIENT_ID", ""
).strip()

GMAIL_CLIENT_SECRET = os.getenv(
    "GMAIL_CLIENT_SECRET", ""
).strip()

GMAIL_REFRESH_TOKEN = os.getenv(
    "GMAIL_REFRESH_TOKEN", ""
).strip()

FRONTEND_URL = (
    os.getenv("FRONTEND_URL")
    or "http://localhost:5173"
).strip().rstrip("/")

SUPPORT_TICKET_EMAIL = (
    os.getenv("SUPPORT_TICKET_EMAIL")
    or "supportticket@rithwikprojects.com"
).strip().lower()

IT_EMAIL = (
    os.getenv("IT_EMAIL")
    or "itsupport@rithwikprojects.com"
).strip().lower()

HR_EMAIL = (
    os.getenv("HR_EMAIL")
    or "hr@rithwikprojects.com"
).strip().lower()

ALLOW_ALL_SENDERS = (
    os.getenv("ALLOW_ALL_SENDERS", "false")
).strip().lower() == "true"

ALLOWED_DOMAINS = {
    domain.strip().lower()
    for domain in (
        os.getenv("ALLOWED_EMAIL_DOMAIN")
        or "rithwikprojects.com"
    ).split(",")
    if domain.strip()
}

ALLOWED_TEST_EMAILS = {
    address.strip().lower()
    for address in (
        os.getenv("ALLOWED_TEST_EMAILS") or ""
    ).split(",")
    if address.strip()
}


CATEGORIES = {
    "IT": [
        "Hardware Support",
        "Network & Wi-Fi",
        "Software Support",
        "Outlook & Email",
        "Access & Password",
        "IT Assets",
        "System Errors",
    ],
    "HR": [
        "Onboarding",
        "Attendance",
        "Leave Requests",
        "Payroll & Payslips",
        "HR Letters",
        "Employee Master",
        "Exit Clearance",
    ],
}


# ============================================================
# DATE AND SENDER VALIDATION
# ============================================================

def now():
    return datetime.now(timezone.utc)


def is_allowed_sender(sender):

    address = (sender or "").strip().lower()

    local_part, separator, domain = address.rpartition("@")

    if not separator or not local_part or not domain:
        return False

    return (
        ALLOW_ALL_SENDERS
        or address in ALLOWED_TEST_EMAILS
        or domain in ALLOWED_DOMAINS
    )


# ============================================================
# GMAIL API - GET ACCESS TOKEN
# ============================================================

def get_gmail_access_token():

    required_settings = {
        "MAILBOX": MAILBOX,
        "GMAIL_CLIENT_ID": GMAIL_CLIENT_ID,
        "GMAIL_CLIENT_SECRET": GMAIL_CLIENT_SECRET,
        "GMAIL_REFRESH_TOKEN": GMAIL_REFRESH_TOKEN,
    }

    missing_settings = [
        name
        for name, value in required_settings.items()
        if not value
    ]

    if missing_settings:
        raise RuntimeError(
            "Missing Gmail API environment variables: "
            + ", ".join(missing_settings)
        )

    token_url = "https://oauth2.googleapis.com/token"

    payload = {
        "client_id": GMAIL_CLIENT_ID,
        "client_secret": GMAIL_CLIENT_SECRET,
        "refresh_token": GMAIL_REFRESH_TOKEN,
        "grant_type": "refresh_token",
    }

    try:
        response = requests.post(
            token_url,
            data=payload,
            timeout=30,
        )

    except requests.RequestException as exc:

        logger.exception(
            "Unable to connect to Google OAuth service"
        )

        raise RuntimeError(
            f"Gmail OAuth connection failed: {exc}"
        ) from exc

    if not response.ok:

        raise RuntimeError(
            f"Gmail OAuth token error "
            f"{response.status_code}: {response.text}"
        )

    token_data = response.json()

    access_token = token_data.get("access_token")

    if not access_token:

        raise RuntimeError(
            "Google OAuth response did not contain an access token"
        )

    return access_token


# ============================================================
# GMAIL API - SEND EMAIL
# ============================================================

def send_gmail_api_email(
    recipient,
    subject,
    body,
):

    recipient = (recipient or "").strip()

    if not recipient:
        raise ValueError(
            "Email recipient is required"
        )

    if not MAILBOX:
        raise RuntimeError(
            "MAILBOX is not configured"
        )

    if not EMAIL_FROM:
        raise RuntimeError(
            "EMAIL_FROM is not configured"
        )

    access_token = get_gmail_access_token()

    message = SMTPMessage()

    message["From"] = EMAIL_FROM
    message["To"] = recipient
    message["Subject"] = (
        subject or "RPPL Service Desk Notification"
    )

    message["Date"] = formatdate(localtime=True)

    message["Auto-Submitted"] = "auto-generated"
    message["X-RPPL-System"] = "true"

    message.set_content(body or "")

    encoded_message = base64.urlsafe_b64encode(
        message.as_bytes()
    ).decode("utf-8")

    gmail_send_url = (
        "https://gmail.googleapis.com/"
        "gmail/v1/users/me/messages/send"
    )

    headers = {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json",
    }

    payload = {
        "raw": encoded_message,
    }

    try:
        response = requests.post(
            gmail_send_url,
            headers=headers,
            json=payload,
            timeout=30,
        )

    except requests.RequestException as exc:

        logger.exception(
            "Gmail API connection failed"
        )

        raise RuntimeError(
            f"Gmail API connection failed: {exc}"
        ) from exc

    if not response.ok:

        raise RuntimeError(
            f"Gmail API sending error "
            f"{response.status_code}: {response.text}"
        )

    result = response.json()

    logger.info(
        "Email sent successfully using Gmail API. "
        "Recipient=%s MessageID=%s",
        recipient,
        result.get("id"),
    )

    return result


# ============================================================
# SEND EMAIL - WORKER COMPATIBILITY FUNCTION
# ============================================================

def send_smtp_email(recipient, subject, body):
    """
    Existing email_worker.py calls this function.

    The function name is retained for compatibility.
    Actual outgoing email delivery uses Gmail API HTTPS.
    """

    if EMAIL_PROVIDER not in ("gmail_api", "gmail"):
        raise RuntimeError(
            f"Unsupported EMAIL_PROVIDER: {EMAIL_PROVIDER}. "
            "Configure EMAIL_PROVIDER=gmail_api."
        )

    return send_gmail_api_email(
        recipient=recipient,
        subject=subject,
        body=body,
    )


# ============================================================
# EMAIL OUTBOX
# ============================================================

def queue_email(
    db,
    recipient,
    subject,
    body,
    ticket_id=None,
):

    if not recipient:
        raise ValueError(
            "Email recipient is required"
        )

    item = EmailOutbox(
        recipient=recipient,
        subject=subject,
        body=body,
        ticket_id=ticket_id,
        status="Pending",
        attempts=0,
    )

    db.add(item)

    return item


# ============================================================
# DEPARTMENT IDENTIFICATION
# ============================================================

def identify_department(db, recipients):

    addresses = {
        address.strip().lower()
        for address in recipients
        if address
    }

    department_codes = set()

    if IT_EMAIL in addresses:
        department_codes.add("IT")

    if HR_EMAIL in addresses:
        department_codes.add("HR")

    departments = (
        db.query(Department)
        .filter_by(is_active=True)
        .all()
    )

    matches = [
        department
        for department in departments
        if department.code in department_codes
        or (
            department.email
            and department.email.strip().lower() in addresses
        )
    ]

    if len(matches) == 1:
        return matches[0]

    logger.info(
        "Routing to triage: matched %d active departments",
        len(matches)
    )

    return None


# ============================================================
# AUTOMATIC CATEGORY IDENTIFICATION
# ============================================================

def identify_category(department_code, subject, body):

    content = f"{subject} {body}".lower()

    rules = {
        "IT": [
            (
                "Network & Wi-Fi",
                [
                    "wifi",
                    "wi-fi",
                    "network",
                    "internet",
                    "vpn",
                    "connection",
                ],
            ),
            (
                "Outlook & Email",
                [
                    "outlook",
                    "gmail",
                    "mailbox",
                    "email",
                ],
            ),
            (
                "Access & Password",
                [
                    "password",
                    "access",
                    "login",
                    "locked",
                    "credentials",
                ],
            ),
            (
                "Software Support",
                [
                    "software",
                    "installation",
                    "license",
                    "application",
                    "sap",
                ],
            ),
            (
                "Hardware Support",
                [
                    "laptop",
                    "printer",
                    "desktop",
                    "monitor",
                    "keyboard",
                    "mouse",
                    "computer",
                ],
            ),
            (
                "IT Assets",
                [
                    "asset",
                    "equipment",
                ],
            ),
            (
                "System Errors",
                [
                    "system error",
                    "crash",
                    "system failure",
                    "error",
                ],
            ),
        ],

        "HR": [
            (
                "Payroll & Payslips",
                [
                    "salary",
                    "payroll",
                    "payslip",
                    "salary slip",
                ],
            ),
            (
                "Attendance",
                [
                    "attendance",
                    "punch",
                    "biometric",
                    "regularization",
                ],
            ),
            (
                "Leave Requests",
                [
                    "leave",
                    "vacation",
                    "holiday",
                ],
            ),
            (
                "HR Letters",
                [
                    "letter",
                    "certificate",
                    "experience letter",
                ],
            ),
            (
                "Onboarding",
                [
                    "joining",
                    "onboarding",
                    "new employee",
                ],
            ),
            (
                "Employee Master",
                [
                    "employee details",
                    "employee master",
                    "employee id",
                ],
            ),
            (
                "Exit Clearance",
                [
                    "resignation",
                    "relieving",
                    "exit clearance",
                ],
            ),
        ],
    }

    for category, keywords in rules.get(
        department_code, []
    ):

        if any(
            keyword in content
            for keyword in keywords
        ):
            return category

    return "Unclassified"


# ============================================================
# PRIORITY AND SLA CALCULATION
# ============================================================

def calculate_priority(impact, urgency):

    values = {
        "Low": 1,
        "Medium": 2,
        "High": 3,
    }

    score = (
        values.get(impact, 2)
        * values.get(urgency, 2)
    )

    if score == 9:
        return "Critical"

    if score >= 6:
        return "High"

    if score >= 3:
        return "Medium"

    return "Low"


def calculate_deadline(priority, start=None):

    hours = {
        "Critical": 4,
        "High": 8,
        "Medium": 48,
        "Low": 120,
    }

    return (
        start or now()
    ) + timedelta(
        hours=hours.get(priority, 48)
    )


# ============================================================
# CREATE TICKET FROM EMAIL
# ============================================================

def create_ticket_from_email(
    db,
    sender,
    sender_name,
    recipients,
    cc,
    subject,
    body,
    message_id,
):

    sender = (sender or "").strip().lower()

    recipients = [
        address.strip().lower()
        for address in (recipients or [])
        if address
    ]

    cc = [
        address.strip().lower()
        for address in (cc or [])
        if address
    ]

    subject = (
        (subject or "").strip()
        or "No subject"
    )

    body = body or ""

    # Validate support recipient in To OR CC
    if not SUPPORT_TICKET_EMAIL:

        logger.error(
            "SUPPORT_TICKET_EMAIL is not configured"
        )

        return None

    if SUPPORT_TICKET_EMAIL not in recipients + cc:

        logger.info(
            "Support email not found in To or CC"
        )

        return None

    # Validate sender
    if not is_allowed_sender(sender):

        logger.warning(
            "Unauthorized email sender: %s",
            sender
        )

        return None

    # Prevent duplicate tickets
    existing = (
        db.query(EmailMessage)
        .filter_by(message_id=message_id)
        .first()
    )

    if existing:

        return db.get(
            Ticket,
            existing.ticket_id
        )

    # Find department
    department = identify_department(
        db,
        recipients + cc
    )

    # Find employee
    requester = (
        db.query(User)
        .filter(
            func.lower(User.email) == sender
        )
        .first()
    )

    if requester and not requester.is_active:

        department = None

    elif (
        not requester
        and not ALLOW_ALL_SENDERS
        and sender not in ALLOWED_TEST_EMAILS
    ):

        department = None

    code = (
        department.code
        if department
        else "TRIAGE"
    )

    ticket_number = (
        f"RPPL-{code}-"
        f"{uuid.uuid4().hex[:12].upper()}"
    )

    # Employee department
    employee_department = None

    if requester and requester.department_id:

        employee_dept = db.get(
            Department,
            requester.department_id
        )

        if employee_dept:
            employee_department = employee_dept.name

    # Create ticket
    ticket = Ticket(
        ticket_number=ticket_number,

        requester_id=(
            requester.id if requester else None
        ),

        requester_name=(
            requester.full_name
            if requester
            else sender_name or sender
        ),

        requester_email=sender,

        employee_id=(
            requester.employee_id
            if requester
            else None
        ),

        employee_department=employee_department,

        department_id=(
            department.id
            if department
            else None
        ),

        subject=subject[:500],

        description=body,

        category=identify_category(
            code,
            subject,
            body
        ),

        confidential=code in ("HR", "TRIAGE"),

        status="New",

        priority="Medium",

        sla_deadline=calculate_deadline("Medium"),
    )

    db.add(ticket)
    db.flush()

    # Save email record
    db.add(
        EmailMessage(
            ticket_id=ticket.id,
            message_id=message_id,
            sender=sender,
            recipients=", ".join(recipients),
            cc=", ".join(cc),
            subject=ticket.subject,
            body=body,
        )
    )

    # Save history
    db.add(
        TicketHistory(
            ticket_id=ticket.id,
            new_status="New",
            remarks="Ticket created from Gmail",
        )
    )

    # Acknowledgement email
    if department:

        acknowledgement = (
            f"Dear {ticket.requester_name},\n\n"
            "Your support request has been registered successfully.\n\n"
            f"Ticket ID: {ticket_number}\n"
            f"Department: {department.name}\n"
            f"Subject: {ticket.subject}\n"
            f"Category: {ticket.category}\n"
            f"Status: {ticket.status}\n"
            f"Priority: {ticket.priority}\n\n"
            "Our support team will review your request "
            "and provide an update.\n\n"
            "Regards,\n"
            "RPPL Service Desk\n"
            "Rithwik Projects Pvt. Ltd."
        )

        queue_email(
            db,
            recipient=sender,
            subject=f"[{ticket_number}] Ticket Created",
            body=acknowledgement,
            ticket_id=ticket.id,
        )

    db.commit()
    db.refresh(ticket)

    logger.info(
        "Created ticket %s for %s",
        ticket.ticket_number,
        code
    )

    return ticket


# ============================================================
# RESOLUTION EMAIL AND FEEDBACK TOKEN
# ============================================================

def queue_resolution_email(db, ticket):

    db.query(FeedbackToken).filter_by(
        ticket_id=ticket.id,
        used=False
    ).update(
        {"used": True}
    )

    token = generate_token()

    db.add(
        FeedbackToken(
            ticket_id=ticket.id,
            token_hash=hash_token(token),
            expires_at=now() + timedelta(days=7),
        )
    )

    link = (
        f"{FRONTEND_URL}/feedback?token={token}"
    )

    resolution = (
        ticket.resolution_notes
        or "Your support request has been resolved."
    )

    body = (
        f"Dear {ticket.requester_name},\n\n"
        "Your support ticket has been resolved.\n\n"
        f"Ticket ID: {ticket.ticket_number}\n"
        f"Subject: {ticket.subject}\n"
        f"Category: {ticket.category}\n"
        "Status: Resolved\n\n"
        f"Resolution details:\n{resolution}\n\n"
        "Please confirm whether your issue has been resolved "
        "and share your feedback.\n\n"
        f"{link}\n\n"
        "This feedback link is valid for 7 days.\n\n"
        "Regards,\n"
        "RPPL Service Desk\n"
        "Rithwik Projects Pvt. Ltd."
    )

    queue_email(
        db,
        recipient=ticket.requester_email,
        subject=(
            f"[{ticket.ticket_number}] "
            "Ticket Resolved - Feedback Requested"
        ),
        body=body,
        ticket_id=ticket.id,
    )


# ============================================================
# PASSWORD ACTIVATION AND RESET EMAIL
# ============================================================

def queue_password_link(db, user, purpose):

    db.query(PasswordToken).filter_by(
        user_id=user.id,
        used=False
    ).update(
        {"used": True}
    )

    token = generate_token()

    if purpose == "activation":

        expiry = timedelta(hours=24)
        expiry_text = "24 hours"

        subject = (
            "Activate Your RPPL Service Desk Account"
        )

    else:

        expiry = timedelta(minutes=15)
        expiry_text = "15 minutes"

        subject = (
            "RPPL Service Desk - Password Reset"
        )

    db.add(
        PasswordToken(
            user_id=user.id,
            token_hash=hash_token(token),
            purpose=purpose,
            expires_at=now() + expiry,
        )
    )

    link = (
        f"{FRONTEND_URL}/reset-password?token={token}"
    )

    body = (
        f"Dear {user.full_name},\n\n"
        "Please use the secure link below to set "
        "your RPPL Service Desk password.\n\n"
        f"{link}\n\n"
        f"This link is valid for {expiry_text}.\n\n"
        "If you did not request this email, "
        "please contact IT Support.\n\n"
        "Regards,\n"
        "RPPL Service Desk\n"
        "Rithwik Projects Pvt. Ltd."
    )

    queue_email(
        db,
        recipient=user.email,
        subject=subject,
        body=body,
    )
