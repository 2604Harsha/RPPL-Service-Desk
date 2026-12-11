
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import {
  Ticket,
  Clock,
  CheckCircle,
  PauseCircle,
  RefreshCw,
  AlertCircle,
  CalendarDays,
  ArrowRight,
  Activity,
  Eye,
  BarChart3,
} from "lucide-react";

import api, { errorMessage } from "../api";

const REFRESH_INTERVAL_MS = 15000;

const cards = [
  { key: "new", label: "New Tickets", color: "blue", icon: Ticket },
  { key: "assigned", label: "Assigned", color: "purple", icon: Activity },
  { key: "in_progress", label: "In Progress", color: "cyan", icon: Clock },
  {
    key: "pending_user",
    label: "Pending User",
    color: "orange",
    icon: AlertCircle,
  },
  { key: "on_hold", label: "On Hold", color: "yellow", icon: PauseCircle },
  { key: "resolved", label: "Resolved", color: "green", icon: CheckCircle },
  { key: "closed", label: "Closed", color: "gray", icon: CheckCircle },
  { key: "reopened", label: "Reopened", color: "red", icon: RefreshCw },
];

const statusLabels = {
  new: "New",
  assigned: "Assigned",
  in_progress: "In Progress",
  pending_user: "Pending User",
  on_hold: "On Hold",
  resolved: "Resolved",
  closed: "Closed",
  reopened: "Reopened",
};

function formatDate(value) {
  if (!value) return "—";

  return new Date(value).toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
  });
}

