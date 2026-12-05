import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { RefreshCw } from "lucide-react";

import api from "../api";

const PAGE_SIZE = 20;

function resolutionAnswer(value) {
  if (value === true) return "Yes";
  if (value === false) return "No";
  return "—";
}

export default function FeedbackResults() {
  const [page, setPage] = useState(1);
  const [refreshCount, setRefreshCount] = useState(0);
  const [result, setResult] = useState(null);

  const requestKey = `${page}-${refreshCount}`;

  useEffect(() => {
    const controller = new AbortController();

    async function loadFeedback() {
      try {
        const { data } = await api.get("/feedback-results", {
          params: {
            page,
            limit: PAGE_SIZE,
          },
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        if (!Array.isArray(data?.items) || !(data.page_size > 0)) {
          throw new Error("The feedback API returned an unexpected response.");
        }

        const lastPage = Math.max(1, Math.ceil(data.total / data.page_size));

        if (page > lastPage) {
          setPage(lastPage);
          return;
        }

        setResult({ key: requestKey, data });
      } catch (error) {
        if (controller.signal.aborted) return;

        const status = error.response?.status;
        const detail = error.response?.data?.detail;

        let message = "Unable to load feedback. Check the backend and try again.";

        if (status === 404) {
          message = "The running backend could not find GET /api/feedback-results.";
        } else if (typeof detail === "string") {
          message = detail;
        } else if (error.message) {
          message = error.message;
        }

        setResult({ key: requestKey, error: message });
      }
    }

    loadFeedback();

    return () => controller.abort();
  }, [page, requestKey]);

  const current = result?.key === requestKey ? result : null;
  const data = current?.data;
  const loading = current === null;
  const totalPages = data
    ? Math.max(1, Math.ceil(data.total / data.page_size))
    : 1;

  return (
    <section className="feedback-results">
      <div className="page-heading">
        <h1>Ticket Feedback</h1>

        <button
          type="button"
          className="secondary-button"
          disabled={loading}
          onClick={() => setRefreshCount((value) => value + 1)}
        >
          <RefreshCw size={16} aria-hidden="true" />
          {loading ? "Loading…" : "Refresh"}
        </button>
      </div>

      {loading ? (
        <div className="glass panel" role="status">
          Loading employee feedback…
        </div>
      ) : current.error ? (
        <div className="glass panel" role="alert">
          {current.error}
        </div>
      ) : (
        <section className="glass panel">
          <div className="section-heading">
            <h3>
              {data.total} feedback {data.total === 1 ? "response" : "responses"}
            </h3>

            {data.average_rating != null && (
              <span>
                Average rating{" "}
                <strong>{Number(data.average_rating).toFixed(2)}/5</strong>
              </span>
            )}
          </div>

          {data.items.length === 0 ? (
            <p>
              No employee feedback has been submitted for the tickets
              visible to your account.
            </p>
          ) : (
            <>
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
                    {data.items.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <Link to={`/tickets/${item.ticket_id}`}>
                            {item.ticket_number}
                          </Link>
                        </td>

                        <td>{item.subject || "—"}</td>
                        <td>{item.rating == null ? "—" : `${item.rating}/5`}</td>
                        <td>{resolutionAnswer(item.issue_resolved)}</td>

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

              {totalPages > 1 && (
                <div className="pagination">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((value) => value - 1)}
                  >
                    Previous
                  </button>

                  <span>Page {page} of {totalPages}</span>

                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((value) => value + 1)}
                  >
                    Next
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      )}
    </section>
  );
}