import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";

import api, { errorMessage } from "../api";
import "../ticket-calendar.css";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const EMPLOYEE_PAGE_SIZE = 20;

const indiaDate = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const indiaTime = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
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

function indiaDateKey(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  const parts = Object.fromEntries(
    indiaDate.formatToParts(date).map((part) => [part.type, part.value])
  );

  return `${parts.year}-${parts.month}-${parts.day}`;
}

function todayInIndia() {
  return indiaDateKey(new Date());
}

function calendarDate(key) {
  return new Date(`${key}T00:00:00Z`);
}

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

function monthBounds(month) {
  const first = calendarDate(`${month}-01`);
  const last = new Date(first);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);

  return {
    first,
    start: isoDate(first),
    end: isoDate(last),
    days: last.getUTCDate(),
    leadingBlanks: (first.getUTCDay() + 6) % 7,
  };
}

function displayTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : indiaTime.format(date);
}

/*
 * Keeps each result associated with its URL and parameters. Changing the
 * month, date, or page cannot display a previous request's data as current.
 */
function useCalendarRequest(url, params, revision) {
  const [result, setResult] = useState(null);
  const paramsKey = JSON.stringify(params);
  const key = JSON.stringify([url, paramsKey, revision]);

  useEffect(() => {
    if (!url) return;

    const controller = new AbortController();

    async function load() {
      try {
        const { data } = await api.get(url, {
          params: JSON.parse(paramsKey),
          signal: controller.signal,
        });

        if (!controller.signal.aborted) setResult({ key, data });
      } catch (err) {
        if (!controller.signal.aborted) {
          setResult({ key, error: errorMessage(err) });
        }
      }
    }

    load();
    return () => controller.abort();
  }, [url, paramsKey, key]);

  return result?.key === key ? result : null;
}

export default function TicketCalendar({ employee = false }) {
  const [selectedDate, setSelectedDate] = useState(todayInIndia);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);

  const month = selectedDate.slice(0, 7);
  const { first, start, end, days, leadingBlanks } = monthBounds(month);
  const today = todayInIndia();

  // The backend scopes this endpoint to the authenticated employee.
  const personal = useCalendarRequest(
    employee ? "/employee/workspace" : null,
    {},
    revision
  );

  // HR, IT and admin use their existing reporting endpoints.
  const staffMonth = useCalendarRequest(
    employee ? null : "/analytics",
    { start, end },
    revision
  );

  const staffDay = useCalendarRequest(
    employee ? null : "/reports",
    { start: selectedDate, end: selectedDate, page },
    revision
  );

  const employeeDays = useMemo(() => {
    const byDate = new Map();

    for (const ticket of personal?.data?.tickets || []) {
      const key = indiaDateKey(ticket.created_at);
      if (!key) continue;

      if (!byDate.has(key)) byDate.set(key, []);
      byDate.get(key).push(ticket);
    }

    return byDate;
  }, [personal?.data]);

  const monthReady = employee ? Boolean(personal?.data) : Boolean(staffMonth?.data);
  const dayReady = employee ? Boolean(personal?.data) : Boolean(staffDay?.data);

  const monthError = employee ? personal?.error : staffMonth?.error;
  const dayError = employee ? personal?.error : staffDay?.error;

  const employeeMonthTotal = useMemo(() => {
    let count = 0;

    for (const [key, tickets] of employeeDays) {
      if (key.startsWith(`${month}-`)) count += tickets.length;
    }

    return count;
  }, [employeeDays, month]);

  const monthTotal = employee ? employeeMonthTotal : staffMonth?.data?.total;
  const employeeRows = employeeDays.get(selectedDate) || [];

  const total = employee ? employeeRows.length : staffDay?.data?.total || 0;
  const pageSize = employee
    ? EMPLOYEE_PAGE_SIZE
    : staffDay?.data?.page_size || EMPLOYEE_PAGE_SIZE;

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const visiblePage = Math.min(page, totalPages);

  const rows = employee
    ? employeeRows.slice((visiblePage - 1) * pageSize, visiblePage * pageSize)
    : staffDay?.data?.items || [];

  useEffect(() => {
    if (dayReady && page > totalPages) setPage(totalPages);
  }, [dayReady, page, totalPages]);

  function selectDate(key) {
    setSelectedDate(key);
    setPage(1);
  }

  function changeMonth(offset) {
    const next = calendarDate(`${month}-01`);
    next.setUTCMonth(next.getUTCMonth() + offset);

    const nextMonth = isoDate(next).slice(0, 7);
    const currentDay = todayInIndia();

    selectDate(
      currentDay.startsWith(nextMonth) ? currentDay : `${nextMonth}-01`
    );
  }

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
          onClick={() => setRevision((value) => value + 1)}
        >
          <RefreshCw size={16} aria-hidden="true" />
          Refresh
        </button>
      </div>

      <section className="glass panel" aria-labelledby="calendar-month">
        <div className="calendar-toolbar">
          <div>
            <h2 id="calendar-month">{monthLabel.format(first)}</h2>

            {monthReady && (
              <small>
                {monthTotal} {monthTotal === 1 ? "ticket" : "tickets"} this month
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

        {monthError && <p className="error" role="alert">{monthError}</p>}
        {!monthReady && !monthError && <p role="status">Loading ticket counts…</p>}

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

            const count = employee
              ? employeeDays.get(key)?.length || 0
              : staffMonth?.data?.daily?.[key] || 0;

            const label = [
              dayLabel.format(calendarDate(key)),
              key === today ? "Today" : "",
              monthReady ? `${count} ${count === 1 ? "ticket" : "tickets"}` : "",
            ].filter(Boolean).join(", ");

            return (
              <button
                key={key}
                type="button"
                className="calendar-day"
                aria-label={label}
                aria-pressed={key === selectedDate}
                aria-current={key === today ? "date" : undefined}
                onClick={() => selectDate(key)}
              >
                <strong>{day}</strong>

                {monthReady && (
                  <span
                    className={
                      count > 0 ? "calendar-count has-tickets" : "calendar-count"
                    }
                  >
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

          {dayReady && (
            <small>{total} {total === 1 ? "ticket" : "tickets"}</small>
          )}
        </div>

        {dayError ? (
          <p className="error" role="alert">{dayError}</p>
        ) : !dayReady ? (
          <p role="status">Loading tickets…</p>
        ) : total === 0 ? (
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
                  {rows.map((ticket) => (
                    <tr key={ticket.id}>
                      <td>
                        <Link
                          to={
                            employee
                              ? `/employee/tickets?id=${ticket.id}`
                              : `/tickets/${ticket.id}`
                          }
                        >
                          {ticket.ticket_number}
                        </Link>
                      </td>

                      <td>{ticket.subject || "—"}</td>
                      <td>{ticket.category || "—"}</td>

                      <td>
                        <span className={`priority ${ticket.priority?.toLowerCase() || ""}`}>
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
                  disabled={visiblePage <= 1}
                  onClick={() => setPage(visiblePage - 1)}
                >
                  Previous
                </button>

                <span>Page {visiblePage} of {totalPages}</span>

                <button
                  type="button"
                  disabled={visiblePage >= totalPages}
                  onClick={() => setPage(visiblePage + 1)}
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