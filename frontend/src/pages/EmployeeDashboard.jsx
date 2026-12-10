
import React, { useEffect, useState } from "react";
import {
  Link,
  Navigate,
  NavLink,
  useParams,
  useSearchParams,
} from "react-router-dom";

import {
  Bell,
  CalendarDays,
  CheckCircle,
  Clock,
  Folder,
  KeyRound,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  PauseCircle,
  Ticket,
  User,
} from "lucide-react";

import api, { errorMessage } from "../api";
import logo from "../assets/Rithwik_logo.jpg.webp";

const MENU = [
  { label: "Dashboard", path: "/dashboard", icon: LayoutDashboard },
  { label: "Create Ticket", path: "/tickets/create", icon: Ticket },
  { label: "All Tickets", path: "/employee/tickets", icon: Folder },
  { label: "In Progress", path: "/employee/progress", icon: Clock },
  { label: "On Hold", path: "/employee/hold", icon: PauseCircle },
  { label: "Resolved", path: "/employee/resolved", icon: CheckCircle },
  { label: "Ticket Calendar", path: "/employee/calendar", icon: CalendarDays },
  { label: "Notifications", path: "/employee/notifications", icon: Bell },
  { label: "Feedback", path: "/employee/feedback", icon: MessageSquare },
  { label: "Profile Management", path: "/employee/profile", icon: User },
  { label: "Change Password", path: "/employee/password", icon: KeyRound },
];

const STATUS_FILTERS = {
  progress: "In Progress",
  hold: "On Hold",
  resolved: "Resolved",
};

const TITLES = {
  dashboard: "Employee Dashboard",
  tickets: "All Tickets",
  progress: "In Progress",
  hold: "On Hold",
  resolved: "Resolved Tickets",
  calendar: "Ticket Calendar",
  notifications: "Notifications",
  feedback: "Ticket Feedback",
  profile: "Profile Management",
  password: "Change Password",
};

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const dateKeyFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function dateKey(value) {
  const parts = Object.fromEntries(
    dateKeyFormatter
      .formatToParts(new Date(value))
      .map((part) => [part.type, part.value])
  );

  return `${parts.year}-${parts.month}-${parts.day}`;
}

function getError(error) {
  const detail = error.response?.data?.detail;

  if (Array.isArray(detail)) {
    return detail
      .map((item) => {
        const field = item.loc?.filter((part) => part !== "body").join(".");
        return field ? `${field}: ${item.msg}` : item.msg;
      })
      .join(" ");
  }

  return errorMessage(error);
}

export function EmployeeSidebar({
  user,
  logout,
  notificationCount = 0,
}) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="sidebar-logo-frame">
          <img
            src={logo}
            alt="Rithwik Projects"
            className="sidebar-brand-logo"
          />
        </div>
      </div>

      <div className="department-label">Employee</div>

      <nav aria-label="Employee navigation">
        {MENU.map(({ label, path, icon: Icon }) => (
          <NavLink
            key={path}
            to={path}
            end
            className={({ isActive }) =>
              isActive ? "menu-link active" : "menu-link"
            }
          >
            <Icon size={18} aria-hidden="true" />
            <span>{label}</span>

            {label === "Notifications" && notificationCount > 0 && (
              <span
                className="notification-count-badge"
                aria-label={`${notificationCount} unread notifications`}
              >
                {notificationCount > 99 ? "99+" : notificationCount}
              </span>
            )}
          </NavLink>
        ))}
      </nav>

      <button type="button" className="logout-button" onClick={logout}>
        <LogOut size={18} aria-hidden="true" />
        <span>Logout</span>
      </button>
    </aside>
  );
}

