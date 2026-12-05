import React, { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Download, Search } from "lucide-react";
import api, { errorMessage } from "../api";

const PAGE_SIZE = 20;
const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

const STATUSES = [
  "New",
  "Assigned",
  "In Progress",
  "Pending User",
  "On Hold",
  "Resolved",
  "Closed",
  "Reopened",
];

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

function formatCreatedDate(value) {
  if (!value) return "—";

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

function toExcelIndiaTime(value) {
  if (!value) return null;

  // Accept ISO timestamps and PostgreSQL timestamps with a space separator.
  let timestamp = String(value).trim().replace(" ", "T");

  // PostgreSQL can return a whole-hour offset such as +00.
  if (/T.*[+-]\d{2}$/.test(timestamp)) {
    timestamp += ":00";
  }

  // Treat timezone-free backend timestamps as UTC.
  if (!/(?:Z|[+-]\d{2}:?\d{2})$/i.test(timestamp)) {
    timestamp += "Z";
  }

  const instant = Date.parse(timestamp);
  if (Number.isNaN(instant)) return null;

  // Excel stores wall-clock time without a timezone. Shift the instant
  // so the date and time written into the cell are the Indian local values.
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

  sheet.getColumn("created_at").numFmt = "dd-mm-yyyy hh:mm:ss AM/PM";
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: "frozen", ySplit: 1 }];

  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: TICKET_COLUMNS.length },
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
  const [params, setParams] = useSearchParams();

  const status = params.get("status") || "";
  const category = params.get("category") || "";

  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], total: 0 });
  const [error, setError] = useState("");

  const [exporting, setExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState("");

  const [selectedTicket, setSelectedTicket] = useState(null);
  const detailsDialog = useRef(null);

  useEffect(() => {
    setPage(1);
    setExportMessage("");
  }, [status, category, search]);

  useEffect(() => {
    let active = true;

    const timeout = setTimeout(async () => {
      try {
        const result = await getTicketsPage(
          { status, category, search },
          page
        );

        if (active) {
          setData(result);
          setError("");
        }
      } catch (err) {
        if (active) {
          setError(errorMessage(err));
        }
      }
    }, 250);

    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [status, category, search, page]);

  useEffect(() => {
    const dialog = detailsDialog.current;

    if (selectedTicket && dialog && !dialog.open) {
      dialog.showModal();
    }
  }, [selectedTicket]);

  function handleStatusFilter(event) {
    const nextParams = new URLSearchParams(params);
    const nextStatus = event.target.value;

    if (nextStatus) {
      nextParams.set("status", nextStatus);
    } else {
      nextParams.delete("status");
    }

    setParams(nextParams);
  }

  async function handleExport() {
    if (exporting) return;

    setExporting(true);
    setExportMessage("");

    try {
      const tickets = await getTicketsForExport({
        status,
        category,
        search,
      });

      if (tickets.length === 0) {
        setExportMessage("No tickets match the selected filters.");
        return;
      }

      await downloadTicketsExcel(tickets);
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

  const totalPages = Math.max(1, Math.ceil(data.total / PAGE_SIZE));

  return (
    <div>
      <div className="page-heading">
        <div>
          <h1>{category || status || "All Tickets"}</h1>
          <p>Manage incoming departmental support requests</p>
        </div>
      </div>

      <section
        className="glass panel tickets-filter-panel"
        aria-label="Ticket filters"
      >
        <div className="filter-bar tickets-filter-bar">
          <div className="search-box">
            <Search size={18} aria-hidden="true" />

            <input
              aria-label="Search tickets"
              placeholder="Search tickets..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          <select
            aria-label="Filter by ticket status"
            value={status}
            onChange={handleStatusFilter}
          >
            <option value="">All Statuses</option>

            {STATUSES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>

          <div className="pagination tickets-export-action">
            <button
              type="button"
              onClick={handleExport}
              disabled={exporting}
              aria-busy={exporting}
            >
              <Download size={16} aria-hidden="true" />
              {exporting ? "Exporting…" : "Export Excel"}
            </button>
          </div>
        </div>

        {exportMessage && <p role="status">{exportMessage}</p>}
      </section>

      <section className="glass panel" aria-label="Ticket results">
        {error && <div className="error">{error}</div>}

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
              {data.items.map((ticket) => (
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
              ))}

              {data.items.length === 0 && (
                <tr>
                  <td colSpan={TICKET_COLUMNS.length + 1}>
                    No tickets found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="pagination">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((current) => current - 1)}
          >
            Previous
          </button>

          <span>
            Page {page} of {totalPages}
          </span>

          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((current) => current + 1)}
          >
            Next
          </button>
        </div>
      </section>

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
                          (column.key === "agent_name" ? "Unassigned" : "—")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pagination">
              <Link to={`/tickets/${selectedTicket.id}`}>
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