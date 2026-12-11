import os
import uuid

from fastapi import Body, Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import Column, Integer, func, or_
from sqlalchemy.orm import Session
from collections import Counter
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo
from pydantic import BaseModel, Field

from database import Base, engine, get_db
from email_service import (
    CATEGORIES,
    calculate_deadline,
    calculate_priority,
    create_ticket_from_email,
    now,
    queue_password_link,
    queue_resolution_email,
)
from models import (
    Department,
    EmailOutbox,
    Feedback,
    FeedbackToken,
    PasswordToken,
    Ticket,
    TicketHistory,
    User,
)
from reporting import make_reporting_router
from schemas import (
    DemoEmailRequest,
    FeedbackRequest,
    ForgotPasswordRequest,
    LoginRequest,
    ResetPasswordRequest,
    TicketCreate,
    TicketUpdate,
    UserCreate,
)
from security import (
    create_access_token,
    get_current_user,
    hash_password,
    hash_token,
    require_admin,
    verify_password,
)


class TicketStatusUpdate(BaseModel):
    status: str = Field(min_length=1, max_length=40)

class EmployeeNotificationState(Base):
    __tablename__ = "employee_notification_states"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, nullable=False, unique=True, index=True)
    last_cleared_event_id = Column(Integer, nullable=False, default=0)

# ==========================================
# APPLICATION
# ==========================================

Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="RPPL Service Desk API",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        os.getenv("FRONTEND_URL", "http://localhost:5173")
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ==========================================
# SERIALIZATION
# ==========================================

def serialize_user(db, user):
    department = db.get(Department, user.department_id)

    return {
        "id": user.id,
        "employee_id": user.employee_id,
        "full_name": user.full_name,
        "email": user.email,
        "role": user.role,
        "designation": user.designation,
        "department_id": user.department_id,
        "department": department.name if department else None,
        "department_code": department.code if department else None,
        "is_active": user.is_active,
    }


def serialize_ticket(db, ticket):
    data = {
        column.name: getattr(ticket, column.name)
        for column in Ticket.__table__.columns
    }

    department = (
        db.get(Department, ticket.department_id)
        if ticket.department_id
        else None
    )

    agent = (
        db.get(User, ticket.assigned_to)
        if ticket.assigned_to
        else None
    )

    data["department"] = department.name if department else "Manual Triage"
    data["agent_name"] = agent.full_name if agent else "Unassigned"

    return data


# ==========================================
# TICKET VISIBILITY
# ==========================================

def scoped_tickets(db, user):
    query = db.query(Ticket)


    if user.role == "admin":
        return query


    if user.role == "agent":
        return query.filter(
            Ticket.assigned_to == user.id
        )

    return query.filter(
        Ticket.department_id == user.department_id
    )


def get_ticket(db, user, ticket_id):
    ticket = (
        scoped_tickets(db, user)
        .filter(Ticket.id == ticket_id)
        .first()
    )

    if not ticket:
        raise HTTPException(404, "Ticket not found")

    return ticket




# ==========================================
# REPORTS, ANALYTICS AND SLA MEASUREMENT
# ==========================================

def require_staff(user=Depends(get_current_user)):
    if user.role not in {"admin", "agent", "manager"}:
        raise HTTPException(403, "Support staff access required")
    return user


def require_employee(user=Depends(get_current_user)):
    if user.role != "employee":
        raise HTTPException(403, "Employee access required")
    return user


def visible_tickets(
    user=Depends(require_staff),
    db: Session = Depends(get_db),
):
    return scoped_tickets(db, user)


app.include_router(
    make_reporting_router(visible_tickets),
    prefix="/api",
)


@app.get("/")
def home():
    return {"message": "RPPL Service Desk API is running"}


# ==========================================
# AUTHENTICATION
# ==========================================

@app.post("/api/auth/login")
def login(
    data: LoginRequest,
    db: Session = Depends(get_db),
):
    username = data.username.strip().lower()

    user = (
        db.query(User)
        .filter(
            or_(
                func.lower(User.email) == username,
                func.lower(User.employee_id) == username,
            )
        )
        .first()
    )

    if (
        not user
        or not user.is_active
        or not verify_password(data.password, user.password_hash)
    ):
        raise HTTPException(401, "Invalid credentials")

    return {
        "access_token": create_access_token(user),
        "token_type": "bearer",
        "user": serialize_user(db, user),
    }


