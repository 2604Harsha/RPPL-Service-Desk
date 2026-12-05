import logging
import os
import smtplib
import ssl
import uuid
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage as SMTPMessage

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

MAILBOX = os.getenv("MAILBOX", "").strip().lower()
EMAIL_PASSWORD = "".join(os.getenv("EMAIL_PASSWORD", "").split())

SMTP_HOST = os.getenv("SMTP_HOST", "smtp.gmail.com")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))

FRONTEND_URL = os.getenv(
    "FRONTEND_URL", "http://localhost:5173"
).rstrip("/")

SUPPORT_TICKET_EMAIL = os.getenv(
    "SUPPORT_TICKET_EMAIL", "supportticket@rithwikprojects.com"
).strip().lower()

IT_EMAIL = os.getenv(
    "IT_EMAIL", "itsupport@rithwikprojects.com"
).strip().lower()

HR_EMAIL = os.getenv(
    "HR_EMAIL", "hr@rithwikprojects.com"
).strip().lower()

ALLOW_ALL_SENDERS = (
    os.getenv("ALLOW_ALL_SENDERS", "false").strip().lower() == "true"
)

ALLOWED_DOMAINS = {
    domain.strip().lower()
    for domain in os.getenv(
        "ALLOWED_EMAIL_DOMAIN", "rithwikprojects.com"
    ).split(",")
    if domain.strip()
}

ALLOWED_TEST_EMAILS = {
    address.strip().lower()
    for address in os.getenv("ALLOWED_TEST_EMAILS", "").split(",")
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


def queue_email(db, recipient, subject, body, ticket_id=None):
    outgoing_email = EmailOutbox(
        recipient=recipient,
        subject=subject,
        body=body,
        ticket_id=ticket_id,
        status="Pending",
        attempts=0,
    )
    db.add(outgoing_email)
    return outgoing_email


def send_smtp_email(recipient, subject, body):
    if not MAILBOX or not EMAIL_PASSWORD:
        raise RuntimeError("Set MAILBOX and EMAIL_PASSWORD in .env")

    message = SMTPMessage()
    message["From"] = MAILBOX
    message["To"] = recipient
    message["Subject"] = subject
    message["Auto-Submitted"] = "auto-generated"
    message["X-RPPL-System"] = "true"
    message.set_content(body)

    with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=30) as smtp:
        smtp.ehlo()
        smtp.starttls(context=ssl.create_default_context())
        smtp.ehlo()
        smtp.login(MAILBOX, EMAIL_PASSWORD)
        refused = smtp.send_message(message)

    if refused:
        raise RuntimeError("SMTP recipient rejected")


def identify_department(db, recipients):
    addresses = {
        address.strip().lower() for address in recipients if address
    }
    department_codes = set()

    if IT_EMAIL in addresses:
        department_codes.add("IT")

    if HR_EMAIL in addresses:
        department_codes.add("HR")

    departments = (
        db.query(Department)
        .filter(Department.is_active.is_(True))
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
        "Routing to triage: matched %d active departments", len(matches)
    )
    return None


def identify_category(department_code, subject, body):
    content = f"{subject} {body}".lower()

    rules = {
        "IT": [
            ("Network & Wi-Fi", [
                "wifi", "wi-fi", "network", "internet", "vpn", "connection",
            ]),
            ("Outlook & Email", ["outlook", "gmail", "mailbox", "email"]),
            ("Access & Password", [
                "password", "access", "login", "locked", "credentials",
            ]),
            ("Software Support", [
                "software", "installation", "license", "application", "sap",
            ]),
            ("Hardware Support", [
                "laptop", "printer", "desktop", "monitor",
                "keyboard", "mouse", "computer",
            ]),
            ("IT Assets", ["asset", "equipment"]),
            ("System Errors", [
                "system error", "crash", "system failure", "error",
            ]),
        ],
        "HR": [
            ("Payroll & Payslips", [
                "salary", "payroll", "payslip", "salary slip",
            ]),
            ("Attendance", [
                "attendance", "punch", "biometric", "regularization",
            ]),
            ("Leave Requests", ["leave", "vacation", "holiday"]),
            ("HR Letters", ["letter", "certificate", "experience letter"]),
            ("Onboarding", ["joining", "onboarding", "new employee"]),
            ("Employee Master", [
                "employee details", "employee master", "employee id",
            ]),
            ("Exit Clearance", [
                "resignation", "relieving", "exit clearance",
            ]),
        ],
    }

    for category, keywords in rules.get(department_code, []):
        if any(keyword in content for keyword in keywords):
            return category

    return "Unclassified"


def calculate_priority(impact, urgency):
    values = {"Low": 1, "Medium": 2, "High": 3}
    score = values.get(impact, 2) * values.get(urgency, 2)

    if score == 9:
        return "Critical"
    if score >= 6:
        return "High"
    if score >= 3:
        return "Medium"
    return "Low"


