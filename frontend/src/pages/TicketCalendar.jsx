import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";

import api from "../api";
import "../ticket-calendar.css";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const indiaDate = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const monthLabel = new Intl.DateTimeFormat("en-IN", {
  timeZone: "UTC",
  month: "long",
  year: "numeric",
});

const dayLabel = new Intl.DateTimeFormat("en-IN", {
  timeZone: "UTC",
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

const indiaTime = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

function todayInIndia() {
  const [day, month, year] = indiaDate.format(new Date()).split("/");
  return `${year}-${month}-${day}`;
}

function calendarDate(key) {
  // These keys are already IST calendar dates. UTC keeps their labels
  // stable even when the browser is running in another time zone.
  return new Date(`${key}T00:00:00Z`);
}

function dateKey(date) {
  return date.toISOString().slice(0, 10);
}

function monthBounds(month) {
  const first = calendarDate(`${month}-01`);
  const last = new Date(first);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);

  return {
    first,
    start: dateKey(first),
    end: dateKey(last),
    days: last.getUTCDate(),
    leadingBlanks: (first.getUTCDay() + 6) % 7,
  };
}

function displayTime(value) {
  if (!value) return "—";

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : indiaTime.format(date);
}

function requestError(error, fallback) {
  const detail = error.response?.data?.detail;
  return typeof detail === "string" ? detail : fallback;
}

export default function TicketCalendar() {
  const [selectedDate, setSelectedDate] = useState(todayInIndia);
  const [page, setPage] = useState(1);
  const [refreshCount, setRefreshCount] = useState(0);

  const [monthResult, setMonthResult] = useState(null);
  const [dayResult, setDayResult] = useState(null);

  const month = selectedDate.slice(0, 7);
  const { first, start, end, days, leadingBlanks } = monthBounds(month);

  const monthKey = `${month}|${refreshCount}`;
  const dayKey = `${selectedDate}|${page}|${refreshCount}`;

  // Fetch all date counts for the displayed month.
  useEffect(() => {
    const controller = new AbortController();

    async function loadMonth() {
      try {
        const { data } = await api.get("/analytics", {
          params: { start, end },
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        if (!data.daily || typeof data.daily !== "object") {
          throw new Error("Missing daily ticket counts");
        }

        setMonthResult({
          key: monthKey,
          counts: data.daily,
          total: data.total,
        });
      } catch (error) {
        if (!controller.signal.aborted) {
          setMonthResult({
            key: monthKey,
            error: requestError(error, "Unable to load calendar ticket counts."),
          });
        }
      }
    }

    loadMonth();
    return () => controller.abort();
  }, [start, end, monthKey]);

  // Fetch the selected date separately so the list supports pagination.
  useEffect(() => {
    const controller = new AbortController();

    async function loadDay() {
      try {
        const { data } = await api.get("/reports", {
          params: {
            start: selectedDate,
            end: selectedDate,
            page,
          },
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        const lastPage = Math.max(1, Math.ceil(data.total / data.page_size));

        if (page > lastPage) {
          setPage(lastPage);
          return;
        }

        setDayResult({ key: dayKey, data });
      } catch (error) {
        if (!controller.signal.aborted) {
          setDayResult({
            key: dayKey,
            error: requestError(error, "Unable to load tickets for this date."),
          });
        }
      }
    }

    loadDay();
    return () => controller.abort();
  }, [selectedDate, page, dayKey]);

  function selectDate(value) {
    setPage(1);
    setSelectedDate(value);
  }

  function changeMonth(offset) {
    const next = calendarDate(`${month}-01`);
    next.setUTCMonth(next.getUTCMonth() + offset);

    const nextMonth = dateKey(next).slice(0, 7);
    const today = todayInIndia();

    selectDate(today.startsWith(nextMonth) ? today : `${nextMonth}-01`);
  }

  const currentMonth = monthResult?.key === monthKey ? monthResult : null;
  const currentDay = dayResult?.key === dayKey ? dayResult : null;
  const tickets = currentDay?.data;
  const today = todayInIndia();

  const totalPages = tickets
    ? Math.max(1, Math.ceil(tickets.total / tickets.page_size))
    : 1;

  return (
    <section className="ticket-calendar">
      <div className="page-heading">
        <div>
          <h1>Ticket Calendar</h1>
          <p>Tickets by creation date · India Standard Time</p>
        </div>

        <button
          type="button"
          className="secondary-button"
          onClick={() => setRefreshCount((value) => value + 1)}
        >
          <RefreshCw size={16} aria-hidden="true" />
          Refresh
        </button>
      </div>

      <section className="glass panel" aria-labelledby="calendar-month">
        <div className="calendar-toolbar">
          <div>
            <h2 id="calendar-month">{monthLabel.format(first)}</h2>

            {currentMonth?.counts && (
              <small>
                {currentMonth.total}{" "}
                {currentMonth.total === 1 ? "ticket" : "tickets"} this month
              </small>
            )}
          </div>

          <div className="button-group">
            <button
              type="button"
              className="secondary-button"
              aria-label="Previous month"
              onClick={() => changeMonth(-1)}
            >
              <ChevronLeft size={17} aria-hidden="true" />
            </button>

            <button
              type="button"
              className="secondary-button"
              onClick={() => selectDate(todayInIndia())}
            >
              Today
            </button>

            <button
              type="button"
              className="secondary-button"
              aria-label="Next month"
              onClick={() => changeMonth(1)}
            >
              <ChevronRight size={17} aria-hidden="true" />
            </button>
          </div>
        </div>

        {currentMonth?.error && (
          <p className="error" role="alert">{currentMonth.error}</p>
        )}

        {!currentMonth && <p role="status">Loading ticket counts…</p>}

        <div className="calendar-grid">
          {WEEKDAYS.map((weekday) => (
            <div className="calendar-weekday" key={weekday}>
              {weekday}
            </div>
          ))}

          {Array.from({ length: leadingBlanks }, (_, index) => (
            <div key={`blank-${index}`} aria-hidden="true" />
          ))}

          {Array.from({ length: days }, (_, index) => {
            const day = index + 1;
            const key = `${month}-${String(day).padStart(2, "0")}`;
            const selected = key === selectedDate;
            const count = currentMonth?.counts
              ? currentMonth.counts[key] ?? 0
              : null;

            return (
              <button
                key={key}
                type="button"
                className="calendar-day"
                aria-pressed={selected}
                aria-current={key === today ? "date" : undefined}
                aria-label={[
                  dayLabel.format(calendarDate(key)),
                  key === today ? "Today" : "",
                  count == null
                    ? ""
                    : `${count} ${count === 1 ? "ticket" : "tickets"}`,
                ].filter(Boolean).join(", ")}
                onClick={() => selectDate(key)}
              >
                <strong>{day}</strong>

                {count != null && (
                  <span className={count > 0 ? "calendar-count has-tickets" : "calendar-count"}>
                    {count}
                    <span className="calendar-count-word">
                      {" "}{count === 1 ? "ticket" : "tickets"}
                    </span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      <section className="glass panel" aria-labelledby="selected-day-heading">
        <div className="section-heading">
          <h3 id="selected-day-heading">
            {dayLabel.format(calendarDate(selectedDate))}
          </h3>

          {tickets && (
            <small>
              {tickets.total} {tickets.total === 1 ? "ticket" : "tickets"}
            </small>
          )}
        </div>

        {!currentDay ? (
          <p role="status">Loading tickets…</p>
        ) : currentDay.error ? (
          <p className="error" role="alert">{currentDay.error}</p>
        ) : tickets.items.length === 0 ? (
          <p>No tickets were created on this date.</p>
        ) : (
          <>
            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Ticket ID</th>
                    <th scope="col">Subject</th>
                    <th scope="col">Category</th>
                    <th scope="col">Priority</th>
                    <th scope="col">Current status</th>
                    <th scope="col">Created (IST)</th>
                  </tr>
                </thead>

                <tbody>
                  {tickets.items.map((ticket) => (
                    <tr key={ticket.id}>
                      <td>
                        <Link to={`/tickets/${ticket.id}`}>
                          {ticket.ticket_number}
                        </Link>
                      </td>
                      <td>{ticket.subject || "—"}</td>
                      <td>{ticket.category || "—"}</td>
                      <td>
                        <span className={`priority ${ticket.priority?.toLowerCase() ?? ""}`}>
                          {ticket.priority || "—"}
                        </span>
                      </td>
                      <td><span className="status">{ticket.status}</span></td>
                      <td>{displayTime(ticket.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="pagination">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((value) => value - 1)}
                >
                  Previous
                </button>

                <span>Page {page} of {totalPages}</span>

                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((value) => value + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </section>
  );
}