import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api, { errorMessage } from "../api";

const PAGE_SIZE = 20;

export default function DepartmentTickets({ departments, revision }) {
  const [search, setSearch] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    setResult(null);
    setError("");

    async function loadTickets() {
      try {
        const { data } = await api.get("/tickets", {
          params: {
            page,
            limit: PAGE_SIZE,
            search: search.trim() || undefined,
            department_id: departmentId || undefined,
          },
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        const lastPage = Math.max(1, Math.ceil(data.total / PAGE_SIZE));

        if (page > lastPage) {
          setPage(lastPage);
        } else {
          setResult(data);
        }
      } catch (requestError) {
        if (!controller.signal.aborted) {
          setError(errorMessage(requestError) || "Unable to load tickets.");
        }
      }
    }

    const timer = setTimeout(loadTickets, 200);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [search, departmentId, page, revision]);

  const totalPages = Math.max(1, Math.ceil((result?.total ?? 0) / PAGE_SIZE));

  return (
    <>
      <section className="glass panel">
        <h2>Search Department Tickets</h2>

        <div className="form-grid">
          <div>
            <label htmlFor="admin-ticket-search">Search tickets</label>
            <input
              id="admin-ticket-search"
              type="search"
              placeholder="Ticket ID, subject or requester email"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
            />
          </div>

          <div>
            <label htmlFor="admin-ticket-department">Department</label>
            <select
              id="admin-ticket-department"
              value={departmentId}
              onChange={(event) => {
                setDepartmentId(event.target.value);
                setPage(1);
              }}
            >
              <option value="">All Departments</option>

              {departments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      <section className="glass panel">
        <div className="section-heading">
          <h2>Department Tickets</h2>
          {result && <small>{result.total} tickets</small>}
        </div>

        {error && <p className="error" role="alert">{error}</p>}
        {!result && !error && <p role="status">Loading tickets…</p>}
        {result?.total === 0 && <p>No tickets match your filters.</p>}

        {result?.total > 0 && (
          <>
            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>Ticket ID</th>
                    <th>Subject</th>
                    <th>Department</th>
                    <th>Requester Email</th>
                    <th>Status</th>
                  </tr>
                </thead>

                <tbody>
                  {result.items.map((ticket) => (
                    <tr key={ticket.id}>
                      <td>
                        <Link to={`/tickets/${ticket.id}`}>
                          {ticket.ticket_number}
                        </Link>
                      </td>
                      <td>{ticket.subject}</td>
                      <td>{ticket.department || "Manual Triage"}</td>
                      <td>{ticket.requester_email}</td>
                      <td>{ticket.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="section-heading">
              <button
                type="button"
                className="secondary-button"
                disabled={page === 1}
                onClick={() => setPage((current) => current - 1)}
              >
                Previous
              </button>

              <span>Page {page} of {totalPages}</span>

              <button
                type="button"
                className="secondary-button"
                disabled={page >= totalPages}
                onClick={() => setPage((current) => current + 1)}
              >
                Next
              </button>
            </div>
          </>
        )}
      </section>
    </>
  );
}