from collections import Counter
from datetime import date, datetime, time, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query

from models import Ticket


IST = timezone(timedelta(hours=5, minutes=30))
UTC = timezone.utc

PAGE_SIZE = 25
MAX_REPORT_DAYS = 366
COMPLETED_STATUSES = {"Resolved", "Closed"}

SLA_OUTCOMES = (
    "Met",
    "Resolved late",
    "Within target",
    "Overdue",
    "Unknown",
)


def as_utc(value):
    if value is None:
        return None

    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)

    return value.astimezone(UTC)


def india_day(value):
    return as_utc(value).astimezone(IST).date().isoformat()


def report_period(start: date, end: date):
    if end < start:
        raise HTTPException(
            status_code=422,
            detail="The end date must be on or after the start date.",
        )

    days = (end - start).days + 1

    if days > MAX_REPORT_DAYS:
        raise HTTPException(
            status_code=422,
            detail=f"Select a date range of up to {MAX_REPORT_DAYS} days.",
        )

    if start == date.min or end == date.max:
        raise HTTPException(
            status_code=422,
            detail="Choose dates within the supported reporting range.",
        )

    first = datetime.combine(start, time.min, IST).astimezone(UTC)
    stop = datetime.combine(
        end + timedelta(days=1),
        time.min,
        IST,
    ).astimezone(UTC)

    return first, stop


def date_keys(start, end):
    for offset in range((end - start).days + 1):
        yield (start + timedelta(days=offset)).isoformat()


def resolution_sla(status, created_at, deadline, resolved_at, measured_at):
    deadline = as_utc(deadline)

    if deadline is None:
        return "Unknown"

    if status in COMPLETED_STATUSES:
        resolved_at = as_utc(resolved_at)
        created_at = as_utc(created_at)

        if resolved_at is None:
            return "Unknown"

        if created_at is not None and resolved_at < created_at:
            return "Unknown"

        return "Met" if resolved_at <= deadline else "Resolved late"

    return "Overdue" if measured_at > deadline else "Within target"


def make_reporting_router(visible_tickets):
    router = APIRouter(tags=["Service Desk Reporting"])

    def filtered_tickets(
        period=Depends(report_period),
        tickets=Depends(visible_tickets),
    ):
        first, stop = period

        # Existing timezone-naive ticket timestamps are stored in UTC.
        if not Ticket.created_at.type.timezone:
            first = first.replace(tzinfo=None)
            stop = stop.replace(tzinfo=None)

        return tickets.order_by(None).filter(
            Ticket.created_at >= first,
            Ticket.created_at < stop,
        )

    @router.get("/reports")
    def get_reports(
        start: date,
        end: date,
        page: int = Query(default=1, ge=1),
        tickets=Depends(filtered_tickets),
    ):
        daily = dict.fromkeys(date_keys(start, end), 0)

        # Chart counts cover every matching ticket, including other pages.
        for (created_at,) in tickets.with_entities(
            Ticket.created_at
        ).yield_per(500):
            daily[india_day(created_at)] += 1

        rows = (
            tickets.order_by(Ticket.created_at.desc(), Ticket.id.desc())
            .offset((page - 1) * PAGE_SIZE)
            .limit(PAGE_SIZE)
            .all()
        )

        return {
            "total": sum(daily.values()),
            "daily": daily,
            "page": page,
            "page_size": PAGE_SIZE,
            "items": [
                {
                    "id": ticket.id,
                    "ticket_number": ticket.ticket_number,
                    "subject": ticket.subject,
                    "category": ticket.category,
                    "priority": ticket.priority,
                    "status": ticket.status,
                    "created_at": as_utc(ticket.created_at),
                }
                for ticket in rows
            ],
        }

    @router.get("/analytics")
    def get_analytics(
        start: date,
        end: date,
        tickets=Depends(filtered_tickets),
    ):
        daily = dict.fromkeys(date_keys(start, end), 0)
        statuses = Counter()
        categories = Counter()

        rows = tickets.with_entities(
            Ticket.created_at,
            Ticket.status,
            Ticket.category,
        ).yield_per(500)

        for created_at, status, category in rows:
            daily[india_day(created_at)] += 1
            statuses[status or "Unknown"] += 1
            categories[category or "Uncategorized"] += 1

        return {
            "total": sum(daily.values()),
            "daily": daily,
            "statuses": dict(statuses.most_common()),
            "categories": dict(categories.most_common()),
        }

    @router.get("/sla-measurement")
    def get_sla_measurement(
        start: date,
        end: date,
        page: int = Query(default=1, ge=1),
        tickets=Depends(filtered_tickets),
    ):
        measured_at = datetime.now(UTC)
        counts = dict.fromkeys(SLA_OUTCOMES, 0)

        daily_outcomes = {
            day: dict.fromkeys(SLA_OUTCOMES, 0)
            for day in date_keys(start, end)
        }

        items = []
        offset = (page - 1) * PAGE_SIZE

        rows = (
            tickets.with_entities(
                Ticket.id,
                Ticket.ticket_number,
                Ticket.status,
                Ticket.created_at,
                Ticket.sla_deadline,
                Ticket.resolved_at,
            )
            .order_by(Ticket.created_at.desc(), Ticket.id.desc())
            .yield_per(500)
        )

        for index, row in enumerate(rows):
            outcome = resolution_sla(
                row.status,
                row.created_at,
                row.sla_deadline,
                row.resolved_at,
                measured_at,
            )

            counts[outcome] += 1
            daily_outcomes[india_day(row.created_at)][outcome] += 1

            if offset <= index < offset + PAGE_SIZE:
                items.append(
                    {
                        "id": row.id,
                        "ticket_number": row.ticket_number,
                        "status": row.status,
                        "deadline": as_utc(row.sla_deadline),
                        "resolved_at": (
                            as_utc(row.resolved_at)
                            if row.status in COMPLETED_STATUSES
                            else None
                        ),
                        "outcome": outcome,
                    }
                )

        measured_completed = counts["Met"] + counts["Resolved late"]

        compliance = (
            round(counts["Met"] * 100 / measured_completed, 1)
            if measured_completed
            else None
        )

        return {
            "total": sum(counts.values()),
            "page": page,
            "page_size": PAGE_SIZE,
            "measured_at": measured_at,
            "compliance": compliance,
            "counts": counts,
            "daily_outcomes": daily_outcomes,
            "items": items,
        }

    return router