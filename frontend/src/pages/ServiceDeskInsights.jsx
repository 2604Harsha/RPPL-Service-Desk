import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { BarChart3, Download, PieChart, RefreshCw } from "lucide-react";

import api, { errorMessage } from "../api";
import "../insights.css";

const TITLES = {
  reports: "Reports",
  analytics: "Analytics",
  "sla-measurement": "SLA Measurement",
};

const PERIODS = ["Daily", "Weekly", "Monthly", "Yearly"];
const DAY_MS = 86_400_000;

const SLA_COLORS = {
  Met: "#34d399",
  "Resolved late": "#fb923c",
  "Within target": "#38bdf8",
  Overdue: "#fb7185",
  Unknown: "#94a3b8",
};

const SLA_CLASSES = {
  Met: "ins-sla-met",
  "Resolved late": "ins-sla-late",
  "Within target": "ins-sla-open",
  Overdue: "ins-sla-overdue",
  Unknown: "ins-sla-unknown",
};

const STATUS_COLORS = {
  New: "#38bdf8",
  Assigned: "#818cf8",
  "In Progress": "#22d3ee",
  "Pending User": "#facc15",
  "On Hold": "#fb923c",
  Resolved: "#34d399",
  Closed: "#94a3b8",
  Reopened: "#fb7185",
};

const PALETTE = [
  "#34d399", "#60a5fa", "#a78bfa", "#fbbf24",
  "#22d3ee", "#fb7185", "#a3e635", "#fb923c",
];

const TICKET_COLORS = { Tickets: "#34d399" };

const REPORT_HEADINGS = [
  "Ticket ID",
  "Subject",
  "Category",
  "Priority",
  "Status",
  "Created (IST)",
];

const SLA_HEADINGS = [
  "Ticket ID",
  "Ticket status",
  "Due (IST)",
  "Resolved (IST)",
  "SLA result",
];

const indiaDate = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const indiaTime = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

const calendarDay = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const calendarMonth = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  month: "short",
  year: "numeric",
});

// --------------------------------------------------
// Dates
// --------------------------------------------------

function indiaDateInput(date) {
  const parts = Object.fromEntries(
    indiaDate.formatToParts(date).map(({ type, value }) => [type, value])
  );

  return `${parts.year}-${parts.month}-${parts.day}`;
}

function initialRange() {
  const today = Date.now();

  return {
    start: indiaDateInput(new Date(today - 29 * DAY_MS)),
    end: indiaDateInput(new Date(today)),
  };
}

function timestamp(value) {
  if (!value) return "—";

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : indiaTime.format(date);
}

function validateRange(start, end) {
  if (!start || !end) return "Select both dates.";
  if (start > end) return "The end date must be on or after the start date.";

  const days = (Date.parse(end) - Date.parse(start)) / DAY_MS + 1;
  if (days > 366) return "Select a date range of up to 366 days.";

  return "";
}

function excelIstTimestamp(value) {
  if (!value) return null;

  const milliseconds = new Date(value).getTime();
  if (!Number.isFinite(milliseconds)) return null;

  // Excel stores local wall-clock time as a number without a timezone.
  // 25569 is the Excel serial for 1970-01-01. IST is UTC+05:30.
  return 25569 + milliseconds / DAY_MS + 330 / 1440;
}

// --------------------------------------------------
// Reports Excel export
// --------------------------------------------------

async function fetchReportTickets(start, end, signal) {
  async function fetchPage(page) {
    const response = await api.get("/reports", {
      params: { start, end, page },
      signal,
    });

    return response.data;
  }

  const first = await fetchPage(1);
  const totalPages = Math.ceil(first.total / first.page_size);
  const tickets = [...first.items];

  for (let page = 2; page <= totalPages; page += 1) {
    const next = await fetchPage(page);

    if (next.total !== first.total) {
      throw new Error("The ticket list changed. Refresh and export again.");
    }

    tickets.push(...next.items);
  }

  const uniqueIds = new Set(tickets.map((ticket) => ticket.id));

  if (tickets.length !== first.total || uniqueIds.size !== first.total) {
    throw new Error("The ticket list changed. Refresh and export again.");
  }

  return tickets;
}

