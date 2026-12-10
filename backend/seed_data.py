import argparse
import os

from sqlalchemy import func, or_
from sqlalchemy.exc import IntegrityError

from database import Base, SessionLocal, engine
from models import Department, PasswordToken, User
from security import hash_password


ADMIN_EMPLOYEE_ID = "RPPL-ADMIN"


def required_env(name):
    value = os.getenv(name)

    if value is None or not value.strip():
        raise ValueError(f"Missing required environment variable: {name}")

    # Preserve the exact password, including any intentional spaces.
    if name.endswith("_PASSWORD"):
        return value

    return value.strip()


def get_or_create_department(db, code, name, email):
    department = db.query(Department).filter(
        func.lower(Department.code) == code.lower()
    ).one_or_none()

    if department is not None:
        return department

    department = Department(
        code=code,
        name=name,
        email=email.lower(),
        is_active=True,
    )

    db.add(department)
    db.flush()

    return department


def find_account(db, employee_id, email):
    accounts = db.query(User).filter(
        or_(
            func.lower(User.employee_id) == employee_id.lower(),
            func.lower(User.email) == email.lower(),
        )
    ).all()

    if not accounts:
        return None

    if len(accounts) == 1:
        account = accounts[0]

        if (
            account.employee_id.lower() == employee_id.lower()
            and account.email.lower() == email.lower()
        ):
            return account

    raise ValueError(
        f"Account conflict for {employee_id}. The employee ID or email "
        "already belongs to a different account. Check the existing user."
    )


def create_admin(db, email, department):
    admin = find_account(db, ADMIN_EMPLOYEE_ID, email)

    if admin is not None:
        if admin.role != "admin":
            raise ValueError(
                "RPPL-ADMIN exists with a different role. "
                "Check the account before making changes."
            )

        state = "active" if admin.is_active else "inactive"
        return (
            f"Admin already exists and is {state}. "
            "Its password was kept. To set a new password and activate "
            "this account, run: python seed_data.py --reset-admin"
        )

    db.add(
        User(
            employee_id=ADMIN_EMPLOYEE_ID,
            full_name="System Administrator",
            email=email,
            password_hash=hash_password(required_env("ADMIN_PASSWORD")),
            department_id=department.id,
            designation="Administrator",
            role="admin",
            is_active=True,
        )
    )

    return f"Active admin created: {email} (employee ID: {ADMIN_EMPLOYEE_ID})."


def reset_admin(db, email):
    admin = find_account(db, ADMIN_EMPLOYEE_ID, email)

    if admin is None:
        raise ValueError(
            "Admin account does not exist. Run python seed_data.py first."
        )

    if admin.role != "admin":
        raise ValueError(
            "The matching account does not have the admin role. "
            "Check the account before making changes."
        )

    admin.password_hash = hash_password(required_env("ADMIN_PASSWORD"))
    admin.is_active = True
    admin.token_version = (admin.token_version or 0) + 1

    # Invalidate outstanding activation and password-reset links.
    db.query(PasswordToken).filter(
        PasswordToken.user_id == admin.id,
        PasswordToken.used.is_(False),
    ).update(
        {PasswordToken.used: True},
        synchronize_session=False,
    )

    return f"Admin password updated. Account is active: {email}."


def create_demo_agent(
    db, employee_id, full_name, email, department, designation, password_key
):
    existing = find_account(db, employee_id, email)

    if existing is not None:
        return

    db.add(
        User(
            employee_id=employee_id,
            full_name=full_name,
            email=email,
            password_hash=hash_password(required_env(password_key)),
            department_id=department.id,
            designation=designation,
            role="agent",
            is_active=True,
        )
    )


def seed(reset_existing_admin=False):
    email = required_env("ADMIN_EMAIL").lower()

    # Print the host and database name without exposing the connection password.
    print(f"Database host: {engine.url.host}")
    print(f"Database name: {engine.url.database}")

    if not reset_existing_admin:
        Base.metadata.create_all(bind=engine)

    with SessionLocal.begin() as db:
        if reset_existing_admin:
            message = reset_admin(db, email)
        else:
            it = get_or_create_department(
                db, "IT", "IT Support", required_env("IT_EMAIL")
            )
            hr = get_or_create_department(
                db, "HR", "Human Resources", required_env("HR_EMAIL")
            )

            message = create_admin(db, email, it)

            if os.getenv("DEMO_MODE", "false").strip().lower() == "true":
                create_demo_agent(
                    db,
                    "RPPL-IT001",
                    "IT Support Agent",
                    "it.demo@rithwikprojects.com",
                    it,
                    "IT Engineer",
                    "IT_DEMO_PASSWORD",
                )
                create_demo_agent(
                    db,
                    "RPPL-HR001",
                    "HR Support Agent",
                    "hr.demo@rithwikprojects.com",
                    hr,
                    "HR Executive",
                    "HR_DEMO_PASSWORD",
                )

    # This prints only after the transaction commits successfully.
    print(message)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Set up RPPL Service Desk departments and accounts."
    )
    parser.add_argument(
        "--reset-admin",
        action="store_true",
        help="Reset the matching existing admin's password and activate it.",
    )
    args = parser.parse_args()

    try:
        seed(reset_existing_admin=args.reset_admin)
    except ValueError as error:
        parser.exit(1, f"Setup stopped: {error}\n")
    except IntegrityError:
        parser.exit(
            1,
            "Setup stopped because a database constraint was violated. "
            "Account and department changes from this run were rolled back. "
            "Check for duplicate employee IDs, emails, or departments.\n",
        )