function TicketTable({ tickets }) {
  if (tickets.length === 0) return <p>No tickets to show.</p>;

  return (
    <div className="table-wrapper">
      <table>
        <thead>
          <tr>
            <th>Ticket ID</th>
            <th>Subject</th>
            <th>Category</th>
            <th>Priority</th>
            <th>Status</th>
            <th>Created (IST)</th>
          </tr>
        </thead>

        <tbody>
          {tickets.map((ticket) => (
            <tr key={ticket.id}>
              <td>{ticket.ticket_number}</td>
              <td>
                <details>
                  <summary>{ticket.subject}</summary>
                  <p style={{ whiteSpace: "pre-wrap" }}>
                    {ticket.description}
                  </p>
                </details>
              </td>
              <td>{ticket.category}</td>
              <td>{ticket.priority}</td>
              <td>{ticket.status}</td>
              <td>{dateFormatter.format(new Date(ticket.created_at))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DashboardOverview({ data }) {
  const { counts, tickets } = data;

  const statusCards = [
    {
      label: "Total Tickets",
      value: counts.total,
      tone: "total",
      path: "/employee/tickets",
    },
    {
      label: "In Progress",
      value: counts.in_progress,
      tone: "progress",
      path: "/employee/progress",
    },
    {
      label: "On Hold",
      value: counts.on_hold,
      tone: "hold",
      path: "/employee/hold",
    },
    {
      label: "Resolved",
      value: counts.resolved,
      tone: "resolved",
      path: "/employee/resolved",
    },
  ];

  const priorityCards = ["Critical", "High", "Medium", "Low"].map(
    (priority) => ({
      label: priority,
      value: counts.priority[priority],
      tone: priority.toLowerCase(),
      path: `/employee/tickets?priority=${priority}`,
    })
  );

  const groups = [
    { title: "Ticket overview", cards: statusCards },
    { title: "Tickets by priority", cards: priorityCards },
  ];

  const formatCount = new Intl.NumberFormat("en-IN");

  return (
    <div className="employee-overview">
      {groups.map(({ title, cards }) => (
        <section key={title} className="employee-count-section">
          <h2 className="employee-count-heading">{title}</h2>

          <div className="employee-count-grid">
            {cards.map((card) => {
              const count = formatCount.format(card.value ?? 0);

              return (
                <Link
                  key={card.path}
                  to={card.path}
                  className={`employee-count-card employee-count-card--${card.tone}`}
                  aria-label={`${title}, ${card.label}: ${count}. View tickets`}
                >
                  <span className="employee-count-label">{card.label}</span>
                  <strong className="employee-count-value">{count}</strong>
                  <span className="employee-count-arrow" aria-hidden="true">
                    ↗
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      ))}

      <section className="glass panel employee-recent-tickets">
        <div className="employee-recent-heading">
          <h2 className="employee-count-heading">Recent tickets</h2>
          <Link to="/employee/tickets">View all tickets</Link>
        </div>

        <TicketTable tickets={tickets.slice(0, 5)} />
      </section>
    </div>
  );
}

function TicketCalendar({ tickets }) {
  const today = dateKey(new Date());
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selectedDate, setSelectedDate] = useState(today);

  const [year, monthNumber] = month.split("-").map(Number);
  const firstWeekday = new Date(year, monthNumber - 1, 1).getDay();
  const daysInMonth = new Date(year, monthNumber, 0).getDate();

  const ticketsByDate = new Map();

  for (const ticket of tickets) {
    const key = dateKey(ticket.created_at);
    if (!ticketsByDate.has(key)) ticketsByDate.set(key, []);
    ticketsByDate.get(key).push(ticket);
  }

  function changeMonth(event) {
    const value = event.target.value;
    if (!value) return;

    setMonth(value);
    setSelectedDate(
      value === today.slice(0, 7) ? today : `${value}-01`
    );
  }

  return (
    <section className="glass panel">
      <label>
        Select month
        <input type="month" value={month} onChange={changeMonth} />
      </label>

      <div className="employee-calendar-grid">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
          <strong key={day} style={{ textAlign: "center" }}>
            {day}
          </strong>
        ))}

        {Array.from({ length: firstWeekday }, (_, index) => (
          <span key={`blank-${index}`} />
        ))}

        {Array.from({ length: daysInMonth }, (_, index) => {
          const day = index + 1;
          const key = `${month}-${String(day).padStart(2, "0")}`;
          const count = ticketsByDate.get(key)?.length || 0;
          const selected = key === selectedDate;

          return (
            <button
              key={key}
              type="button"
              aria-pressed={selected}
              aria-label={`${key}, ${count} tickets`}
              onClick={() => setSelectedDate(key)}
              className={selected ? "employee-calendar-day selected" : "employee-calendar-day"}
            >
              {day}
              {count > 0 && (
                <small>
                  {count} {count === 1 ? "ticket" : "tickets"}
                </small>
              )}
            </button>
          );
        })}
      </div>

      <h3>Tickets created on {selectedDate}</h3>
      <TicketTable tickets={ticketsByDate.get(selectedDate) || []} />
    </section>
  );
}


function Notifications({ items = [], reload }) {
  const [clearing, setClearing] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function clearAll() {
    if (clearing || items.length === 0) return;

    const confirmed = window.confirm(
      "Are you sure you want to clear all notifications? This will not delete your ticket history."
    );

    if (!confirmed) return;

    setClearing(true);
    setNotice("");
    setError("");

    try {
      const { data } = await api.delete("/employee/notifications");

      setNotice(data.message || "All notifications cleared successfully.");
      reload();
    } catch (err) {
      setError(getError(err));
    } finally {
      setClearing(false);
    }
  }

  return (
    <section className="glass panel employee-notifications-panel">
      <div className="employee-notifications-heading">
        <div>
          <h2>Ticket Notifications</h2>
          <p>Updates about your submitted tickets.</p>
        </div>

        <button
          type="button"
          className="clear-notifications-button"
          onClick={clearAll}
          disabled={clearing || items.length === 0}
        >
          {clearing ? "Clearing..." : "Clear All"}
        </button>
      </div>

      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {items.length === 0 ? (
        <div className="empty-notifications">
          <Bell size={32} />
          <h3>No notifications</h3>
          <p>You are all caught up. New ticket updates will appear here.</p>
        </div>
      ) : (
        <div className="employee-notifications-list">
          {items.map((item) => (
            <article
              key={item.id}
              className="employee-notification-item"
            >
              <div className="employee-notification-icon">
                <Bell size={18} />
              </div>

              <div className="employee-notification-content">
                <Link to={`/employee/tickets?id=${item.ticket_id}`}>
                  <strong>{item.ticket_number}</strong>
                  {" · "}
                  {item.subject}
                </Link>

                <p>
                  {item.old_status
                    ? `${item.old_status} → ${item.new_status}`
                    : `Ticket created · ${item.new_status}`}
                </p>

                <small>
                  {new Date(item.created_at).toLocaleString("en-IN", {
                    timeZone: "Asia/Kolkata",
                  })} IST
                </small>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function FeedbackForm({ tickets, reload }) {
  const resolved = tickets.filter(
    (ticket) => ticket.status === "Resolved"
  );

  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    if (saving) return;

    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));

    setSaving(true);
    setNotice("");
    setError("");

    try {
      const { data } = await api.post(
        `/employee/tickets/${fields.ticket_id}/feedback`,
        {
          rating: Number(fields.rating),
          issue_resolved: fields.issue_resolved === "yes",
          comments: fields.comments.trim(),
        }
      );

      form.reset();
      setNotice(`Feedback submitted. Your ticket is now ${data.status}.`);
      reload();
    } catch (err) {
      setError(getError(err));
      if (err.response?.status === 409) reload();
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="glass panel">
      {notice && <p className="notice" role="status">{notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}

      {resolved.length === 0 ? (
        <p>No resolved tickets are awaiting your feedback.</p>
      ) : (
        <form onSubmit={submit}>
          <div className="form-grid">
            <label>
              Resolved ticket
              <select name="ticket_id" defaultValue="" required>
                <option value="">Select ticket</option>
                {resolved.map((ticket) => (
                  <option key={ticket.id} value={ticket.id}>
                    {ticket.ticket_number} · {ticket.subject}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Rating
              <select name="rating" defaultValue="" required>
                <option value="">Select rating</option>
                {[1, 2, 3, 4, 5].map((value) => (
                  <option key={value} value={value}>
                    {value} / 5
                  </option>
                ))}
              </select>
            </label>

            <label>
              Was your issue resolved?
              <select name="issue_resolved" defaultValue="" required>
                <option value="">Select answer</option>
                <option value="yes">Yes — close my ticket</option>
                <option value="no">No — reopen my ticket</option>
              </select>
            </label>

            <label>
              Comments
              <textarea name="comments" maxLength={2000} rows={3} />
            </label>
          </div>

          <button className="primary-button" disabled={saving}>
            {saving ? "Submitting..." : "Submit Feedback"}
          </button>
        </form>
      )}
    </section>
  );
}

function AccountForm({
  view,
  user,
  onUserChange,
  onPasswordChanged,
}) {
  const isProfile = view === "profile";
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    if (saving) return;

    const fields = Object.fromEntries(new FormData(event.currentTarget));

    setNotice("");
    setError("");

    if (!isProfile && fields.new_password !== fields.confirm_password) {
      setError("The new password and confirmation must match.");
      return;
    }

    setSaving(true);

    try {
      if (isProfile) {
        const { data } = await api.patch("/employee/profile", {
          full_name: fields.full_name.trim(),
        });

        onUserChange(data);
        setNotice("Your profile has been updated.");
      } else {
        await api.post("/employee/change-password", {
          current_password: fields.current_password,
          new_password: fields.new_password,
        });

        onPasswordChanged();
      }
    } catch (err) {
      setError(getError(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="glass panel" onSubmit={submit}>
      {notice && <p className="notice" role="status">{notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}

      {isProfile ? (
        <>
          <dl>
            <dt>Employee ID</dt>
            <dd>{user.employee_id}</dd>
            <dt>Official email</dt>
            <dd>{user.email}</dd>
            <dt>Department</dt>
            <dd>{user.department || "—"}</dd>
            <dt>Designation</dt>
            <dd>{user.designation || "—"}</dd>
          </dl>

          <label>
            Full name
            <input
              name="full_name"
              defaultValue={user.full_name}
              maxLength={150}
              required
            />
          </label>
        </>
      ) : (
        <div className="form-grid">
          <label>
            Current password
            <input
              type="password"
              name="current_password"
              autoComplete="current-password"
              required
            />
          </label>

          <label>
            New password (at least 12 characters)
            <input
              type="password"
              name="new_password"
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              required
            />
          </label>

          <label>
            Confirm new password
            <input
              type="password"
              name="confirm_password"
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              required
            />
          </label>
        </div>
      )}

      <button className="primary-button" disabled={saving}>
        {saving
          ? "Saving..."
          : isProfile
            ? "Save Profile"
            : "Change Password"}
      </button>
    </form>
  );
}

export default function EmployeeDashboard({
  user,
  onUserChange,
  onPasswordChanged,
}) {
  const { view = "dashboard" } = useParams();
  const [params] = useSearchParams();

  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);

  const accountPage = view === "profile" || view === "password";
  const priority = params.get("priority");
  const ticketId = params.get("id");

  function reload() {
    setRevision((previous) => previous + 1);
  }

  useEffect(() => {
    if (accountPage) return;

    const controller = new AbortController();
    setError("");

    async function load() {
      try {
        const response = await api.get("/employee/workspace", {
          signal: controller.signal,
        });

        if (!controller.signal.aborted) {
          setData(response.data);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(getError(err));
        }
      }
    }

    load();

    return () => controller.abort();
  }, [accountPage, view, revision, user.id]);

  if (!Object.hasOwn(TITLES, view)) {
    return <Navigate to="/dashboard" replace />;
  }

  const tickets = data?.tickets || [];

  const filteredTickets = tickets.filter((ticket) => {
    const status = STATUS_FILTERS[view];

    if (status && ticket.status !== status) return false;
    if (priority && ticket.priority !== priority) return false;
    if (ticketId && String(ticket.id) !== ticketId) return false;

    return true;
  });

  return (
    <div className="admin-dashboard">
      <div className="page-heading">
        <h1>{TITLES[view]}</h1>

        {!accountPage && (
          <div>
            {view === "dashboard" && (
              <Link className="primary-button" to="/tickets/create">
                Create Ticket
              </Link>
            )}

            {" "}

            <button
              type="button"
              className="secondary-button"
              onClick={reload}
            >
              Refresh
            </button>
          </div>
        )}
      </div>

      {accountPage ? (
        <AccountForm
          key={view}
          view={view}
          user={user}
          onUserChange={onUserChange}
          onPasswordChanged={onPasswordChanged}
        />
      ) : (
        <>
          {error && <p className="error" role="alert">{error}</p>}

          {!data && !error && (
            <p role="status">Loading your tickets...</p>
          )}

          {data && view === "dashboard" && (
            <DashboardOverview data={data} />
          )}

          {data && (view === "tickets" || STATUS_FILTERS[view]) && (
            <section className="glass panel">
              {priority && <p>Priority: {priority}</p>}

              {(priority || ticketId) && (
                <Link to="/employee/tickets">
                  Show all my tickets
                </Link>
              )}

              <TicketTable tickets={filteredTickets} />
            </section>
          )}

          {data && view === "calendar" && (
            <TicketCalendar tickets={tickets} />
          )}

          {data && view === "notifications" && (
          <Notifications
           items={data.notifications || []}
            reload={reload}
          />
          )}

          {data && view === "feedback" && (
            <FeedbackForm tickets={tickets} reload={reload} />
          )}
        </>
      )}
    </div>
  );
}
