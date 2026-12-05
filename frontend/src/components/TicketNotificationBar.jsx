import React, {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { ArrowRight, Bell, X } from "lucide-react";

import api from "../api";
import "./TicketNotificationBar.css";

const RECENT_TICKET_LIMIT = 10;
const REFRESH_INTERVAL_MS = 15_000;

export default function TicketNotificationBar() {
  const [bellHost, setBellHost] = useState(null);
  const [isOpen, setIsOpen] = useState(false);
  const [tickets, setTickets] = useState(null);
  const [loadError, setLoadError] = useState("");

  const dialogRef = useRef(null);
  const dialogId = useId();
  const titleId = useId();

  // Place the notification bell beside the existing profile.
  useLayoutEffect(() => {
    const topbar = document.querySelector(".topbar");

    if (!topbar) return;

    const host = document.createElement("span");
    host.className = "rppl-bell-host";

    const profile = topbar.querySelector(".profile");

    if (profile) {
      profile.before(host);
    } else {
      topbar.appendChild(host);
    }

    setBellHost(host);

    return () => {
      host.remove();
    };
  }, []);

  // Fetch recent tickets when the drawer opens and refresh while it is open.
  useEffect(() => {
    if (!isOpen) return;

    const controller = new AbortController();
    let refreshTimer;

    async function loadTickets() {
      try {
        const { data } = await api.get("/tickets", {
          params: {
            page: 1,
            limit: RECENT_TICKET_LIMIT,
          },
          signal: controller.signal,
        });

        if (!Array.isArray(data?.items)) {
          throw new Error("Invalid ticket response");
        }

        if (!controller.signal.aborted) {
          setTickets(data.items);
          setLoadError("");
        }
      } catch {
        if (!controller.signal.aborted) {
          setLoadError(
            "Unable to refresh ticket notifications. Trying again shortly."
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          refreshTimer = window.setTimeout(
            loadTickets,
            REFRESH_INTERVAL_MS
          );
        }
      }
    }

    void loadTickets();

    return () => {
      controller.abort();
      window.clearTimeout(refreshTimer);
    };
  }, [isOpen]);

  function openNotifications() {
    const dialog = dialogRef.current;

    if (!dialog || dialog.open) return;

    setTickets(null);
    setLoadError("");
    dialog.showModal();
    setIsOpen(true);
  }

  function closeNotifications() {
    dialogRef.current?.close();
  }

  if (!bellHost) return null;

  return (
    <>
      {createPortal(
        <button
          type="button"
          className="rppl-bell-button"
          title="Ticket notifications"
          aria-label="Open ticket notifications"
          aria-haspopup="dialog"
          aria-controls={dialogId}
          aria-expanded={isOpen}
          onClick={openNotifications}
        >
          <Bell size={21} strokeWidth={1.8} aria-hidden="true" />
        </button>,
        bellHost
      )}

      <dialog
        ref={dialogRef}
        id={dialogId}
        className="rppl-ticket-drawer"
        aria-labelledby={titleId}
        onClose={() => setIsOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            closeNotifications();
          }
        }}
      >
        <div className="rppl-ticket-drawer-panel">
          <header className="rppl-ticket-drawer-heading">
            <div>
              <h2 id={titleId}>Ticket notifications</h2>
              <p>Recently raised tickets</p>
            </div>

            <button
              type="button"
              className="rppl-drawer-close"
              aria-label="Close ticket notifications"
              onClick={closeNotifications}
            >
              <X size={19} aria-hidden="true" />
            </button>
          </header>

          <div className="rppl-ticket-drawer-body">
            {loadError && (
              <p className="rppl-drawer-error" role="status">
                {loadError}
              </p>
            )}

            {tickets === null && !loadError && (
              <p className="rppl-drawer-message" role="status">
                Loading recent tickets…
              </p>
            )}

            {tickets?.length === 0 && (
              <p className="rppl-drawer-message">
                No tickets have been raised yet.
              </p>
            )}

            {tickets?.length > 0 && (
              <ul className="rppl-drawer-ticket-list">
                {tickets.map((ticket) => (
                  <li key={ticket.id}>
                    <Link
                      className="rppl-drawer-ticket-link"
                      to={`/tickets/${ticket.id}`}
                      onClick={closeNotifications}
                    >
                      <span className="rppl-drawer-ticket-number">
                        {ticket.ticket_number}
                      </span>

                      <strong className="rppl-drawer-ticket-subject">
                        {ticket.subject || "Ticket without a subject"}
                      </strong>

                      {(ticket.department || ticket.status) && (
                        <span className="rppl-drawer-ticket-meta">
                          {[ticket.department, ticket.status]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <footer className="rppl-ticket-drawer-footer">
            <Link to="/tickets" onClick={closeNotifications}>
              View all tickets
              <ArrowRight size={17} aria-hidden="true" />
            </Link>
          </footer>
        </div>
      </dialog>
    </>
  );
}

export { TicketNotificationBar as AdminTicketNotificationBar };