
import React, { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Download, Search } from "lucide-react";
import api, { errorMessage } from "../api";

const PAGE_SIZE = 20;
const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

const TICKET_COLUMNS = [
  { header: "Ticket ID", key: "ticket_number", width: 20 },
  { header: "Subject", key: "subject", width: 48 },
  { header: "Requester Email", key: "requester_email", width: 36 },
  { header: "Department", key: "department", width: 22 },
  { header: "Category", key: "category", width: 26 },
  { header: "Priority", key: "priority", width: 16 },
  { header: "Status", key: "status", width: 20 },
  { header: "Assigned Agent", key: "agent_name", width: 24 },
  { header: "Created Date", key: "created_at", width: 28 },
];

const PRIORITIES = ["Critical", "High", "Medium", "Low"];

function formatCreatedDate(value) {
  if (!value) return "—";

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
}

function toExcelIndiaTime(value) {
  if (!value) return null;

  let timestamp = String(value).trim().replace(" ", "T");

  if (/T.*[+-]\d{2}$/.test(timestamp)) {
    timestamp += ":00";
  }

  if (!/(?:Z|[+-]\d{2}:?\d{2})$/i.test(timestamp)) {
    timestamp += "Z";
  }

  const instant = Date.parse(timestamp);

  if (Number.isNaN(instant)) return null;

  return new Date(instant + IST_OFFSET_MS);
}

function ticketCell(ticket, key) {
  if (key === "created_at") {
    return formatCreatedDate(ticket.created_at);
  }

  if (key === "priority" && ticket.priority) {
    return (
      <span className={`priority ${ticket.priority.toLowerCase()}`}>
        {ticket.priority}
      </span>
    );
  }

  if (key === "status" && ticket.status) {
    const statusClass = ticket.status
      .toLowerCase()
      .replace(/\s+/g, "-");

    return (
      <span className={`ticket-status ${statusClass}`}>
        {ticket.status}
      </span>
    );
  }

  return ticket[key] ?? "";
}

async function getTicketsPage(filters, page) {
  const response = await api.get("/tickets", {
    params: {
      ...filters,
      page,
      limit: PAGE_SIZE,
    },
  });

  return response.data;
}

async function getTicketsForExport(filters) {
  const firstPage = await getTicketsPage(filters, 1);

  const tickets = [...firstPage.items];

  const totalPages = Math.ceil(firstPage.total / PAGE_SIZE);

  for (let page = 2; page <= totalPages; page += 1) {
    const result = await getTicketsPage(filters, page);
    tickets.push(...result.items);
  }

  const uniqueIds = new Set(tickets.map((ticket) => ticket.id));

  if (
    tickets.length !== firstPage.total ||
    uniqueIds.size !== tickets.length
  ) {
    throw new Error(
      "The ticket list changed during export. Please try again."
    );
  }

  return tickets;
}

