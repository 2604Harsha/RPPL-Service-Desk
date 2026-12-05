import React, { useEffect, useState } from "react";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { AdminTicketNotificationBar } from "../components/TicketNotificationBar";
import api, { errorMessage } from "../api";

const PERIODS = [
  { key: "daily", label: "Daily", description: "Last 7 days" },
  {
    key: "weekly",
    label: "Weekly",
    description: "Last 8 weeks · labels show the Monday of each week",
  },
  { key: "monthly", label: "Monthly", description: "Last 12 months" },
  { key: "yearly", label: "Yearly", description: "All years" },
];

const PIE_COLORS = [
  "#38bdf8",
  "#a78bfa",
  "#14b8a6",
  "#f59e0b",
  "#fb7185",
  "#818cf8",
];

const PRIORITY_COLORS = {
  critical: "#ef4444",
  urgent: "#ef4444",
  high: "#f97316",
  medium: "#eab308",
  normal: "#38bdf8",
  low: "#14b8a6",
};

const CHART_GRID_STYLE = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 360px), 1fr))",
  gap: "16px",
};

const TOOLTIP_STYLE = {
  backgroundColor: "#ffffff",
  border: "1px solid #cbd5e1",
  borderRadius: "8px",
  color: "#172033",
};

function ChartMessage({ error, loading, children }) {
  if (error) {
    return <p className="error" role="alert">{error}</p>;
  }

  if (loading) {
    return <p role="status">Loading chart data…</p>;
  }

  return children;
}

