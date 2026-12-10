import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { Link } from "react-router-dom";

import {
  AlertTriangle,
  Archive,
  CheckCircle,
  Clock,
  Mail,
  RefreshCw,
  Star,
  Ticket,
} from "lucide-react";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import TicketNotificationBar from "../components/TicketNotificationBar";
import api, { errorMessage } from "../api";

const REFRESH_INTERVAL_MS = 15000;

const COLORS = [
  "#38bdf8",
  "#818cf8",
  "#2dd4bf",
  "#fbbf24",
  "#fb7185",
  "#a78bfa",
];

const indiaDateFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const indiaTimeFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: true,
});

const chartDateFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
});

function getIndiaDateKey(date) {
  const [day, month, year] = indiaDateFormatter.format(date).split("/");
  return `${year}-${month}-${day}`;
}

function formatChartDate(dateKey) {
  return chartDateFormatter.format(new Date(`${dateKey}T00:00:00Z`));
}

function buildDailyTicketChart(data) {
  const today = new Date();
  const counts = new Map();

  for (let daysAgo = 6; daysAgo >= 0; daysAgo -= 1) {
    const day = new Date(today);
    day.setUTCDate(day.getUTCDate() - daysAgo);
    counts.set(getIndiaDateKey(day), 0);
  }

  const hasDailyTotals = Array.isArray(data.daily_chart);

  if (hasDailyTotals) {
    for (const row of data.daily_chart) {
      if (!counts.has(row.date)) continue;

      const value = Number(row.tickets);

      if (row.tickets == null || !Number.isInteger(value) || value < 0) {
        return {
          rows: [],
          description: "Daily ticket totals are unavailable.",
        };
      }

      counts.set(row.date, value);
    }
  } else {
    for (const ticket of data.recent_tickets ?? []) {
      const createdAt = ticket.created_at
        ? new Date(ticket.created_at)
        : null;

      if (!createdAt || Number.isNaN(createdAt.getTime())) {
        return {
          rows: [],
          description:
            "Daily counts need a valid creation date for each recent ticket.",
        };
      }

      const dateKey = getIndiaDateKey(createdAt);

      if (counts.has(dateKey)) {
        counts.set(dateKey, counts.get(dateKey) + 1);
      }
    }
  }

  const source = hasDailyTotals ? "Tickets received" : "Recent email tickets";

  return {
    rows: Array.from(counts, ([date, tickets]) => ({ date, tickets })),
    description: `${source} per day · Last 7 days · India Standard Time`,
  };
}

function formatResolutionAnswer(value) {
  if (value === true) return "Yes";
  if (value === false) return "No";
  return "—";
}

