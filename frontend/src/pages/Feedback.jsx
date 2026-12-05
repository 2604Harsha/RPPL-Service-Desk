import React, { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Building2, CheckCircle, Send } from "lucide-react";

import api from "../api";

const RATINGS = [
  { value: 1, label: "Poor" },
  { value: 2, label: "Fair" },
  { value: 3, label: "Good" },
  { value: 4, label: "Very good" },
  { value: 5, label: "Excellent" },
];

function feedbackError(error, fallback) {
  const detail = error.response?.data?.detail;

  if (typeof detail === "string") return detail;

  if (Array.isArray(detail)) {
    return detail.map((item) => item.msg).filter(Boolean).join(" ") || fallback;
  }

  return fallback;
}

function RequesterFeedback({ token }) {
  const [ticket, setTicket] = useState(null);
  const [loading, setLoading] = useState(Boolean(token));
  const [loadError, setLoadError] = useState("");
  const [reloadCount, setReloadCount] = useState(0);

  const [answer, setAnswer] = useState("");
  const [rating, setRating] = useState("");
  const [comments, setComments] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [finalStatus, setFinalStatus] = useState("");
  const submitInProgress = useRef(false);

  useEffect(() => {
    if (!token) return;

    const controller = new AbortController();

    async function loadTicket() {
      setLoading(true);
      setLoadError("");

      try {
        const { data } = await api.get("/feedback", {
          params: { token },
          signal: controller.signal,
        });

        if (!controller.signal.aborted) {
          setTicket(data);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setLoadError(
            feedbackError(error, "Unable to load your ticket. Please try again.")
          );
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    loadTicket();

    return () => controller.abort();
  }, [token, reloadCount]);

  async function submitFeedback(event) {
    event.preventDefault();

    if (submitInProgress.current || !ticket) return;

    if (!answer || !rating) {
      setSubmitError("Please select a resolution answer and a rating.");
      return;
    }

    submitInProgress.current = true;
    setSubmitting(true);
    setSubmitError("");

    try {
      const { data } = await api.post("/feedback", {
        token,
        issue_resolved: answer === "yes",
        rating: Number(rating),
        comments: comments.trim(),
      });

      setFinalStatus(data.status);
    } catch (error) {
      setSubmitError(
        feedbackError(
          error,
          "Unable to confirm your submission. Check your connection and try again."
        )
      );
    } finally {
      submitInProgress.current = false;
      setSubmitting(false);
    }
  }

  if (!token) {
    return (
      <>
        <h1>Open your feedback link</h1>
        <p>
          Open the feedback link in your RPPL Service Desk resolution email
          so we can find your ticket.
        </p>
      </>
    );
  }

  if (loading) {
    return <p role="status">Loading your ticket…</p>;
  }

  if (loadError) {
    return (
      <>
        <h1>Feedback link unavailable</h1>
        <p role="alert">{loadError}</p>
        <p>
          If your ticket was resolved more than once, open the link in the
          most recent resolution email.
        </p>

        <button
          type="button"
          className="secondary-button"
          onClick={() => setReloadCount((count) => count + 1)}
        >
          Try again
        </button>
      </>
    );
  }

  if (finalStatus) {
    return (
      <div role="status">
        <CheckCircle size={32} aria-hidden="true" />
        <h1>Thank you for your feedback</h1>

        <p>
          Ticket <strong>{ticket.ticket_number}</strong> is now{" "}
          <strong>{finalStatus}</strong>.
        </p>

        <p>
          {finalStatus === "Reopened"
            ? "Your support team can review your comments and continue working on the issue."
            : "Your confirmation and rating have been recorded."}
        </p>
      </div>
    );
  }

  if (!ticket) return null;

  return (
    <>
      <h1>Ticket resolution feedback</h1>

      <div className="requester-ticket">
        <small>Ticket ID</small>
        <strong>{ticket.ticket_number}</strong>
        <p>{ticket.subject}</p>
      </div>

      <form onSubmit={submitFeedback}>
        <fieldset disabled={submitting}>
          <legend>Has your issue been resolved?</legend>

          <label className="requester-choice">
            <input
              type="radio"
              name="issue-resolved"
              value="yes"
              checked={answer === "yes"}
              onChange={(event) => setAnswer(event.target.value)}
              required
            />
            <span>Yes, close my ticket</span>
          </label>

          <label className="requester-choice">
            <input
              type="radio"
              name="issue-resolved"
              value="no"
              checked={answer === "no"}
              onChange={(event) => setAnswer(event.target.value)}
              required
            />
            <span>No, reopen my ticket</span>
          </label>
        </fieldset>

        <label htmlFor="feedback-rating">How was your support experience?</label>
        <select
          id="feedback-rating"
          value={rating}
          onChange={(event) => setRating(event.target.value)}
          disabled={submitting}
          required
        >
          <option value="">Select a rating</option>
          {RATINGS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.value} / 5 — {item.label}
            </option>
          ))}
        </select>

        <label htmlFor="feedback-comments">Comments (optional)</label>
        <textarea
          id="feedback-comments"
          rows={4}
          value={comments}
          onChange={(event) => setComments(event.target.value)}
          disabled={submitting}
          placeholder={
            answer === "no"
              ? "What problem are you still experiencing?"
              : "What went well, or what could we improve?"
          }
        />

        {submitError && <p role="alert">{submitError}</p>}

        <button
          type="submit"
          className="primary-button"
          disabled={submitting}
        >
          <Send size={16} aria-hidden="true" />
          {submitting ? "Submitting…" : "Submit feedback"}
        </button>
      </form>
    </>
  );
}

export default function Feedback() {
  const [params] = useSearchParams();
  const token = params.get("token") || "";

  return (
    <main className="requester-feedback">
      <section className="glass panel requester-feedback-card">
        <div className="requester-feedback-brand">
          <Building2 size={24} aria-hidden="true" />
          <strong>RPPL Service Desk</strong>
        </div>

        <RequesterFeedback key={token} token={token} />
      </section>
    </main>
  );
}