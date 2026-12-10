from typing import Optional, Literal

from pydantic import BaseModel, EmailStr, Field


class LoginRequest(BaseModel):
    username: str
    password: str


class UserCreate(BaseModel):
    employee_id: str
    full_name: str
    email: EmailStr
    department_id: int
    designation: str
    role: Literal["agent", "manager", "employee"] = "agent"


class ForgotPasswordRequest(BaseModel):
    username: str


class ResetPasswordRequest(BaseModel):
    token: str

    password: str = Field(
        min_length=12,
        max_length=128
    )


class TicketUpdate(BaseModel):
    category: Optional[str] = None
    subcategory: Optional[str] = None

    impact: Optional[
        Literal["Low", "Medium", "High"]
    ] = None

    urgency: Optional[
        Literal["Low", "Medium", "High"]
    ] = None

    status: Optional[
        Literal[
            "New",
            "Assigned",
            "In Progress",
            "Pending User",
            "On Hold",
            "Resolved",
            "Reopened"
        ]
    ] = None

    assigned_to: Optional[int] = None

    project_name: Optional[str] = None
    site_location: Optional[str] = None

    asset_id: Optional[str] = None
    device_type: Optional[str] = None
    operating_system: Optional[str] = None

    payroll_month: Optional[str] = None
    from_date: Optional[str] = None
    to_date: Optional[str] = None

    resolution_notes: Optional[str] = None


class FeedbackRequest(BaseModel):
    token: str

    rating: int = Field(ge=1, le=5)

    issue_resolved: bool

    comments: str = Field(
        default="",
        max_length=2000
    )


class DemoEmailRequest(BaseModel):
    sender: EmailStr
    recipient: EmailStr
    subject: str
    body: str

class TicketCreate(BaseModel):
    department_id: int = Field(gt=0)
    subject: str = Field(min_length=1, max_length=500)
    description: str = Field(min_length=1, max_length=20000)
    category: str = Field(min_length=1, max_length=100)
    impact: Literal["Low", "Medium", "High"] = "Medium"
    urgency: Literal["Low", "Medium", "High"] = "Medium"