function ReportExport({ start, end, total }) {
  const [exporting, setExporting] = useState(false);
  const [message, setMessage] = useState("");
  const activeExport = useRef(null);

  useEffect(() => {
    return () => activeExport.current?.abort();
  }, []);

  async function exportToExcel() {
    if (activeExport.current || total === 0) return;

    const controller = new AbortController();
    activeExport.current = controller;

    setExporting(true);
    setMessage("");

    try {
      const [XLSX, tickets] = await Promise.all([
        import("xlsx"),
        fetchReportTickets(start, end, controller.signal),
      ]);

      if (controller.signal.aborted) return;

      if (!tickets.length) {
        setMessage("There are no tickets to export for these dates.");
        return;
      }

      const rows = tickets.map((ticket) => [
        ticket.ticket_number ?? "",
        ticket.subject ?? "",
        ticket.category ?? "",
        ticket.priority ?? "",
        ticket.status ?? "",
        excelIstTimestamp(ticket.created_at),
      ]);

      const sheet = XLSX.utils.aoa_to_sheet([REPORT_HEADINGS, ...rows]);

      // Column F holds numeric dates, so Excel sorting and filters work.
      for (let row = 2; row <= tickets.length + 1; row += 1) {
        const cell = sheet[`F${row}`];
        if (cell) cell.z = "dd mmm yyyy, hh:mm AM/PM";
      }

      sheet["!cols"] = [
        { wch: 25 },
        { wch: 55 },
        { wch: 28 },
        { wch: 14 },
        { wch: 18 },
        { wch: 26 },
      ];

      sheet["!autofilter"] = { ref: sheet["!ref"] };

      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, sheet, "Ticket Report");

      XLSX.writeFile(
        workbook,
        `RPPL_Ticket_Report_${start}_to_${end}.xlsx`
      );
    } catch (err) {
      if (!controller.signal.aborted) {
        setMessage(
          err.response
            ? errorMessage(err) || "Unable to export tickets."
            : err.message || "Unable to export tickets."
        );
      }
    } finally {
      activeExport.current = null;
      if (!controller.signal.aborted) setExporting(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        className="primary-button"
        disabled={exporting || total === 0}
        onClick={exportToExcel}
      >
        <Download size={16} aria-hidden="true" />
        {exporting ? "Exporting…" : "Export to Excel"}
      </button>

      {message && <p role="alert">{message}</p>}
    </div>
  );
}

// --------------------------------------------------
// Analytics and SLA chart data
// --------------------------------------------------

function bucketKey(day, period) {
  if (period === "Daily") return day;
  if (period === "Monthly") return day.slice(0, 7);
  if (period === "Yearly") return day.slice(0, 4);

  const monday = new Date(`${day}T00:00:00Z`);
  const offset = (monday.getUTCDay() + 6) % 7;
  monday.setUTCDate(monday.getUTCDate() - offset);

  return monday.toISOString().slice(0, 10);
}

function bucketLabel(key, period) {
  if (period === "Yearly") return key;

  if (period === "Monthly") {
    return calendarMonth.format(new Date(`${key}-01T00:00:00Z`));
  }

  const day = calendarDay.format(new Date(`${key}T00:00:00Z`));
  return period === "Weekly" ? `Week of ${day}` : day;
}

function buildPeriods(daily, period) {
  const buckets = new Map();

  for (const day of Object.keys(daily).sort()) {
    const key = bucketKey(day, period);

    if (!buckets.has(key)) {
      buckets.set(key, {
        key,
        label: bucketLabel(key, period),
        total: 0,
        counts: {},
      });
    }

    const bucket = buckets.get(key);
    const value = daily[day];
    const counts = typeof value === "number" ? { Tickets: value } : value;

    for (const [name, count] of Object.entries(counts)) {
      bucket.counts[name] = (bucket.counts[name] || 0) + count;
      bucket.total += count;
    }
  }

  return Array.from(buckets.values());
}

function makeSlices(counts, colors = {}) {
  return Object.entries(counts)
    .filter(([, count]) => count > 0)
    .map(([label, value], index) => ({
      label,
      value,
      color: colors[label] || PALETTE[index % PALETTE.length],
    }));
}

function ColorDot({ color }) {
  return (
    <span
      className="sd-color-dot"
      style={{ backgroundColor: color }}
      aria-hidden="true"
    />
  );
}

function PieGraph({ slices, title }) {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);

  if (!total) {
    return <p className="sd-empty">No tickets in this selection.</p>;
  }

  let running = 0;

  const stops = slices.map(({ value, color }) => {
    const start = (running / total) * 100;
    running += value;
    return `${color} ${start}% ${(running / total) * 100}%`;
  });

  return (
    <div className="sd-pie-layout">
      <div
        className="sd-pie"
        role="img"
        aria-label={`${title}, ${total} tickets`}
        style={{ background: `conic-gradient(${stops.join(", ")})` }}
      />

      <ul className="sd-pie-legend" aria-label={title}>
        {slices.map(({ label, value, color }) => (
          <li key={label}>
            <ColorDot color={color} />
            <span>{label}</span>
            <strong>{value}</strong>
            <small>{((value / total) * 100).toFixed(1)}%</small>
          </li>
        ))}
      </ul>
    </div>
  );
}