def calculate_deadline(priority, start=None):
    hours = {"Critical": 4, "High": 8, "Medium": 48, "Low": 120}
    return (start or now()) + timedelta(hours=hours.get(priority, 48))


def create_ticket_from_email(
    db, sender, sender_name, recipients, cc, subject, body, message_id
):
    sender = (sender or "").strip().lower()
    recipients = [a.strip().lower() for a in (recipients or []) if a]
    cc = [a.strip().lower() for a in (cc or []) if a]
    subject = (subject or "").strip() or "No subject"
    body = body or ""

    # Check CC again here so direct service callers follow the same rule.
    if not SUPPORT_TICKET_EMAIL or SUPPORT_TICKET_EMAIL not in cc:
        return None

    if not is_allowed_sender(sender):
        return None

    existing = db.query(EmailMessage).filter_by(message_id=message_id).first()
    if existing:
        return db.get(Ticket, existing.ticket_id)

    department = identify_department(db, recipients + cc)
    requester = db.query(User).filter(func.lower(User.email) == sender).first()

    if requester and not requester.is_active:
        department = None
    elif not requester and not ALLOW_ALL_SENDERS and sender not in ALLOWED_TEST_EMAILS:
        department = None

    code = department.code if department else "TRIAGE"
    ticket_number = f"RPPL-{code}-{uuid.uuid4().hex[:12].upper()}"

    employee_department = None
    if requester and requester.department_id:
        employee_dept = db.get(Department, requester.department_id)
        if employee_dept:
            employee_department = employee_dept.name

    ticket = Ticket(
        ticket_number=ticket_number,
        requester_id=requester.id if requester else None,
        requester_name=requester.full_name if requester else sender_name or sender,
        requester_email=sender,
        employee_id=requester.employee_id if requester else None,
        employee_department=employee_department,
        department_id=department.id if department else None,
        subject=subject[:500],
        description=body,
        category=identify_category(code, subject, body),
        confidential=code in ("HR", "TRIAGE"),
        status="New",
        priority="Medium",
        sla_deadline=calculate_deadline("Medium"),
    )

    db.add(ticket)
    db.flush()

    db.add(EmailMessage(
        ticket_id=ticket.id,
        message_id=message_id,
        sender=sender,
        recipients=", ".join(recipients),
        cc=", ".join(cc),
        subject=ticket.subject,
        body=body,
    ))

    db.add(TicketHistory(
        ticket_id=ticket.id,
        new_status="New",
        remarks="Ticket created from Gmail",
    ))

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
            "Our support team will review your request and provide an update.\n\n"
            "Regards,\nRPPL Service Desk\nRithwik Projects Pvt. Ltd."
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
    logger.info("Created ticket %s for %s", ticket.ticket_number, code)
    return ticket


def queue_resolution_email(db, ticket):
    db.query(FeedbackToken).filter_by(
        ticket_id=ticket.id, used=False
    ).update({"used": True})

    token = generate_token()
    db.add(FeedbackToken(
        ticket_id=ticket.id,
        token_hash=hash_token(token),
        expires_at=now() + timedelta(days=7),
    ))

    link = f"{FRONTEND_URL}/feedback?token={token}"
    resolution = ticket.resolution_notes or "Your support request has been resolved."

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
        f"{link}\n\nThis feedback link is valid for 7 days.\n\n"
        "Regards,\nRPPL Service Desk\nRithwik Projects Pvt. Ltd."
    )
    queue_email(
        db,
        recipient=ticket.requester_email,
        subject=f"[{ticket.ticket_number}] Ticket Resolved - Feedback Requested",
        body=body,
        ticket_id=ticket.id,
    )


def queue_password_link(db, user, purpose):
    db.query(PasswordToken).filter_by(
        user_id=user.id, used=False
    ).update({"used": True})

    token = generate_token()

    if purpose == "activation":
        expiry = timedelta(hours=24)
        expiry_text = "24 hours"
        subject = "Activate Your RPPL Service Desk Account"
    else:
        expiry = timedelta(minutes=15)
        expiry_text = "15 minutes"
        subject = "RPPL Service Desk - Password Reset"

    db.add(PasswordToken(
        user_id=user.id,
        token_hash=hash_token(token),
        purpose=purpose,
        expires_at=now() + expiry,
    ))

    link = f"{FRONTEND_URL}/reset-password?token={token}"
    body = (
        f"Dear {user.full_name},\n\n"
        f"Please use the secure link below to set your RPPL Service Desk password.\n\n"
        f"{link}\n\nThis link is valid for {expiry_text}.\n\n"
        "If you did not request this email, please contact IT Support.\n\n"
        "Regards,\nRPPL Service Desk\nRithwik Projects Pvt. Ltd."
    )
    queue_email(db, recipient=user.email, subject=subject, body=body)