function DepartmentBarChart({ rows, color, valueLabel }) {
  if (rows.length === 0) {
    return <p>No department data available.</p>;
  }

  // Horizontal bars leave room for full department names.
  const height = Math.max(190, rows.length * 46 + 40);

  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={rows}
          layout="vertical"
          margin={{ top: 6, right: 32, bottom: 6, left: 0 }}
        >
          <CartesianGrid
            strokeDasharray="3 3"
            stroke="currentColor"
            opacity={0.12}
            horizontal={false}
          />

          <XAxis
            type="number"
            allowDecimals={false}
            domain={[0, (max) => Math.max(1, max)]}
            tick={{ fill: "currentColor", fontSize: 12 }}
          />

          <YAxis
            type="category"
            dataKey="name"
            width={115}
            interval={0}
            tick={{ fill: "currentColor", fontSize: 12 }}
          />

          <Tooltip
            contentStyle={TOOLTIP_STYLE}
            itemStyle={{ color: "#172033" }}
            cursor={{ fill: "rgba(148, 163, 184, 0.12)" }}
          />

          <Bar
            dataKey="count"
            name={valueLabel}
            fill={color}
            radius={[0, 5, 5, 0]}
            maxBarSize={26}
            label={{
              position: "right",
              fill: "currentColor",
              fontSize: 12,
            }}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function PriorityPieChart({ rows }) {
  const total = rows.reduce((sum, row) => sum + row.count, 0);

  if (total === 0) {
    return <p>No tickets available for the priority chart.</p>;
  }

  const slices = rows.map((row, index) => ({
    ...row,
    color:
      PRIORITY_COLORS[row.name.toLowerCase()] ||
      PIE_COLORS[index % PIE_COLORS.length],
  }));

  return (
    <>
      <div style={{ width: "100%", height: 220 }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={slices}
              dataKey="count"
              nameKey="name"
              cx="50%"
              cy="50%"
              outerRadius={88}
              strokeWidth={1}
            >
              {slices.map((row) => (
                <Cell key={row.name} fill={row.color} />
              ))}
            </Pie>

            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              itemStyle={{ color: "#172033" }}
              formatter={(value, name) => [value, `${name} tickets`]}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>

      <div className="table-wrapper">
        <table>
          <thead>
            <tr>
              <th scope="col">Priority</th>
              <th scope="col">Tickets</th>
              <th scope="col">Share</th>
            </tr>
          </thead>

          <tbody>
            {slices.map((row) => (
              <tr key={row.name}>
                <td>
                  <span
                    aria-hidden="true"
                    style={{
                      display: "inline-block",
                      width: 10,
                      height: 10,
                      borderRadius: "50%",
                      backgroundColor: row.color,
                      marginRight: 8,
                    }}
                  />
                  {row.name}
                </td>

                <td>{row.count}</td>
                <td>{((row.count / total) * 100).toFixed(1)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function TicketTrendChart({ rows }) {
  return (
    <div style={{ width: "100%", height: 280 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={rows}
          margin={{ top: 18, right: 12, bottom: 8, left: 0 }}
        >
          <CartesianGrid
            strokeDasharray="3 3"
            stroke="currentColor"
            opacity={0.12}
            vertical={false}
          />

          <XAxis
            dataKey="name"
            minTickGap={12}
            tick={{ fill: "currentColor", fontSize: 12 }}
          />

          <YAxis
            width={36}
            allowDecimals={false}
            domain={[0, (max) => Math.max(1, max)]}
            tick={{ fill: "currentColor", fontSize: 12 }}
          />

          <Tooltip
            contentStyle={TOOLTIP_STYLE}
            itemStyle={{ color: "#172033" }}
            cursor={{ fill: "rgba(148, 163, 184, 0.12)" }}
          />

          <Bar
            dataKey="count"
            name="Tickets created"
            fill="#818cf8"
            radius={[5, 5, 0, 0]}
            maxBarSize={45}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function getDepartmentEmployees(departments, users) {
  const counts = new Map();

  for (const user of users) {
    const key = String(user.department_id);
    counts.set(key, (counts.get(key) || 0) + 1);
  }

  const rows = departments.map((department) => {
    const key = String(department.id);
    const count = counts.get(key) || 0;
    counts.delete(key);

    return {
      id: department.id,
      name: department.name,
      count,
    };
  });

  // Include accounts with no matching department so totals reconcile.
  const unassigned = Array.from(counts.values()).reduce(
    (sum, count) => sum + count,
    0
  );

  if (unassigned > 0) {
    rows.push({
      id: null,
      name: "Unassigned",
      count: unassigned,
    });
  }

  return rows;
}

export default function AdminDashboard() {
  const [departments, setDepartments] = useState(null);
  const [users, setUsers] = useState(null);
  const [charts, setCharts] = useState(null);

  const [departmentError, setDepartmentError] = useState("");
  const [userError, setUserError] = useState("");
  const [chartError, setChartError] = useState("");

  const [refreshCount, setRefreshCount] = useState(0);
  const [period, setPeriod] = useState("daily");

  const [outbox, setOutbox] = useState(null);
  const [outboxLoading, setOutboxLoading] = useState(false);
  const [outboxError, setOutboxError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    async function load(url, setData, setError, fallbackMessage) {
      setError("");

      try {
        const { data } = await api.get(url, {
          signal: controller.signal,
        });

        if (!controller.signal.aborted) {
          setData(data);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setError(errorMessage(error) || fallbackMessage);
        }
      }
    }

    void load(
      "/admin/departments",
      setDepartments,
      setDepartmentError,
      "Unable to load departments."
    );

    void load(
      "/admin/users",
      setUsers,
      setUserError,
      "Unable to load employee accounts."
    );

    void load(
      "/admin/ticket-charts",
      setCharts,
      setChartError,
      "Unable to load ticket charts."
    );

    return () => controller.abort();
  }, [refreshCount]);

  const activeEmployees = users?.filter((user) => user.is_active).length;
  const pendingEmployees = users?.filter((user) => !user.is_active).length;

  const employeeRows =
    departments && users ? getDepartmentEmployees(departments, users) : [];

  const selectedPeriod = PERIODS.find((item) => item.key === period);
  const trendRows = charts?.trends?.[period] ?? [];
  const trendTotal = trendRows.reduce((sum, row) => sum + row.count, 0);

  async function loadOutbox() {
    if (outboxLoading) return;

    setOutboxLoading(true);
    setOutboxError("");

    try {
      const { data } = await api.get("/demo/outbox");
      setOutbox(data);
    } catch (error) {
      setOutboxError(errorMessage(error) || "Unable to load demo emails.");
    } finally {
      setOutboxLoading(false);
    }
  }

  return (
    <div className="admin-dashboard">
      <div className="page-heading">
        <div>
          <h1>System Admin Dashboard</h1>
          <p>Employee, department and ticket overview across RPPL.</p>
        </div>

        <button
          type="button"
          className="secondary-button"
          onClick={() => setRefreshCount((value) => value + 1)}
        >
          Refresh
        </button>
      </div>

      {departmentError && (
        <p className="error" role="alert">{departmentError}</p>
      )}

      {userError && (
        <p className="error" role="alert">{userError}</p>
      )}

      {chartError && (
        <p className="error" role="alert">{chartError}</p>
      )}

      <AdminTicketNotificationBar />

      <div className="kpi-grid">
        <div className="glass kpi-card">
          <p>Total Employees</p>
          <h2>{users?.length ?? "—"}</h2>
        </div>

        <div className="glass kpi-card">
          <p>Active Employees</p>
          <h2>{activeEmployees ?? "—"}</h2>
        </div>

        <div className="glass kpi-card">
          <p>Pending Activation</p>
          <h2>{pendingEmployees ?? "—"}</h2>
        </div>

        <div className="glass kpi-card">
          <p>Departments</p>
          <h2>{departments?.length ?? "—"}</h2>
        </div>
      </div>

      <div style={CHART_GRID_STYLE}>
        <section className="glass panel" style={{ minWidth: 0 }}>
          <div className="section-heading">
            <h3>Tickets by Department</h3>
          </div>

          <ChartMessage
            loading={charts === null}
            error={chartError && "Department ticket counts are unavailable."}
          >
            <DepartmentBarChart
              rows={charts?.department_tickets ?? []}
              color="#38bdf8"
              valueLabel="Tickets"
            />
          </ChartMessage>
        </section>

        <section className="glass panel" style={{ minWidth: 0 }}>
          <div className="section-heading">
            <h3>Employees by Department</h3>
          </div>

          <ChartMessage
            loading={departments === null || users === null}
            error={
              (departmentError || userError) &&
              "Department employee counts are unavailable."
            }
          >
            <DepartmentBarChart
              rows={employeeRows}
              color="#14b8a6"
              valueLabel="Employees"
            />
          </ChartMessage>
        </section>
      </div>

      <section className="glass panel" style={{ minWidth: 0 }}>
        <div className="section-heading">
          <div>
            <h3>Ticket Creation Trend</h3>
            <small>{selectedPeriod.description} · India Standard Time</small>
          </div>

          {charts && !chartError && (
            <strong>{trendTotal} tickets</strong>
          )}
        </div>

        <div
          role="group"
          aria-label="Ticket trend period"
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 8,
            margin: "14px 0",
          }}
        >
          {PERIODS.map((item) => (
            <button
              key={item.key}
              type="button"
              aria-pressed={period === item.key}
              className={
                period === item.key ? "primary-button" : "secondary-button"
              }
              onClick={() => setPeriod(item.key)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <ChartMessage
          loading={charts === null}
          error={chartError && "Ticket trends are unavailable."}
        >
          <TicketTrendChart rows={trendRows} />
        </ChartMessage>
      </section>

      <section className="glass panel" style={{ minWidth: 0 }}>
        <div className="section-heading">
          <h3>Tickets by Priority</h3>
        </div>

        <ChartMessage
          loading={charts === null}
          error={chartError && "Ticket priority counts are unavailable."}
        >
          <PriorityPieChart rows={charts?.priority_tickets ?? []} />
        </ChartMessage>
      </section>

      <section className="glass panel">
        <div className="section-heading">
          <h3>Local Demo Email Outbox</h3>

          <button
            type="button"
            className="secondary-button"
            disabled={outboxLoading}
            onClick={loadOutbox}
          >
            {outboxLoading ? "Loading…" : "Load Demo Emails"}
          </button>
        </div>

        <p>
          Preview activation, password reset, and feedback emails in demo mode.
        </p>

        {outboxError && (
          <p className="error" role="alert">{outboxError}</p>
        )}

        {outbox?.length === 0 && <p>No demo emails found.</p>}

        {outbox?.map((item) => (
          <div key={item.id} className="timeline-item">
            <strong>{item.subject}</strong>
            <p>To: {item.recipient}</p>
            <p>Status: {item.status}</p>
            <pre className="email-body">{item.body}</pre>
          </div>
        ))}
      </section>
    </div>
  );
}