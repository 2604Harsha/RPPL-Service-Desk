
import React, { useEffect, useState } from "react";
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
} from "lucide-react";

import api, { errorMessage } from "../api";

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

  return new Date(value).toLocaleDateString("en-IN");
}

export default function AgentDashboard({ user }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadDashboard() {
      try {
        const response = await api.get("/dashboard");

        if (active) {
          setData(response.data);
          setError("");
        }
      } catch (err) {
        if (active) {
          setError(errorMessage(err));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadDashboard();

    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="agent-loading">
        Loading agent dashboard...
      </div>
    );
  }

  if (error) {
    return <div className="error">{error}</div>;
  }

  if (!data) return null;

  return (
    <div className="agent-dashboard">

      {/* Welcome Section */}
      <section className="agent-welcome">
        <div>
          <span className="agent-eyebrow">
            AGENT WORKSPACE
          </span>

          <h1>
            Welcome, {user?.full_name?.split(" ")[0] || "Agent"}!
          </h1>

          <p>
            View your assigned tickets, monitor progress,
            and update ticket status.
          </p>

          <div className="agent-welcome-meta">
            <span>{user?.department || "Department"}</span>
            <span>•</span>
            <span>
              {user?.designation || "Service Desk Agent"}
            </span>
          </div>
        </div>

        <div className="agent-welcome-icon">
          <Ticket size={46} />
        </div>
      </section>

      {/* Ticket Overview */}
      <div className="agent-section-heading">
        <div>
          <h2>My Ticket Overview</h2>
          <p>
            Statistics of tickets assigned to your account
          </p>
        </div>

        <Link
          to="/tickets?scope=assigned"
          className="agent-text-link"
        >
          View My Tickets <ArrowRight size={16} />
        </Link>
      </div>

      {/* Statistics */}
      <section className="agent-stat-grid">

        <div className="agent-stat-card total-card">
          <div className="agent-stat-top">
            <span>Total My Tickets</span>
            <Ticket size={21} />
          </div>

          <strong>{data.total ?? 0}</strong>

          <small>Tickets assigned to me</small>
        </div>

        {cards.map(({ key, label, color, icon: Icon }) => (
          <Link
            to={`/tickets?scope=assigned&status=${encodeURIComponent(
              statusLabels[key]
            )}`}
            className={`agent-stat-card ${color}`}
            key={key}
          >
            <div className="agent-stat-top">
              <span>{label}</span>
              <Icon size={21} />
            </div>

            <strong>{data[key] ?? 0}</strong>

            <small>
              View assigned tickets
              <ArrowRight size={12} />
            </small>
          </Link>
        ))}

      </section>

      {/* Recent Assigned Tickets */}
      <section className="agent-content-grid">

        <div className="agent-panel">

          <div className="agent-panel-heading">
            <div>
              <h3>My Recent Tickets</h3>
              <p>
                Latest tickets assigned to you
              </p>
            </div>

            <Link to="/tickets?scope=assigned">
              View My Tickets
            </Link>
          </div>

          <div className="agent-table-wrap">
            <table className="agent-table">

              <thead>
                <tr>
                  <th>Ticket ID</th>
                  <th>Subject</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th>Action</th>
                </tr>
              </thead>

              <tbody>

                {(data.recent_tickets || []).map((ticket) => (
                  <tr key={ticket.id}>

                    <td className="agent-ticket-number">
                      {ticket.ticket_number}
                    </td>

                    <td>{ticket.subject}</td>

                    <td>
                      <span
                        className={`agent-priority ${String(
                          ticket.priority || ""
                        ).toLowerCase()}`}
                      >
                        {ticket.priority}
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

                {(!data.recent_tickets ||
                  data.recent_tickets.length === 0) && (
                  <tr>
                    <td colSpan="6" className="agent-empty">
                      No tickets assigned to you yet.
                    </td>
                  </tr>
                )}

              </tbody>
            </table>
          </div>

        </div>

        {/* Quick Access */}
        <div className="agent-panel agent-quick-panel">

          <h3>Quick Access</h3>

          <p>Frequently used agent tools</p>

          <Link to="/tickets?scope=assigned&status=New">
            <span className="quick-icon blue">
              <Ticket />
            </span>

            <span>
              <strong>New Tickets</strong>
              <small>View new assigned tickets</small>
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
              <Activity />
            </span>

            <span>
              <strong>My Reports</strong>
              <small>View your performance</small>
            </span>

            <ArrowRight size={17} />
          </Link>

          <Link to="/sla-measurement">
            <span className="quick-icon orange">
              <Clock />
            </span>

            <span>
              <strong>SLA Measurement</strong>
              <small>View service targets</small>
            </span>

            <ArrowRight size={17} />
          </Link>

        </div>

      </section>

      {/* Status Summary */}
      <section className="agent-bottom-grid">

        <div className="agent-panel">

          <h3>Ticket Status Summary</h3>

          <p>
            Distribution of your assigned tickets
          </p>

          {(data.status_chart || []).map((item) => {

            const percentage = data.total
              ? Math.round(
                  (item.value / data.total) * 100
                )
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

        </div>

        {/* SLA */}
        <div className="agent-panel agent-sla-panel">

          <div className="agent-sla-icon">
            <Clock size={26} />
          </div>

          <h3>SLA Monitoring</h3>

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