@app.get("/api/auth/me")
def current_user(
    user=Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return serialize_user(db, user)


@app.post("/api/auth/logout")
def logout(
    user=Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user.token_version += 1
    db.commit()

    return {"message": "Logged out successfully"}


@app.post("/api/auth/forgot-password")
def forgot_password(
    data: ForgotPasswordRequest,
    db: Session = Depends(get_db),
):
    username = data.username.strip().lower()

    user = (
        db.query(User)
        .filter(
            or_(
                func.lower(User.email) == username,
                func.lower(User.employee_id) == username,
            ),
            User.is_active.is_(True),
        )
        .first()
    )

    if user:
        queue_password_link(db, user, "reset")
        db.commit()

    return {
        "message": (
            "If your account is registered, "
            "a password reset link will be sent."
        )
    }


@app.post("/api/auth/reset-password")
def reset_password(
    data: ResetPasswordRequest,
    db: Session = Depends(get_db),
):
    record = (
        db.query(PasswordToken)
        .filter_by(
            token_hash=hash_token(data.token),
            used=False,
        )
        .with_for_update()
        .first()
    )

    if not record or record.expires_at <= now():
        raise HTTPException(400, "Invalid or expired password link")

    user = db.get(User, record.user_id)

    if not user:
        raise HTTPException(400, "Invalid account")

    if record.purpose == "reset" and not user.is_active:
        raise HTTPException(400, "Account unavailable")

    user.password_hash = hash_password(data.password)

    if record.purpose == "activation":
        user.is_active = True

    user.token_version += 1

    (
        db.query(PasswordToken)
        .filter_by(user_id=user.id, used=False)
        .update({"used": True})
    )

    db.commit()

    return {"message": "Password updated successfully"}


# ==========================================
# DEPARTMENTS AND ADMIN USER MANAGEMENT
# ==========================================

@app.get("/api/departments")
def departments(
    user=Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return db.query(Department).filter_by(is_active=True).all()


@app.get("/api/admin/departments")
def list_admin_departments(
    admin=Depends(require_admin),
    db: Session = Depends(get_db),
):
    departments = (
        db.query(Department)
        .order_by(Department.name.asc(), Department.id.asc())
        .all()
    )

    return [
        {
            "id": department.id,
            "name": department.name,
            "code": department.code,
            "email": department.email,
            "is_active": department.is_active,
        }
        for department in departments
    ]


@app.get("/api/admin/users")
def list_users(
    admin=Depends(require_admin),
    db: Session = Depends(get_db),
):
    return [
        serialize_user(db, user)
        for user in db.query(User).all()
    ]


@app.post("/api/admin/users")
def create_user(
    data: UserCreate,
    admin=Depends(require_admin),
    db: Session = Depends(get_db),
):
    email = str(data.email).lower()
    domain = os.getenv("ALLOWED_EMAIL_DOMAIN", "rithwikprojects.com")

    if not email.endswith("@" + domain.lower()):
        raise HTTPException(400, "Official company email required")

    department = db.get(Department, data.department_id)

    if not department or not department.is_active:
        raise HTTPException(400, "Invalid department")

    existing = (
        db.query(User)
        .filter(
            or_(
                func.lower(User.email) == email,
                func.lower(User.employee_id) == data.employee_id.lower(),
            )
        )
        .first()
    )

    if existing:
        raise HTTPException(409, "Employee ID or email already exists")

    user = User(
        employee_id=data.employee_id,
        full_name=data.full_name,
        email=email,
        department_id=data.department_id,
        designation=data.designation,
        role=data.role,
        is_active=False,
    )

    db.add(user)
    db.flush()

    queue_password_link(db, user, "activation")
    db.commit()

    return {"message": "Account created. Activation email queued."}


# ==========================================
# DASHBOARD
# ==========================================

@app.get("/api/dashboard")
def dashboard(
    user=Depends(require_staff),
    db: Session = Depends(get_db),
):
    tickets = scoped_tickets(db, user).all()

    status_counts = {}
    category_counts = {}
    priority_counts = {}
    monthly_counts = {}

    for ticket in tickets:
        status_counts[ticket.status] = (
            status_counts.get(ticket.status, 0) + 1
        )
        category_counts[ticket.category] = (
            category_counts.get(ticket.category, 0) + 1
        )
        priority_counts[ticket.priority] = (
            priority_counts.get(ticket.priority, 0) + 1
        )

        month = ticket.created_at.strftime("%Y-%m")
        monthly_counts[month] = monthly_counts.get(month, 0) + 1

    breached = sum(
        1
        for ticket in tickets
        if ticket.sla_deadline
        and ticket.sla_deadline < now()
        and ticket.status not in ["Resolved", "Closed"]
    )

    feedback = feedback_results(db, user, limit=5)

    return {
        "total": len(tickets),
        "new": status_counts.get("New", 0),
        "assigned": status_counts.get("Assigned", 0),
        "in_progress": status_counts.get("In Progress", 0),
        "pending_user": status_counts.get("Pending User", 0),
        "on_hold": status_counts.get("On Hold", 0),
        "resolved": status_counts.get("Resolved", 0),
        "closed": status_counts.get("Closed", 0),
        "reopened": status_counts.get("Reopened", 0),
        "sla_breached": breached,
        "average_rating": feedback["average_rating"],
        "feedback_total": feedback["total"],
        "recent_feedback": feedback["items"],
        "status_chart": [
            {"name": name, "value": value}
            for name, value in status_counts.items()
        ],
        "category_chart": [
            {"name": name, "value": value}
            for name, value in category_counts.items()
        ],
        "priority_chart": [
            {"name": name, "value": value}
            for name, value in priority_counts.items()
        ],
        "monthly_chart": [
            {"month": month, "tickets": count}
            for month, count in sorted(monthly_counts.items())
        ],
        "recent_tickets": [
            serialize_ticket(db, ticket)
            for ticket in sorted(
                tickets,
                key=lambda item: item.created_at,
                reverse=True,
            )[:10]
        ],
    }

@app.get("/api/admin/ticket-charts")
def admin_ticket_charts(
    admin=Depends(require_admin),
    db: Session = Depends(get_db),
):
    timezone_name = "Asia/Kolkata"
    today = datetime.now(ZoneInfo(timezone_name)).date()

    # PostgreSQL timestamp columns without a timezone are treated as UTC.
    # Columns declared with timezone=True already represent an instant.
    created_column = Ticket.__table__.c.created_at
    created_instant = created_column

    if not getattr(created_column.type, "timezone", False):
        created_instant = func.timezone("UTC", created_column)

    local_day = func.date(func.timezone(timezone_name, created_instant))

    departments = (
        db.query(Department.id, Department.name)
        .order_by(Department.name.asc(), Department.id.asc())
        .all()
    )

    department_counts = dict(
        db.query(Ticket.department_id, func.count(Ticket.id))
        .group_by(Ticket.department_id)
        .all()
    )

    department_tickets = [
        {
            "id": department_id,
            "name": department_name,
            "count": department_counts.get(department_id, 0),
        }
        for department_id, department_name in departments
    ]

    if department_counts.get(None, 0):
        department_tickets.append({
            "id": None,
            "name": "Manual Triage",
            "count": department_counts[None],
        })

    priority_counts = Counter()

    for priority, count in (
        db.query(Ticket.priority, func.count(Ticket.id))
        .group_by(Ticket.priority)
        .all()
    ):
        label = (priority or "").strip() or "Unspecified"
        priority_counts[label] += count

    priority_tickets = [
        {"name": name, "count": count}
        for name, count in sorted(
            priority_counts.items(),
            key=lambda item: (-item[1], item[0]),
        )
    ]

    daily_counts = Counter()
    weekly_counts = Counter()
    monthly_counts = Counter()
    yearly_counts = Counter()

    # Aggregate in PostgreSQL so the browser receives counts instead of tickets.
    date_rows = (
        db.query(local_day.label("day"), func.count(Ticket.id))
        .filter(Ticket.created_at.isnot(None))
        .group_by(local_day)
        .all()
    )

    for day, count in date_rows:
        week_start = day - timedelta(days=day.weekday())

        daily_counts[day] += count
        weekly_counts[week_start] += count
        monthly_counts[(day.year, day.month)] += count
        yearly_counts[day.year] += count

    daily = []
    for offset in range(6, -1, -1):
        day = today - timedelta(days=offset)
        daily.append({
            "name": day.strftime("%d %b"),
            "count": daily_counts[day],
        })

    weekly = []
    current_monday = today - timedelta(days=today.weekday())

    for offset in range(7, -1, -1):
        monday = current_monday - timedelta(weeks=offset)
        weekly.append({
            "name": monday.strftime("%d %b"),
            "count": weekly_counts[monday],
        })

    monthly = []
    current_month_index = today.year * 12 + today.month - 1

    for offset in range(11, -1, -1):
        year, month_index = divmod(current_month_index - offset, 12)
        month = month_index + 1

        monthly.append({
            "name": date(year, month, 1).strftime("%b %Y"),
            "count": monthly_counts[(year, month)],
        })

    first_year = min([today.year, *yearly_counts.keys()])
    yearly = [
        {"name": str(year), "count": yearly_counts[year]}
        for year in range(first_year, today.year + 1)
    ]

    return {
        "department_tickets": department_tickets,
        "priority_tickets": priority_tickets,
        "trends": {
            "daily": daily,
            "weekly": weekly,
            "monthly": monthly,
            "yearly": yearly,
        },
    }

# ==========================================
# TICKET MANAGEMENT
# ==========================================

@app.get("/api/ticket-options")
def ticket_options(user=Depends(require_employee), db: Session = Depends(get_db)):
    departments = db.query(Department).filter_by(is_active=True).order_by(Department.name).all()
    return [
        {"id": dept.id, "name": dept.name, "categories": CATEGORIES.get(dept.code, []) + ["Unclassified"]}
        for dept in departments
    ]


@app.post("/api/tickets", status_code=201)
def create_ticket(data: TicketCreate, user=Depends(require_employee), db: Session = Depends(get_db)):
    department = db.get(Department, data.department_id)
    if not department or not department.is_active:
        raise HTTPException(400, "Select an active department")
    if data.category not in CATEGORIES.get(department.code, []) + ["Unclassified"]:
        raise HTTPException(400, "Select a category for this department")
    subject, description = data.subject.strip(), data.description.strip()
    if not subject or not description:
        raise HTTPException(400, "Enter a subject and description")

    home_department = db.get(Department, user.department_id) if user.department_id else None
    priority = calculate_priority(data.impact, data.urgency)
    ticket = Ticket(
        ticket_number=f"RPPL-{department.code}-{uuid.uuid4().hex[:12].upper()}",
        requester_id=user.id, requester_name=user.full_name, requester_email=user.email,
        employee_id=user.employee_id, employee_department=home_department.name if home_department else None,
        department_id=department.id, category=data.category, subject=subject, description=description,
        source="Portal", confidential=department.code == "HR", status="New",
        impact=data.impact, urgency=data.urgency, priority=priority, sla_deadline=calculate_deadline(priority),
    )
    db.add(ticket)
    db.flush()
    db.add(TicketHistory(ticket_id=ticket.id, changed_by=user.id, new_status="New",
                         remarks="Ticket submitted through the employee portal"))
    db.commit()
    return serialize_ticket(db, ticket)



@app.get("/api/tickets")
def list_tickets(
    status: str = "",
    category: str = "",
    search: str = "",
    priority: str = "",
    department_id: int | None = Query(default=None),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    user=Depends(require_staff),
    db: Session = Depends(get_db),
):
    query = scoped_tickets(db, user)

    # Department filter
    if department_id is not None:
        query = query.filter(
            Ticket.department_id == department_id
        )

    # Status filter
    if status:
        query = query.filter(
            Ticket.status == status
        )

    # Category filter
    if category:
        query = query.filter(
            Ticket.category == category
        )

    # Priority filter
    priority_text = priority.strip()

    if priority_text:
        query = query.filter(
            Ticket.priority.ilike(priority_text)
        )

    # Search filter
    search_text = search.strip()

    if search_text:
        pattern = f"%{search_text}%"

        query = query.filter(
            or_(
                Ticket.subject.ilike(pattern),
                Ticket.ticket_number.ilike(pattern),
                Ticket.requester_email.ilike(pattern),
            )
        )

    # Total count after applying all filters
    total = query.count()

    # Pagination
    tickets = (
        query
        .order_by(
            Ticket.created_at.desc(),
            Ticket.id.desc()
        )
        .offset((page - 1) * limit)
        .limit(limit)
        .all()
    )

    return {
        "total": total,
        "page": page,
        "limit": limit,
        "items": [
            serialize_ticket(db, ticket)
            for ticket in tickets
        ],
    }


@app.get("/api/tickets/{ticket_id}")
def ticket_details(
    ticket_id: int,
    user=Depends(require_staff),
    db: Session = Depends(get_db),
):
    ticket = get_ticket(db, user, ticket_id)

    history = (
        db.query(TicketHistory)
        .filter_by(ticket_id=ticket.id)
        .order_by(TicketHistory.created_at.desc())
        .all()
    )

    feedback = (
        db.query(Feedback)
        .filter_by(ticket_id=ticket.id)
        .all()
    )

    return {
        **serialize_ticket(db, ticket),
        "history": history,
        "feedback": feedback,
    }


@app.get("/api/agents")
def agents(
    user=Depends(require_staff),
    db: Session = Depends(get_db),
):
    query = db.query(User).filter(
        User.is_active.is_(True),
        User.role.in_(["agent"]),
    )

    if user.role != "admin":
        query = query.filter(
            User.department_id == user.department_id
        )

    return [
        {
            "id": agent.id,
            "full_name": agent.full_name,
            "department_id": agent.department_id,
        }
        for agent in query.all()
    ]


@app.patch("/api/tickets/{ticket_id}/route")
def route_ticket(
    ticket_id: int,
    department_id: int,
    admin=Depends(require_admin),
    db: Session = Depends(get_db),
):
    ticket = db.get(Ticket, ticket_id)
    department = db.get(Department, department_id)

    if not ticket or not department:
        raise HTTPException(404, "Ticket or department not found")

    if ticket.department_id is not None:
        raise HTTPException(
            400,
            "Only unclassified tickets can be routed here",
        )

    ticket.department_id = department.id
    ticket.confidential = department.code == "HR"
    ticket.category = "Unclassified"

    db.commit()

    return {"message": "Ticket routed successfully"}


TRANSITIONS = {
    "New": ["Assigned", "In Progress"],
    "Assigned": ["In Progress", "Pending User", "On Hold"],
    "In Progress": ["Pending User", "On Hold", "Resolved"],
    "Pending User": ["In Progress"],
    "On Hold": ["In Progress"],
    "Reopened": ["Assigned", "In Progress"],
    "Resolved": ["Reopened"],
    "Closed": [],
}


@app.patch("/api/tickets/{ticket_id}/status")
def update_ticket_status(
    ticket_id: int,
    data: TicketStatusUpdate,
    user=Depends(require_staff),
    db: Session = Depends(get_db),
):
    # scoped_tickets() limits agents to tickets assigned to their own account.
    ticket = get_ticket(db, user, ticket_id)

    if user.role not in {"agent", "admin", "manager"}:
        raise HTTPException(403, "Support staff access required")

    if ticket.status == "Closed":
        raise HTTPException(400, "Closed tickets cannot be modified")

    old_status = ticket.status
    new_status = data.status.strip()

    if new_status == old_status:
        return {
            "message": "Ticket status is unchanged",
            "ticket": serialize_ticket(db, ticket),
        }

    if new_status not in TRANSITIONS.get(old_status, []):
        raise HTTPException(
            status_code=400,
            detail=f"Cannot change {old_status} to {new_status}",
        )

    # Status-only updates must not alter category, assignment, priority,
    # resolution notes, or any other ticket field.
    if new_status == "Resolved" and ticket.category == "Unclassified":
        raise HTTPException(
            400,
            "This ticket cannot be resolved until a category is selected by an authorized user",
        )

    if new_status in ["Assigned", "In Progress", "Resolved"] and not ticket.assigned_to:
        raise HTTPException(400, "Assign an agent first")

    ticket.status = new_status

    if new_status == "Resolved":
        ticket.resolved_at = now()
        queue_resolution_email(db, ticket)

    if new_status == "Reopened":
        ticket.resolved_at = None
        (
            db.query(FeedbackToken)
            .filter_by(ticket_id=ticket.id, used=False)
            .update({"used": True})
        )

    db.add(
        TicketHistory(
            ticket_id=ticket.id,
            changed_by=user.id,
            old_status=old_status,
            new_status=new_status,
            remarks="Ticket status updated",
        )
    )

    db.commit()
    db.refresh(ticket)

    return {
        "message": "Ticket status updated successfully",
        "ticket": serialize_ticket(db, ticket),
    }


@app.patch("/api/tickets/{ticket_id}")
def update_ticket(
    ticket_id: int,
    data: TicketUpdate,
    user=Depends(require_staff),
    db: Session = Depends(get_db),
):
    ticket = get_ticket(db, user, ticket_id)

    if user.role == "agent":
        raise HTTPException(
            status_code=403,
            detail="Agents can update ticket status only using the status endpoint",
        )

    if ticket.status == "Closed":
        raise HTTPException(400, "Closed tickets cannot be modified")

    if not ticket.department_id:
        raise HTTPException(400, "Assign a department before processing")

    old_status = ticket.status
    changes = data.model_dump(exclude_unset=True)
    new_status = changes.get("status", old_status)

    if new_status is None:
        raise HTTPException(400, "Status is required")

    if (
        new_status != old_status
        and new_status not in TRANSITIONS.get(old_status, [])
    ):
        raise HTTPException(
            400,
            f"Cannot change {old_status} to {new_status}",
        )

    if "assigned_to" in changes:
        agent_id = changes["assigned_to"]

        if agent_id is not None:
            agent = db.get(User, agent_id)

            if (
                not agent
                or not agent.is_active
                or agent.role not in ["agent", "manager"]
                or agent.department_id != ticket.department_id
            ):
                raise HTTPException(400, "Invalid department agent")

    department = db.get(Department, ticket.department_id)

    if "category" in changes:
        allowed = CATEGORIES.get(department.code, []) + ["Unclassified"]

        if changes["category"] not in allowed:
            raise HTTPException(400, "Invalid department category")

    for field, value in changes.items():
        if value is not None or field == "assigned_to":
            setattr(ticket, field, value)

    if (
        ticket.status in ["Assigned", "In Progress", "Resolved"]
        and not ticket.assigned_to
    ):
        raise HTTPException(400, "Assign an agent first")

    if ticket.status == "Resolved":
        if not ticket.resolution_notes or not ticket.resolution_notes.strip():
            raise HTTPException(400, "Resolution notes are required")

        if ticket.category == "Unclassified":
            raise HTTPException(400, "Select a ticket category")

    new_priority = calculate_priority(ticket.impact, ticket.urgency)

    if new_priority != ticket.priority:
        ticket.priority = new_priority
        ticket.sla_deadline = calculate_deadline(
            new_priority,
            ticket.created_at,
        )

    if ticket.status == "Resolved" and old_status != "Resolved":
        ticket.resolved_at = now()
        queue_resolution_email(db, ticket)

    if ticket.status == "Reopened" and old_status != "Reopened":
        ticket.resolved_at = None

        (
            db.query(FeedbackToken)
            .filter_by(ticket_id=ticket.id, used=False)
            .update({"used": True})
        )

    db.add(
        TicketHistory(
            ticket_id=ticket.id,
            changed_by=user.id,
            old_status=old_status,
            new_status=ticket.status,
            remarks=(
                ticket.resolution_notes
                if ticket.status == "Resolved"
                else "Ticket updated"
            ),
        )
    )

    db.commit()

    return {
        "message": "Ticket updated successfully",
        "ticket": serialize_ticket(db, ticket),
    }


# ==========================================
# EMAIL MANAGEMENT
# ==========================================

@app.get("/api/email-logs")
def email_logs(
    user=Depends(require_staff),
    db: Session = Depends(get_db),
):
    query = db.query(EmailOutbox)

    if user.role != "admin":
        query = (
            query.join(Ticket, EmailOutbox.ticket_id == Ticket.id)
            .filter(Ticket.department_id == user.department_id)
        )

    records = query.order_by(EmailOutbox.id.desc()).limit(100).all()

    return [
        {
            "id": item.id,
            "recipient": item.recipient,
            "subject": item.subject,
            "status": item.status,
            "attempts": item.attempts,
            "created_at": item.created_at,
        }
        for item in records
    ]


# ==========================================
# STAFF FEEDBACK RESULTS AND DASHBOARD DATA
# ==========================================

def feedback_results(db, user, *, limit, offset=0):
    visible_ids = scoped_tickets(db, user).with_entities(Ticket.id)

    query = (
        db.query(Feedback, Ticket)
        .join(Ticket, Feedback.ticket_id == Ticket.id)
        .filter(Ticket.id.in_(visible_ids))
    )

    total, average = query.with_entities(
        func.count(Feedback.id),
        func.avg(Feedback.rating),
    ).one()

    rows = (
        query.order_by(Feedback.id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )

    return {
        "total": total,
        "average_rating": (
            round(float(average), 2)
            if average is not None
            else None
        ),
        "items": [
            {
                "id": feedback.id,
                "ticket_id": ticket.id,
                "ticket_number": ticket.ticket_number,
                "subject": ticket.subject,
                "rating": feedback.rating,
                "issue_resolved": feedback.issue_resolved,
                "comments": feedback.comments,
            }
            for feedback, ticket in rows
        ],
    }


@app.get("/api/feedback-results")
def list_feedback_results(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    user=Depends(require_staff),
    db: Session = Depends(get_db),
):
    result = feedback_results(
        db,
        user,
        limit=limit,
        offset=(page - 1) * limit,
    )

    return {
        **result,
        "page": page,
        "page_size": limit,
    }


# ==========================================
# REQUESTER FEEDBACK FROM RESOLUTION EMAIL
# ==========================================

@app.get("/api/feedback")
def feedback_details(
    token: str,
    db: Session = Depends(get_db),
):
    record = (
        db.query(FeedbackToken)
        .filter_by(token_hash=hash_token(token), used=False)
        .first()
    )

    if not record or record.expires_at <= now():
        raise HTTPException(400, "Feedback link is invalid or expired")

    ticket = db.get(Ticket, record.ticket_id)

    if not ticket or ticket.status != "Resolved":
        raise HTTPException(400, "Ticket is not awaiting feedback")

    return {
        "ticket_number": ticket.ticket_number,
        "subject": ticket.subject,
    }


@app.post("/api/feedback")
def submit_feedback(
    data: FeedbackRequest,
    db: Session = Depends(get_db),
):
    record = (
        db.query(FeedbackToken)
        .filter_by(
            token_hash=hash_token(data.token),
            used=False,
        )
        .with_for_update()
        .first()
    )

    if not record or record.expires_at <= now():
        raise HTTPException(400, "Invalid or expired feedback link")

    ticket = (
        db.query(Ticket)
        .filter_by(id=record.ticket_id)
        .with_for_update()
        .first()
    )

    if not ticket or ticket.status != "Resolved":
        raise HTTPException(400, "Ticket is not awaiting feedback")

    db.add(
        Feedback(
            ticket_id=ticket.id,
            rating=data.rating,
            issue_resolved=data.issue_resolved,
            comments=data.comments,
        )
    )

    old_status = ticket.status

    if data.issue_resolved:
        ticket.status = "Closed"
        ticket.closed_at = now()
    else:
        ticket.status = "Reopened"
        ticket.resolved_at = None

    record.used = True

    db.add(
        TicketHistory(
            ticket_id=ticket.id,
            old_status=old_status,
            new_status=ticket.status,
            remarks="Requester submitted feedback",
        )
    )

    db.commit()

    return {
        "message": "Thank you for your feedback",
        "status": ticket.status,
    }


# ==========================================
# LOCAL DEMO EMAIL SIMULATION
# ==========================================

@app.post("/api/demo/email")
def demo_email(
    data: DemoEmailRequest,
    user=Depends(require_staff),
    db: Session = Depends(get_db),
):
    if os.getenv("DEMO_MODE", "false").lower() != "true":
        raise HTTPException(404, "Not available")

    if user.role != "admin":
        department = db.get(Department, user.department_id)

        if str(data.recipient).lower() != department.email.lower():
            raise HTTPException(403, "Invalid department")

    ticket = create_ticket_from_email(
        db=db,
        sender=str(data.sender),
        sender_name="Demo Employee",
        recipients=[str(data.recipient)],
        cc=[os.environ["MAILBOX"]],
        subject=data.subject,
        body=data.body,
        message_id=str(uuid.uuid4()),
    )

    if not ticket:
        raise HTTPException(400, "Email rejected")

    return {
        "message": "Demo email processed",
        "ticket_number": ticket.ticket_number,
    }


@app.get("/api/demo/outbox")
def demo_outbox(
    admin=Depends(require_admin),
    db: Session = Depends(get_db),
):
    if os.getenv("DEMO_MODE", "false").lower() != "true":
        raise HTTPException(404, "Not available")

    if os.getenv("EMAIL_ENABLED", "false").lower() == "true":
        raise HTTPException(403, "Demo outbox disabled")

    return (
        db.query(EmailOutbox)
        .order_by(EmailOutbox.id.desc())
        .limit(30)
        .all()
    )


class EmployeeProfileUpdate(BaseModel):
    full_name: str = Field(min_length=1, max_length=150)


class EmployeePasswordChange(BaseModel):
    current_password: str = Field(min_length=1, max_length=1024)
    new_password: str = Field(min_length=12, max_length=128)


class EmployeeTicketFeedback(BaseModel):
    rating: int = Field(ge=1, le=5)
    issue_resolved: bool
    comments: str = Field(default="", max_length=2000)



@app.get("/api/employee/workspace")
def employee_workspace(
    user=Depends(require_employee),
    db: Session = Depends(get_db),
):
    tickets = (
        db.query(Ticket)
        .filter(Ticket.requester_id == user.id)
        .order_by(Ticket.created_at.desc(), Ticket.id.desc())
        .all()
    )

    priority_counts = {
        "Critical": 0,
        "High": 0,
        "Medium": 0,
        "Low": 0,
    }

    status_counts = Counter()

    for ticket in tickets:
        status_counts[ticket.status] += 1

        if ticket.priority in priority_counts:
            priority_counts[ticket.priority] += 1

    # Get this employee's notification clearing state
    state = (
        db.query(EmployeeNotificationState)
        .filter(EmployeeNotificationState.user_id == user.id)
        .first()
    )

    last_cleared_event_id = (
        state.last_cleared_event_id if state else 0
    )

    # Fetch only notifications created after the last clear action
    events = (
        db.query(TicketHistory, Ticket)
        .join(Ticket, Ticket.id == TicketHistory.ticket_id)
        .filter(
            Ticket.requester_id == user.id,
            TicketHistory.id > last_cleared_event_id,
            TicketHistory.new_status.isnot(None),
            or_(
                TicketHistory.old_status.is_(None),
                TicketHistory.old_status != TicketHistory.new_status,
            ),
        )
        .order_by(
            TicketHistory.created_at.desc(),
            TicketHistory.id.desc(),
        )
        .limit(50)
        .all()
    )

    return {
        "counts": {
            "total": len(tickets),
            "in_progress": status_counts["In Progress"],
            "on_hold": status_counts["On Hold"],
            "resolved": status_counts["Resolved"],
            "priority": priority_counts,
        },

        "tickets": [
            {
                "id": ticket.id,
                "ticket_number": ticket.ticket_number,
                "subject": ticket.subject,
                "description": ticket.description,
                "category": ticket.category,
                "priority": ticket.priority,
                "status": ticket.status,
                "created_at": ticket.created_at,
            }
            for ticket in tickets
        ],

        "notifications": [
            {
                "id": event.id,
                "ticket_id": ticket.id,
                "ticket_number": ticket.ticket_number,
                "subject": ticket.subject,
                "old_status": event.old_status,
                "new_status": event.new_status,
                "created_at": event.created_at,
            }
            for event, ticket in events
        ],
    }


@app.delete("/api/employee/notifications")
def clear_employee_notifications(
    user=Depends(require_employee),
    db: Session = Depends(get_db),
):
    latest_event_id = (
        db.query(func.coalesce(func.max(TicketHistory.id), 0))
        .join(Ticket, Ticket.id == TicketHistory.ticket_id)
        .filter(Ticket.requester_id == user.id)
        .scalar()
    )

    state = (
        db.query(EmployeeNotificationState)
        .filter(EmployeeNotificationState.user_id == user.id)
        .first()
    )

    if state:
        state.last_cleared_event_id = latest_event_id
    else:
        state = EmployeeNotificationState(
            user_id=user.id,
            last_cleared_event_id=latest_event_id,
        )
        db.add(state)

    db.commit()

    return {
        "message": "All notifications cleared successfully.",
        "notification_count": 0,
    }

@app.patch("/api/employee/profile")
def update_employee_profile(
    data: EmployeeProfileUpdate,
    user=Depends(require_employee),
    db: Session = Depends(get_db),
):
    full_name = data.full_name.strip()

    if not full_name:
        raise HTTPException(400, "Enter your full name")

    user.full_name = full_name
    db.commit()
    db.refresh(user)

    return serialize_user(db, user)


@app.post("/api/employee/change-password")
def change_employee_password(
    data: EmployeePasswordChange,
    user=Depends(require_employee),
    db: Session = Depends(get_db),
):
    account = (
        db.query(User)
        .filter(User.id == user.id)
        .with_for_update()
        .populate_existing()
        .one()
    )

    if not verify_password(data.current_password, account.password_hash):
        raise HTTPException(400, "Current password is incorrect")

    if data.current_password == data.new_password:
        raise HTTPException(400, "Choose a different new password")

    account.password_hash = hash_password(data.new_password)
    account.token_version += 1

    db.query(PasswordToken).filter_by(
        user_id=account.id,
        used=False,
    ).update({"used": True}, synchronize_session=False)

    db.commit()

    return {"message": "Password changed. Sign in with your new password."}


@app.post("/api/employee/tickets/{ticket_id}/feedback")
def employee_ticket_feedback(
    ticket_id: int,
    data: EmployeeTicketFeedback,
    user=Depends(require_employee),
    db: Session = Depends(get_db),
):
    ticket = (
        db.query(Ticket)
        .filter(
            Ticket.id == ticket_id,
            Ticket.requester_id == user.id,
        )
        .with_for_update()
        .first()
    )

    if not ticket:
        raise HTTPException(404, "Ticket not found")

    if ticket.status != "Resolved":
        raise HTTPException(409, "This ticket is no longer awaiting feedback")

    db.add(
        Feedback(
            ticket_id=ticket.id,
            rating=data.rating,
            issue_resolved=data.issue_resolved,
            comments=data.comments.strip(),
        )
    )

    if data.issue_resolved:
        ticket.status = "Closed"
        ticket.closed_at = now()
    else:
        ticket.status = "Reopened"
        ticket.resolved_at = None

    db.add(
        TicketHistory(
            ticket_id=ticket.id,
            changed_by=user.id,
            old_status="Resolved",
            new_status=ticket.status,
            remarks="Employee submitted feedback through the portal",
        )
    )

    db.commit()

    return {
        "message": "Feedback submitted successfully",
        "status": ticket.status,
    }




@app.patch("/api/profile")
def update_profile(
    data: dict = Body(...),
    user=Depends(get_current_user),
    db: Session = Depends(get_db),
):
    full_name = data.get("full_name")
    designation = data.get("designation")

    if full_name is not None:
        full_name = full_name.strip()

        if not full_name:
            raise HTTPException(
                status_code=400,
                detail="Name cannot be empty"
            )

        if len(full_name) > 150:
            raise HTTPException(
                status_code=400,
                detail="Name is too long"
            )

        user.full_name = full_name

    if designation is not None:
        designation = designation.strip()

        if len(designation) > 100:
            raise HTTPException(
                status_code=400,
                detail="Designation is too long"
            )

        user.designation = designation

    db.commit()
    db.refresh(user)

    return {
        "message": "Profile updated successfully",
        "user": serialize_user(db, user)
    }