function EmployeeFeedback({ feedback, total }) {
  const hasFeedbackData = Array.isArray(feedback);

  return (
    <section className="glass panel" aria-labelledby="employee-feedback-title">
      <div className="section-heading">
        <h3 id="employee-feedback-title">Employee Feedback</h3>

        {typeof total === "number" && (
          <span>
            {total} {total === 1 ? "response" : "responses"}
          </span>
        )}
      </div>

      {!hasFeedbackData ? (
        <p role="alert">
          Feedback data is unavailable. The dashboard API response is
          missing recent_feedback.
        </p>
      ) : feedback.length === 0 ? (
        <p>No employee feedback has been submitted for your tickets yet.</p>
      ) : (
        <>
          {total > feedback.length && (
            <p>Showing the latest {feedback.length} responses.</p>
          )}

          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th scope="col">Ticket ID</th>
                  <th scope="col">Subject</th>
                  <th scope="col">Employee rating</th>
                  <th scope="col">Issue resolved?</th>
                  <th scope="col">Employee comments</th>
                </tr>
              </thead>

              <tbody>
                {feedback.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <Link to={`/tickets/${item.ticket_id}`}>
                        {item.ticket_number}
                      </Link>
                    </td>

                    <td>{item.subject || "—"}</td>

                    <td>
                      {item.rating == null ? "—" : `${item.rating}/5`}
                    </td>

                    <td>{formatResolutionAnswer(item.issue_resolved)}</td>

                    <td
                      style={{
                        maxWidth: "32rem",
                        whiteSpace: "pre-wrap",
                        overflowWrap: "anywhere",
                      }}
                    >
                      {item.comments?.trim() || "No comments provided"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

export default function Dashboard({
  title,
  subtitle,
  departmentCode,
  user,
}) {
  const [data, setData] = useState(null);
  const [logs, setLogs] = useState([]);
  const [dashboardError, setDashboardError] = useState("");
  const [logsError, setLogsError] = useState("");
  const [demoMessage, setDemoMessage] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState("");

  const activeRequest = useRef(null);

  const loadDashboard = useCallback(async () => {
    activeRequest.current?.abort();

    const controller = new AbortController();
    activeRequest.current = controller;
    setRefreshing(true);

    const config = {
      signal: controller.signal,
      params: { _t: Date.now() },
    };

    async function loadTicketData() {
      try {
        const response = await api.get("/dashboard", config);

        if (controller.signal.aborted) return;

        // One response updates the KPIs, charts, tickets and feedback table.
        setData(response.data);
        setDashboardError("");
        setLastUpdated(indiaTimeFormatter.format(new Date()));
      } catch (err) {
        if (!controller.signal.aborted) {
          setDashboardError(
            `Dashboard refresh failed: ${errorMessage(err)}`
          );
        }
      }
    }

    async function loadEmailLogs() {
      try {
        const response = await api.get("/email-logs", config);

        if (controller.signal.aborted) return;

        setLogs(response.data);
        setLogsError("");
      } catch (err) {
        if (!controller.signal.aborted) {
          setLogsError(
            `Email logs refresh failed: ${errorMessage(err)}`
          );
        }
      }
    }

    try {
      await Promise.all([loadTicketData(), loadEmailLogs()]);
    } finally {
      if (activeRequest.current === controller) {
        activeRequest.current = null;
        setRefreshing(false);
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

  async function createDemoTicket() {
    setDemoMessage("");

    try {
      const response = await api.get("/departments");
      const department = response.data.find(
        (item) => item.code === departmentCode
      );

      if (!department?.email) {
        setDemoMessage("No email address is configured for this department.");
        return;
      }

      const isIT = departmentCode === "IT";

      const created = await api.post("/demo/email", {
        sender: user.email,
        recipient: department.email,
        subject: isIT
          ? "Laptop Wi-Fi not working"
          : "November payslip request",
        body: isIT
          ? "My laptop cannot connect to the office Wi-Fi. Please resolve the issue."
          : "Please provide my November salary payslip.",
      });

      setDemoMessage(`Created: ${created.data.ticket_number}`);
      await loadDashboard();
    } catch (err) {
      setDemoMessage(errorMessage(err));
    }
  }

  const refreshButton = (
    <button
      type="button"
      className="secondary-button"
      onClick={() => void loadDashboard()}
      disabled={refreshing}
      aria-busy={refreshing}
    >
      <RefreshCw size={16} aria-hidden="true" />
      {refreshing ? "Refreshing..." : "Refresh"}
    </button>
  );

  if (!data) {
    return (
      <div className="glass panel">
        {dashboardError ? (
          <>
            <p className="error" role="alert">{dashboardError}</p>
            {refreshButton}
          </>
        ) : (
          <p role="status">Loading dashboard...</p>
        )}
      </div>
    );
  }

  const dailyChart = buildDailyTicketChart(data);
  const recentTickets = data.recent_tickets ?? [];
  const statusChart = data.status_chart ?? [];

  const cards = [
    {
      title: "Total Tickets",
      value: data.total,
      icon: Ticket,
      color: "blue",
    },
    {
      title: "New Email Tickets",
      value: data.new,
      icon: Mail,
      color: "purple",
    },
    {
      title: "Assigned Tickets",
      value: data.assigned,
      icon: Ticket,
      color: "blue",
    },
    {
      title: "In Progress",
      value: data.in_progress,
      icon: Clock,
      color: "orange",
    },
    {
      title: "Pending Tickets",
      value: data.pending,
      icon: Clock,
      color: "purple",
    },
    {
      title: "Resolved Tickets",
      value: data.resolved,
      icon: CheckCircle,
      color: "green",
    },
    {
      title: "Closed Tickets",
      value: data.closed,
      icon: Archive,
      color: "green",
    },
    {
      title: "SLA Breached",
      value: data.sla_breached,
      icon: AlertTriangle,
      color: "red",
    },
    {
      title: "Average Feedback",
      value: data.average_rating == null ? "—" : `${data.average_rating}/5`,
      icon: Star,
      color: "orange",
    },
  ];

  return (
    <div className={`dashboard ${departmentCode.toLowerCase()}`}>
      <div className="page-heading">
        <div>
          <h1>{title}</h1>
          <p>{subtitle}</p>

          {lastUpdated && (
            <small>Dashboard last refreshed at {lastUpdated} IST</small>
          )}
        </div>

        <div className="button-group">
          {refreshButton}

          <button
            type="button"
            className="primary-button"
            onClick={createDemoTicket}
          >
            <Mail size={17} aria-hidden="true" />
            Demo Email
          </button>
        </div>
      </div>

      {dashboardError && (
        <div className="error" role="alert">{dashboardError}</div>
      )}

      {demoMessage && (
        <div className="notice" role="status">{demoMessage}</div>
      )}

      <TicketNotificationBar
        tickets={recentTickets}
        error={Boolean(dashboardError)}
      />

      <div className="kpi-grid">
        {cards.map(({ title: cardTitle, value, icon: Icon, color }) => (
          <div className="glass kpi-card" key={cardTitle}>
            <div className={`kpi-icon ${color}`}>
              <Icon size={23} aria-hidden="true" />
            </div>
            <p>{cardTitle}</p>
            <h2>{value}</h2>
          </div>
        ))}
      </div>

      <EmployeeFeedback
        feedback={data.recent_feedback}
        total={data.feedback_total}
      />

      <div className="charts-grid">
        <div className="glass panel">
          <h3>Daily Ticket Trend</h3>
          <p>{dailyChart.description}</p>

          {dailyChart.rows.length > 0 && (
            <ResponsiveContainer width="100%" height={280}>
              <BarChart
                data={dailyChart.rows}
                margin={{ top: 12, right: 16, bottom: 4, left: 0 }}
              >
                <CartesianGrid
                  vertical={false}
                  strokeDasharray="3 3"
                  stroke="#dce4ed"
                />
                <XAxis
                  dataKey="date"
                  tickFormatter={formatChartDate}
                  stroke="#546775"
                  fontSize={12}
                  minTickGap={8}
                />
                <YAxis
                  allowDecimals={false}
                  width={35}
                  stroke="#546775"
                />
                <Tooltip labelFormatter={formatChartDate} />
                <Bar
                  dataKey="tickets"
                  name="Tickets received"
                  fill={COLORS[0]}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={48}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="glass panel">
          <h3>Monthly Ticket Trends</h3>

          <ResponsiveContainer width="100%" height={280}>
            <AreaChart data={data.monthly_chart}>
              <defs>
                <linearGradient
                  id="ticketGradient"
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="0%" stopColor="#38bdf8" stopOpacity={0.6} />
                  <stop offset="100%" stopColor="#38bdf8" stopOpacity={0} />
                </linearGradient>
              </defs>

              <CartesianGrid strokeDasharray="3 3" stroke="#34465d" />
              <XAxis dataKey="month" stroke="#9cb2ce" />
              <YAxis allowDecimals={false} stroke="#9cb2ce" />
              <Tooltip />

              <Area
                type="monotone"
                dataKey="tickets"
                stroke="#38bdf8"
                fill="url(#ticketGradient)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div className="glass panel">
          <h3>Ticket Status Distribution</h3>

          <ResponsiveContainer width="100%" height={280}>
            <PieChart>
              <Pie
                data={statusChart}
                dataKey="value"
                nameKey="name"
                innerRadius={55}
                outerRadius={90}
              >
                {statusChart.map((item, index) => (
                  <Cell
                    key={item.name}
                    fill={COLORS[index % COLORS.length]}
                  />
                ))}
              </Pie>

              <Tooltip />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </div>

        <div className="glass panel">
          <h3>Category-wise Tickets</h3>

          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={data.category_chart} layout="vertical">
              <CartesianGrid stroke="#34465d" strokeDasharray="3 3" />
              <XAxis type="number" allowDecimals={false} stroke="#9cb2ce" />
              <YAxis
                type="category"
                dataKey="name"
                width={130}
                stroke="#9cb2ce"
                fontSize={11}
              />
              <Tooltip />
              <Bar dataKey="value" fill="#2dd4bf" radius={[0, 6, 6, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="glass panel">
          <h3>Priority Breakdown</h3>

          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={data.priority_chart}>
              <CartesianGrid stroke="#34465d" strokeDasharray="3 3" />
              <XAxis dataKey="name" stroke="#9cb2ce" />
              <YAxis allowDecimals={false} stroke="#9cb2ce" />
              <Tooltip />
              <Bar dataKey="value" fill="#818cf8" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <section className="glass panel">
        <div className="section-heading">
          <h3>Recent Email Tickets</h3>
          <Link to="/tickets">View All Tickets</Link>
        </div>

        <div className="table-wrapper">
          <table>
            <thead>
              <tr>
                <th scope="col">Ticket ID</th>
                <th scope="col">Subject</th>
                <th scope="col">Requester</th>
                <th scope="col">Priority</th>
                <th scope="col">Status</th>
                <th scope="col">Action</th>
              </tr>
            </thead>

            <tbody>
              {recentTickets.map((ticket) => (
                <tr key={ticket.id}>
                  <td>{ticket.ticket_number}</td>
                  <td>{ticket.subject}</td>
                  <td>{ticket.requester_name}</td>

                  <td>
                    <span
                      className={`priority ${ticket.priority?.toLowerCase() ?? ""}`}
                    >
                      {ticket.priority}
                    </span>
                  </td>

                  <td>
                    <span className="status">{ticket.status}</span>
                  </td>

                  <td>
                    <Link to={`/tickets/${ticket.id}`}>View</Link>
                  </td>
                </tr>
              ))}

              {recentTickets.length === 0 && (
                <tr>
                  <td colSpan={6}>No tickets received yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="glass panel">
        <h3>Email Delivery Logs</h3>

        {logsError && (
          <p className="error" role="alert">{logsError}</p>
        )}

        <div className="table-wrapper">
          <table>
            <thead>
              <tr>
                <th scope="col">Recipient</th>
                <th scope="col">Subject</th>
                <th scope="col">Status</th>
                <th scope="col">Attempts</th>
              </tr>
            </thead>

            <tbody>
              {logs.slice(0, 10).map((log) => (
                <tr key={log.id}>
                  <td>{log.recipient}</td>
                  <td>{log.subject}</td>
                  <td>{log.status}</td>
                  <td>{log.attempts}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}