async function downloadTicketsExcel(tickets) {
  const { default: ExcelJS } = await import("exceljs");

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Tickets");

  sheet.columns = TICKET_COLUMNS.map((column) => ({
    ...column,
    header:
      column.key === "created_at"
        ? "Created Date (IST)"
        : column.header,
  }));

  for (const ticket of tickets) {
    sheet.addRow({
      ...ticket,
      created_at: toExcelIndiaTime(ticket.created_at),
    });
  }

  sheet.getColumn("created_at").numFmt =
    "dd-mm-yyyy hh:mm:ss AM/PM";

  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: "frozen", ySplit: 1 }];

  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: {
      row: 1,
      column: TICKET_COLUMNS.length,
    },
  };

  const buffer = await workbook.xlsx.writeBuffer();

  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });

  const indiaDate = new Date(Date.now() + IST_OFFSET_MS)
    .toISOString()
    .slice(0, 10);

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = `RPPL-Tickets-${indiaDate}.xlsx`;

  document.body.appendChild(link);
  link.click();
  link.remove();

  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Tickets() {
  const [params] = useSearchParams();

  const status = params.get("status") || "";
  const category = params.get("category") || "";

  const [search, setSearch] = useState("");
  const [priority, setPriority] = useState("");
  const [departmentId, setDepartmentId] = useState("");

  const [departments, setDepartments] = useState([]);
  const [departmentError, setDepartmentError] = useState("");

  const [page, setPage] = useState(1);

  const [data, setData] = useState({
    items: [],
    total: 0,
  });

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const [exporting, setExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState("");

  const [selectedTicket, setSelectedTicket] = useState(null);

  const detailsDialog = useRef(null);

  const activeFilters = {
    status,
    category,
    priority,
    department_id: departmentId || undefined,
    search: search.trim(),
  };

  // Load departments
  useEffect(() => {
    let active = true;

    async function loadDepartments() {
      try {
        const response = await api.get("/departments");

        if (active) {
          setDepartments(response.data || []);
          setDepartmentError("");
        }
      } catch (err) {
        if (active) {
          setDepartmentError(errorMessage(err));
        }
      }
    }

    loadDepartments();

    return () => {
      active = false;
    };
  }, []);

  // Reset pagination when filters change
  useEffect(() => {
    setPage(1);
    setExportMessage("");
  }, [status, category, search, priority, departmentId]);

  // Fetch filtered tickets
  useEffect(() => {
    let active = true;

    const filters = {
      status,
      category,
      priority,
      department_id: departmentId || undefined,
      search: search.trim(),
    };

    const timeout = window.setTimeout(async () => {
      setLoading(true);

      try {
        const result = await getTicketsPage(filters, page);

        if (active) {
          setData(result);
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
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [status, category, search, priority, departmentId, page]);

  // Open ticket details
  useEffect(() => {
    const dialog = detailsDialog.current;

    if (selectedTicket && dialog && !dialog.open) {
      dialog.showModal();
    }
  }, [selectedTicket]);

  // Export filtered tickets
  async function handleExport() {
    if (exporting) return;

    setExporting(true);
    setExportMessage("");

    try {
      const tickets = await getTicketsForExport(activeFilters);

      if (tickets.length === 0) {
        setExportMessage(
          "No tickets match the selected filters."
        );
        return;
      }

      await downloadTicketsExcel(tickets);

      setExportMessage(
        `${tickets.length} tickets exported successfully.`
      );
    } catch (err) {
      setExportMessage(
        err.response
          ? errorMessage(err)
          : err.message || "Excel export failed. Please try again."
      );
    } finally {
      setExporting(false);
    }
  }

  // Clear manually selected filters
  function handleClearFilters() {
    setSearch("");
    setPriority("");
    setDepartmentId("");
    setPage(1);
    setExportMessage("");
  }

  const totalPages = Math.max(
    1,
    Math.ceil(data.total / PAGE_SIZE)
  );

  const selectedDepartment = departments.find(
    (department) => String(department.id) === departmentId
  );

  return (
    <div className="tickets-page">

      {/* PAGE HEADING */}
      <div className="page-heading">
        <div>
          <h1>{category || status || "All Tickets"}</h1>
          <p>Manage incoming departmental support requests</p>
        </div>
      </div>

      {/* FILTER PANEL */}
      <section
        className="glass panel tickets-filter-panel"
        aria-label="Ticket filters"
      >
        <div className="filter-bar tickets-filter-bar">

          {/* SEARCH */}
          <div className="search-box">
            <Search size={18} aria-hidden="true" />

            <input
              type="search"
              aria-label="Search tickets"
              placeholder="Search tickets..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          {/* STATUS */}
          <div className="tickets-status-filter">
            <input
              type="text"
              className="status-readonly"
              value={status || "All Statuses"}
              readOnly
              aria-label="Selected ticket status"
            />
          </div>

          {/* PRIORITY */}
          <div className="tickets-dropdown-filter">
            <select
              aria-label="Filter by priority"
              value={priority}
              onChange={(event) => setPriority(event.target.value)}
            >
              <option value="">All Priorities</option>

              {PRIORITIES.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </div>

          {/* DEPARTMENT */}
          <div className="tickets-dropdown-filter">
            <select
              aria-label="Filter by department"
              value={departmentId}
              onChange={(event) =>
                setDepartmentId(event.target.value)
              }
            >
              <option value="">All Departments</option>

              {departments.map((department) => (
                <option
                  key={department.id}
                  value={department.id}
                >
                  {department.name}
                </option>
              ))}
            </select>
          </div>

          {/* TOP-RIGHT ACTION BUTTONS */}
          <div className="tickets-filter-actions">

            {(search || priority || departmentId) && (
              <button
                type="button"
                className="tickets-clear-filter"
                onClick={handleClearFilters}
              >
                Clear Filters
              </button>
            )}

            <button
              type="button"
              className="tickets-export-btn"
              onClick={handleExport}
              disabled={exporting || loading}
              aria-busy={exporting}
            >
              <Download size={16} aria-hidden="true" />
              {exporting ? "Exporting..." : "Export Excel"}
            </button>

          </div>
        </div>

        {/* FILTER INFORMATION */}
        <div className="tickets-filter-info">
          <span>
            Selected Status: <strong>{status || "All Statuses"}</strong>
          </span>

          {category && (
            <span>
              Category: <strong>{category}</strong>
            </span>
          )}

          <span>
            Priority: <strong>{priority || "All Priorities"}</strong>
          </span>

          <span>
            Department:{" "}
            <strong>
              {selectedDepartment?.name || "All Departments"}
            </strong>
          </span>

          <span>
            Total Tickets: <strong>{data.total}</strong>
          </span>
        </div>

        {departmentError && (
          <p className="error" role="alert">
            Could not load departments: {departmentError}
          </p>
        )}

        {exportMessage && (
          <p role="status">{exportMessage}</p>
        )}
      </section>

      {/* TICKET RESULTS */}
      <section
        className="glass panel"
        aria-label="Ticket results"
      >
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}

        <div className="table-wrapper">
          <table>
            <thead>
              <tr>
                {TICKET_COLUMNS.map((column) => (
                  <th key={column.key} scope="col">
                    {column.header}
                  </th>
                ))}
                <th scope="col">Action</th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={TICKET_COLUMNS.length + 1}>
                    Loading tickets...
                  </td>
                </tr>
              ) : data.items.length > 0 ? (
                data.items.map((ticket) => (
                  <tr key={ticket.id}>
                    {TICKET_COLUMNS.map((column) => (
                      <td key={column.key}>
                        {ticketCell(ticket, column.key)}
                      </td>
                    ))}

                    <td>
                      <div className="pagination tickets-row-action">
                        <button
                          type="button"
                          aria-haspopup="dialog"
                          aria-label={`View details for ticket ${ticket.ticket_number}`}
                          onClick={() => setSelectedTicket(ticket)}
                        >
                          View Details
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={TICKET_COLUMNS.length + 1}>
                    No tickets found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* PAGINATION */}
        <div className="pagination tickets-pagination">
          <button
            type="button"
            disabled={page <= 1 || loading}
            onClick={() => setPage((current) => current - 1)}
          >
            Previous
          </button>

          <span>
            Page {page} of {totalPages}
          </span>

          <button
            type="button"
            disabled={page >= totalPages || loading}
            onClick={() => setPage((current) => current + 1)}
          >
            Next
          </button>
        </div>
      </section>

      {/* READ-ONLY TICKET DETAILS */}
      <dialog
        ref={detailsDialog}
        className="glass panel ticket-details-dialog"
        aria-labelledby="ticket-details-title"
        onClose={() => setSelectedTicket(null)}
      >
        {selectedTicket && (
          <>
            <div className="page-heading">
              <div>
                <h2 id="ticket-details-title">
                  Ticket {selectedTicket.ticket_number}
                </h2>
                <p>{selectedTicket.subject}</p>
              </div>
            </div>

            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Field</th>
                    <th scope="col">Details</th>
                  </tr>
                </thead>

                <tbody>
                  {TICKET_COLUMNS.map((column) => (
                    <tr key={column.key}>
                      <td>{column.header}</td>
                      <td>
                        {ticketCell(selectedTicket, column.key) ||
                          (column.key === "agent_name"
                            ? "Unassigned"
                            : "—")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pagination">
              <Link
                to={`/tickets/${selectedTicket.id}`}
                onClick={() => {
                  if (detailsDialog.current?.open) {
                    detailsDialog.current.close();
                  }
                }}
              >
                Open full ticket
              </Link>

              <form method="dialog">
                <button type="submit">Close</button>
              </form>
            </div>
          </>
        )}
      </dialog>
    </div>
  );
}
