import os

from database import Base, engine, SessionLocal

from models import Department, User

from security import hash_password


def seed():
    Base.metadata.create_all(bind=engine)

    db = SessionLocal()

    try:
        departments = [
            {
                "name": "IT Support",
                "code": "IT",
                "email": os.environ["IT_EMAIL"]
            },
            {
                "name": "Human Resources",
                "code": "HR",
                "email": os.environ["HR_EMAIL"]
            }
        ]

        for item in departments:

            existing = db.query(
                Department
            ).filter_by(
                code=item["code"]
            ).first()

            if not existing:
                db.add(Department(**item))

        db.commit()

        it = db.query(Department).filter_by(
            code="IT"
        ).first()

        hr = db.query(Department).filter_by(
            code="HR"
        ).first()

        users = [
            {
                "employee_id": "RPPL-ADMIN",
                "full_name": "System Administrator",
                "email": os.environ["ADMIN_EMAIL"],
                "department_id": it.id,
                "designation": "Administrator",
                "role": "admin",
                "password": os.environ["ADMIN_PASSWORD"]
            }
        ]

        if os.getenv(
            "DEMO_MODE", "false"
        ).lower() == "true":

            users.extend([
                {
                    "employee_id": "RPPL-IT001",
                    "full_name": "IT Support Agent",
                    "email": "it.demo@rithwikprojects.com",
                    "department_id": it.id,
                    "designation": "IT Engineer",
                    "role": "agent",
                    "password": "ITDemo@2026!"
                },
                {
                    "employee_id": "RPPL-HR001",
                    "full_name": "HR Support Agent",
                    "email": "hr.demo@rithwikprojects.com",
                    "department_id": hr.id,
                    "designation": "HR Executive",
                    "role": "agent",
                    "password": "HRDemo@2026!"
                }
            ])

        for item in users:

            existing = db.query(User).filter_by(
                employee_id=item["employee_id"]
            ).first()

            if not existing:
                password = item.pop("password")

                db.add(
                    User(
                        **item,
                        password_hash=hash_password(password),
                        is_active=True
                    )
                )

        db.commit()

        print("Departments and users created successfully.")

    finally:
        db.close()


if __name__ == "__main__":
    seed()