function chartScale(maximum) {
  const roughStep = maximum / 4;
  const magnitude = 10 ** Math.floor(Math.log10(roughStep));
  const multiplier = [1, 2, 5, 10].find((n) => n * magnitude >= roughStep);
  const step = Math.max(1, (multiplier || 10) * magnitude);

  return { step, top: Math.ceil(maximum / step) * step };
}

function ColumnGraph({ rows, colors, title }) {
  const maximum = Math.max(0, ...rows.map((row) => row.total));

  if (!maximum) {
    return <p className="sd-empty">No tickets in this selection.</p>;
  }

  const { step, top } = chartScale(maximum);
  const series = Object.keys(colors);
  const ticks = [];

  for (let value = 0; value <= top; value += step) {
    ticks.push(value);
  }

  return (
    <>
      {series.length > 1 && (
        <ul className="sd-series-key">
          {series.map((name) => (
            <li key={name}>
              <ColorDot color={colors[name]} />
              {name}
            </li>
          ))}
        </ul>
      )}

      <div className="sd-axis-title">Tickets</div>

      <div className="sd-graph-frame">
        <div className="sd-y-axis" aria-hidden="true">
          {ticks.map((value) => (
            <span key={value} style={{ bottom: `${(value / top) * 100}%` }}>
              {value}
            </span>
          ))}
        </div>

        <div
          className="sd-graph-scroll"
          tabIndex={0}
          role="region"
          aria-label={title}
        >
          <div
            className="sd-plot"
            style={{
              minWidth: `${rows.length * 92}px`,
              gridTemplateColumns: `repeat(${rows.length}, minmax(0, 1fr))`,
            }}
          >
            <div className="sd-grid-lines" aria-hidden="true">
              {ticks.map((value) => (
                <i key={value} style={{ bottom: `${(value / top) * 100}%` }} />
              ))}
            </div>

            {rows.map((row) => {
              const breakdown = Object.entries(row.counts)
                .filter(([, count]) => count > 0)
                .map(([name, count]) => `${name}: ${count}`)
                .join(", ");

              return (
                <div
                  className="sd-column"
                  key={row.key}
                  title={`${row.label} · ${breakdown || "0 tickets"}`}
                >
                  <div className="sd-column-area">
                    <div
                      className="sd-stack"
                      style={{ height: `${(row.total / top) * 100}%` }}
                    >
                      <strong className="sd-bar-value">{row.total}</strong>

                      {series.map((name) => {
                        const count = row.counts[name] || 0;
                        if (!count) return null;

                        return (
                          <span
                            key={name}
                            style={{
                              height: `${(count / row.total) * 100}%`,
                              backgroundColor: colors[name],
                            }}
                          />
                        );
                      })}
                    </div>
                  </div>

                  <span className="sd-column-label">{row.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {series.length > 1 && (
        <details className="sd-chart-details">
          <summary>View exact counts by period</summary>

          <div className="ins-table-scroll">
            <table className="ins-table">
              <thead>
                <tr>
                  <th scope="col">Period</th>
                  {series.map((name) => <th key={name} scope="col">{name}</th>)}
                  <th scope="col">Total</th>
                </tr>
              </thead>

              <tbody>
                {rows.map((row) => (
                  <tr key={row.key}>
                    <th scope="row">{row.label}</th>
                    {series.map((name) => (
                      <td key={name}>{row.counts[name] || 0}</td>
                    ))}
                    <td>{row.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </>
  );
}

function PeriodChart({
  view,
  data,
  period,
  onPeriod,
  chartType,
  onChartType,
  selectedKey,
  onSelectKey,
}) {
  const isSla = view === "sla-measurement";
  const rows = buildPeriods(isSla ? data.daily_outcomes : data.daily, period);

  const activeRow =
    rows.find((row) => row.key === selectedKey) ||
    [...rows].reverse().find((row) => row.total > 0) ||
    rows[rows.length - 1];

  const title = isSla
    ? `${period} SLA outcomes`
    : `${period} tickets created`;

  let slices = [];

  if (chartType === "pie") {
    slices = isSla
      ? makeSlices(activeRow?.counts || {}, SLA_COLORS)
      : rows
          .filter((row) => row.total > 0)
          .map((row, index) => ({
            label: row.label,
            value: row.total,
            color: PALETTE[index % PALETTE.length],
          }));
  }

  return (
    <section className="ins-card">
      <div className="sd-chart-heading">
        <h2>{title}</h2>

        <div className="sd-chart-controls">
          <label>
            Group by
            <select value={period} onChange={(e) => onPeriod(e.target.value)}>
              {PERIODS.map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
          </label>

          <div className="sd-chart-toggle" role="group" aria-label="Chart type">
            <button
              type="button"
              aria-pressed={chartType === "bar"}
              onClick={() => onChartType("bar")}
            >
              <BarChart3 size={15} aria-hidden="true" />
              Bar chart
            </button>

            <button
              type="button"
              aria-pressed={chartType === "pie"}
              onClick={() => onChartType("pie")}
            >
              <PieChart size={15} aria-hidden="true" />
              Pie chart
            </button>
          </div>
        </div>
      </div>

      {isSla && (
        <p className="sd-chart-note">
          Grouped by ticket creation date in IST. Outcomes measured at{" "}
          {timestamp(data.measured_at)} IST.
        </p>
      )}

      {chartType === "bar" ? (
        <ColumnGraph
          title={title}
          rows={rows}
          colors={isSla ? SLA_COLORS : TICKET_COLORS}
        />
      ) : (
        <>
          {isSla && activeRow && (
            <label className="sd-bucket-select">
              Period to display
              <select
                value={activeRow.key}
                onChange={(e) => onSelectKey(e.target.value)}
              >
                {rows.map((row) => (
                  <option key={row.key} value={row.key}>
                    {row.label} · {row.total} tickets
                  </option>
                ))}
              </select>
            </label>
          )}

          <PieGraph title={title} slices={slices} />
        </>
      )}
    </section>
  );
}

function AnalyticsBreakdown({ data }) {
  const categories = Object.entries(data.categories).map(([label, count]) => ({
    key: label,
    label,
    total: count,
    counts: { Tickets: count },
  }));

  return (
    <div className="ins-grid">
      <section className="ins-card">
        <h2>Current ticket status</h2>
        <PieGraph
          title="Ticket status for the selected date range"
          slices={makeSlices(data.statuses, STATUS_COLORS)}
        />
      </section>

      <section className="ins-card">
        <h2>Tickets by service category</h2>
        <ColumnGraph
          title="Service categories for the selected date range"
          rows={categories}
          colors={TICKET_COLORS}
        />
      </section>
    </div>
  );
}

function SlaSummary({ data }) {
  return (
    <section className="ins-card">
      <h2>Resolution SLA compliance</h2>

      <div className="ins-compliance">
        {data.compliance == null ? "—" : `${data.compliance}%`}
      </div>

      <p>
        {data.compliance == null
          ? "No completed tickets have a measurable resolution time in this range."
          : "Share of measured completed tickets resolved by their deadline."}
      </p>

      <dl className="ins-metrics">
        {Object.keys(SLA_COLORS).map((name) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{data.counts[name] || 0}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

// --------------------------------------------------
// Ticket table for Reports and SLA Measurement
// --------------------------------------------------

function TicketTable({ data, isSla = false, page, onPage, action }) {
  const headings = isSla ? SLA_HEADINGS : REPORT_HEADINGS;
  const lastPage = Math.max(1, Math.ceil(data.total / data.page_size));

  return (
    <section className="ins-card">
      <div className="sd-chart-heading">
        <h2>{data.total} {data.total === 1 ? "ticket" : "tickets"}</h2>
        {action}
      </div>

      <div className="ins-table-scroll">
        <table className="ins-table">
          <thead>
            <tr>
              {headings.map((heading) => (
                <th key={heading} scope="col">{heading}</th>
              ))}
            </tr>
          </thead>

          <tbody>
            {data.items.map((ticket) => (
              <tr key={ticket.id}>
                <td>
                  <Link to={`/tickets/${ticket.id}`}>{ticket.ticket_number}</Link>
                </td>

                {isSla ? (
                  <>
                    <td>{ticket.status}</td>
                    <td>{timestamp(ticket.deadline)}</td>
                    <td>{timestamp(ticket.resolved_at)}</td>
                    <td>
                      <span className={`ins-badge ${SLA_CLASSES[ticket.outcome]}`}>
                        {ticket.outcome}
                      </span>
                    </td>
                  </>
                ) : (
                  <>
                    <td>{ticket.subject || "—"}</td>
                    <td>{ticket.category || "—"}</td>
                    <td>{ticket.priority || "—"}</td>
                    <td>{ticket.status || "—"}</td>
                    <td>{timestamp(ticket.created_at)}</td>
                  </>
                )}
              </tr>
            ))}

            {data.items.length === 0 && (
              <tr>
                <td colSpan={headings.length}>
                  No tickets found for the selected dates.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="ins-pagination">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        >
          Previous
        </button>

        <span>Page {page} of {lastPage}</span>

        <button
          type="button"
          disabled={page >= lastPage}
          onClick={() => onPage(page + 1)}
        >
          Next
        </button>
      </div>
    </section>
  );
}

// --------------------------------------------------
// Main page
// --------------------------------------------------

export default function ServiceDeskInsights({ view }) {
  const [range, setRange] = useState(initialRange);
  const [period, setPeriod] = useState("Daily");
  const [chartType, setChartType] = useState("bar");
  const [selectedKey, setSelectedKey] = useState("");
  const [page, setPage] = useState(1);
  const [refreshCount, setRefreshCount] = useState(0);
  const [result, setResult] = useState(null);

  const { start, end } = range;
  const validationError = validateRange(start, end);
  const requestKey = [view, start, end, page, refreshCount].join("|");
  const isReports = view === "reports";
  const isSla = view === "sla-measurement";

  useEffect(() => {
    if (validationError) return;

    const controller = new AbortController();

    async function loadData() {
      try {
        const params = { start, end };
        if (view !== "analytics") params.page = page;

        const { data } = await api.get(`/${view}`, {
          params,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        if (view !== "reports") {
          const chartField = view === "sla-measurement" ? "daily_outcomes" : "daily";

          if (!data[chartField]) {
            setResult({
              key: requestKey,
              error: `The ${view} API response is missing "${chartField}".`,
            });
            return;
          }
        }

        if (view !== "analytics") {
          const lastPage = Math.max(1, Math.ceil(data.total / data.page_size));

          if (page > lastPage) {
            setPage(lastPage);
            return;
          }
        }

        setResult({ key: requestKey, data });
      } catch (err) {
        if (controller.signal.aborted) return;

        setResult({
          key: requestKey,
          error: errorMessage(err) || "Unable to load reporting data.",
        });
      }
    }

    loadData();

    return () => controller.abort();
  }, [view, start, end, page, requestKey, validationError]);

  function changeDate(field, value) {
    setPage(1);
    setSelectedKey("");
    setRange((previous) => ({ ...previous, [field]: value }));
  }

  function changePeriod(value) {
    setSelectedKey("");
    setPeriod(value);
  }

  const current = result?.key === requestKey ? result : null;
  const data = current?.data;

  return (
    <section className="insights">
      <h1>{TITLES[view]}</h1>

      <div className="ins-filters">
        <label>
          Created from (IST)
          <input
            type="date"
            value={start}
            onChange={(e) => changeDate("start", e.target.value)}
          />
        </label>

        <label>
          Created through (IST)
          <input
            type="date"
            value={end}
            min={start || undefined}
            onChange={(e) => changeDate("end", e.target.value)}
          />
        </label>

        <button
          type="button"
          disabled={Boolean(validationError)}
          onClick={() => setRefreshCount((count) => count + 1)}
        >
          <RefreshCw size={16} aria-hidden="true" />
          Refresh
        </button>
      </div>

      {validationError ? (
        <p className="ins-message" role="alert">{validationError}</p>
      ) : current?.error ? (
        <p className="ins-message" role="alert">{current.error}</p>
      ) : !data ? (
        <p className="ins-message" role="status">Loading…</p>
      ) : isReports ? (
        <TicketTable
          data={data}
          page={page}
          onPage={setPage}
          action={<ReportExport start={start} end={end} total={data.total} />}
        />
      ) : (
        <>
          {isSla ? (
            <SlaSummary data={data} />
          ) : (
            <section className="ins-card ins-total">
              <span>Tickets created in selected range</span>
              <strong>{data.total}</strong>
            </section>
          )}

          <PeriodChart
            view={view}
            data={data}
            period={period}
            onPeriod={changePeriod}
            chartType={chartType}
            onChartType={setChartType}
            selectedKey={selectedKey}
            onSelectKey={setSelectedKey}
          />

          {isSla ? (
            <TicketTable data={data} isSla page={page} onPage={setPage} />
          ) : (
            <AnalyticsBreakdown data={data} />
          )}
        </>
      )}
    </section>
  );
}