export default function Dashboard({
  title,
  subtitle,
  departmentCode,
  user,
}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState("");

  const activeRequest = useRef(null);

  const loadDashboard = useCallback(async () => {
    activeRequest.current?.abort();

    const controller = new AbortController();
    activeRequest.current = controller;

    setRefreshing(true);

    try {
      const response = await api.get("/dashboard", {
        signal: controller.signal,
        params: { _t: Date.now() },
      });

      if (controller.signal.aborted) return;

      setData(response.data);
      setError("");

      setLastUpdated(
        new Date().toLocaleTimeString("en-IN", {
          timeZone: "Asia/Kolkata",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: true,
        })
      );
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(errorMessage(err));
      }
    } finally {
      if (activeRequest.current === controller) {
        activeRequest.current = null;
        setRefreshing(false);
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadDashboard();

    const interval = setInterval(() => {
      if (!activeRequest.current) {
        void loadDashboard();
      }
    }, REFRESH_INTERVAL_MS);

    return () => {
      clearInterval(interval);
      activeRequest.current?.abort();
      activeRequest.current = null;
    };
  }, [loadDashboard]);

  if (loading && !data) {
    return (
      <div className="agent-loading">
        Loading department dashboard...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="glass panel">
        <p className="error" role="alert">
          {error || "Unable to load dashboard."}
        </p>

        <button
          className="secondary-button"
          onClick={() => void loadDashboard()}
        >
          <RefreshCw size={16} /> Retry
        </button>
      </div>
    );
  }

  const recentTickets = data.recent_tickets || [];
  const statusChart = data.status_chart || [];

  const firstName =
    user?.full_name?.split(" ")[0] || "Manager";

  return (
    <div className="agent-dashboard department-manager-dashboard">

      {/* WELCOME SECTION */}

      <section className="agent-welcome">
        <div>
          <span className="agent-eyebrow">
            DEPARTMENT MANAGER WORKSPACE
          </span>

          <h1>Welcome, {firstName}!</h1>

          <p>
            Monitor department tickets, track team performance,
            manage progress, and monitor service-level targets.
          </p>

          <div className="agent-welcome-meta">
            <span>{user?.department || title || "Department"}</span>
            <span>•</span>
            <span>
              {user?.designation || "Department Manager"}
            </span>
          </div>

          {lastUpdated && (
            <small className="manager-last-updated">
              Last updated: {lastUpdated} IST
            </small>
          )}
        </div>

        
      </section>

      {/* TICKET OVERVIEW */}

      <div className="agent-section-heading">
        <div>
          <h2>Department Ticket Overview</h2>

          <p>
            Statistics of all tickets belonging to your department
          </p>
        </div>

        <div className="manager-heading-actions">
          <button
            type="button"
            className="manager-refresh-button"
            onClick={() => void loadDashboard()}
            disabled={refreshing}
          >
            <RefreshCw
              size={15}
              className={refreshing ? "manager-spinning" : ""}
            />
            {refreshing ? "Refreshing..." : "Refresh"}
          </button>

          <Link to="/tickets" className="agent-text-link">
            View Department Tickets
            <ArrowRight size={16} />
          </Link>
        </div>
      </div>

      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}

      {/* STATISTICS */}

      <section className="agent-stat-grid">

        <Link
          to="/tickets"
          className="agent-stat-card total-card"
        >
          <div className="agent-stat-top">
            <span>Total Department Tickets</span>
            <Ticket size={21} />
          </div>

          <strong>{data.total ?? 0}</strong>

          <small>
            All department tickets
            <ArrowRight size={12} />
          </small>
        </Link>

        {cards.map(({ key, label, color, icon: Icon }) => (
          <Link
            to={`/tickets?status=${encodeURIComponent(statusLabels[key])}`}
            className={`agent-stat-card ${color}`}
            key={key}
          >
            <div className="agent-stat-top">
              <span>{label}</span>
              <Icon size={21} />
            </div>

            <strong>{data[key] ?? 0}</strong>

            <small>
              View department tickets
              <ArrowRight size={12} />
            </small>
          </Link>
        ))}

      </section>

      {/* RECENT TICKETS AND QUICK ACCESS */}

      <section className="agent-content-grid">

        <div className="agent-panel">

          <div className="agent-panel-heading">
            <div>
              <h3>Recent Department Tickets</h3>

              <p>
                Latest tickets received by your department
              </p>
            </div>

            <Link to="/tickets">
              View All Tickets
            </Link>
          </div>

          <div className="agent-table-wrap">
            <table className="agent-table">

              <thead>
                <tr>
                  <th>Ticket ID</th>
                  <th>Subject</th>
                  <th>Requester</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th>Action</th>
                </tr>
              </thead>

              <tbody>
                {recentTickets.map((ticket) => (
                  <tr key={ticket.id}>

                    <td className="agent-ticket-number">
                      {ticket.ticket_number}
                    </td>

                    <td>{ticket.subject}</td>

                    <td>
                      {ticket.requester_name || "—"}
                    </td>

                    <td>
                      <span
                        className={`agent-priority ${String(
                          ticket.priority || ""
                        ).toLowerCase()}`}
                      >
                        {ticket.priority || "—"}
                      </span>
                    </td>

                    <td>
                      <span className="agent-status">
                        {ticket.status}
                      </span>
                    </td>

                    <td>
                      {formatDate(ticket.created_at)}
                    </td>

                    <td>
                      <Link
                        to={`/tickets/${ticket.id}`}
                        className="agent-view-link"
                      >
                        <Eye size={15} />
                        View
                      </Link>
                    </td>

                  </tr>
                ))}

                {recentTickets.length === 0 && (
                  <tr>
                    <td colSpan="7" className="agent-empty">
                      No department tickets received yet.
                    </td>
                  </tr>
                )}

              </tbody>
            </table>
          </div>

        </div>

        {/* QUICK ACCESS */}

        <div className="agent-panel agent-quick-panel">

          <h3>Quick Access</h3>

          <p>Frequently used department manager tools</p>

          <Link to="/tickets">
            <span className="quick-icon blue">
              <Ticket />
            </span>

            <span>
              <strong>All Department Tickets</strong>
              <small>View and monitor department tickets</small>
            </span>

            <ArrowRight size={17} />
          </Link>

          <Link to="/ticket-calendar">
            <span className="quick-icon purple">
              <CalendarDays />
            </span>

            <span>
              <strong>Ticket Calendar</strong>
              <small>View ticket schedules</small>
            </span>

            <ArrowRight size={17} />
          </Link>

          <Link to="/reports">
            <span className="quick-icon green">
              <BarChart3 />
            </span>

            <span>
              <strong>Department Reports</strong>
              <small>Monitor department performance</small>
            </span>

            <ArrowRight size={17} />
          </Link>

          <Link to="/sla-measurement">
            <span className="quick-icon orange">
              <Clock />
            </span>

            <span>
              <strong>SLA Measurement</strong>
              <small>Monitor department SLA targets</small>
            </span>

            <ArrowRight size={17} />
          </Link>

        </div>

      </section>

      {/* STATUS SUMMARY AND SLA */}

      <section className="agent-bottom-grid">

        <div className="agent-panel">

          <h3>Department Ticket Status Summary</h3>

          <p>
            Distribution of tickets across your department
          </p>

          {statusChart.map((item) => {

            const percentage = data.total
              ? Math.round((item.value / data.total) * 100)
              : 0;

            return (
              <div
                className="agent-progress-item"
                key={item.name}
              >

                <div>
                  <span>{item.name}</span>
                  <strong>{item.value}</strong>
                </div>

                <div className="agent-progress-track">
                  <div
                    style={{
                      width: `${percentage}%`,
                    }}
                  />
                </div>

              </div>
            );
          })}

          {statusChart.length === 0 && (
            <p>No ticket status information available.</p>
          )}

        </div>

        {/* SLA MONITORING */}

        <div className="agent-panel agent-sla-panel">

          <div className="agent-sla-icon">
            <Clock size={26} />
          </div>

          <h3>Department SLA Monitoring</h3>

          <p>
            Tickets currently beyond their SLA deadline
          </p>

          <strong>
            {data.sla_breached ?? 0}
          </strong>

          <span>Breached tickets</span>

          <Link to="/sla-measurement">
            View SLA Details
            <ArrowRight size={15} />
          </Link>

        </div>

      </section>

    </div>
  );
}
