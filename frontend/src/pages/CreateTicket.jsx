
import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import api, { errorMessage } from "../api";

export default function CreateTicket({ user }) {
  const navigate = useNavigate();

  const [departments, setDepartments] = useState(null);
  const [departmentId, setDepartmentId] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const busy = useRef(false);

  const selected = departments?.find(
    (item) => String(item.id) === departmentId
  );

  useEffect(() => {
    const controller = new AbortController();

    setError("");
    setDepartments(null);

    api.get("/ticket-options", {
      signal: controller.signal,
    })
      .then(({ data }) => {
        if (!controller.signal.aborted) {
          setDepartments(data);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(errorMessage(err));
        }
      });

    return () => controller.abort();
  }, [attempt]);

  async function submit(event) {
    event.preventDefault();

    if (busy.current) return;

    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));

    if (!departmentId) {
      setError("Please select a support department.");
      return;
    }

    if (!values.subject.trim() || !values.description.trim()) {
      setError("Enter a subject and description.");
      return;
    }

    busy.current = true;
    setSaving(true);
    setError("");

    try {
      const payload = {
        subject: values.subject.trim(),
        description: values.description.trim(),
        category: values.category,
        impact: values.impact,
        urgency: values.urgency,
        department_id: Number(departmentId),
      };

      await api.post("/tickets", payload);

      navigate("/employee/tickets", {
        replace: true,
        state: { ticketCreated: true },
      });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return (
    <section className="glass panel create-ticket-panel">
      <div className="create-ticket-heading">
        <div>
          <h1>Create Ticket</h1>
          <p>
            Submit a support request to the appropriate department.
          </p>
        </div>
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {!departments && (
        error ? (
          <button
            type="button"
            className="secondary-button"
            onClick={() => setAttempt((previous) => previous + 1)}
          >
            Retry loading departments
          </button>
        ) : (
          <p role="status">Loading departments...</p>
        )
      )}

      {departments?.length === 0 && (
        <p>No active departments are available. Contact your administrator.</p>
      )}

      {departments?.length > 0 && (
        <form className="create-ticket-form" onSubmit={submit}>
          <div className="create-ticket-grid">
            <label className="create-ticket-field">
              <span>Support Department *</span>

              <select
                value={departmentId}
                onChange={(event) => setDepartmentId(event.target.value)}
                required
              >
                <option value="">Select department</option>

                {departments.map((department) => (
                  <option key={department.id} value={department.id}>
                    {department.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="create-ticket-field">
              <span>Category *</span>

              <select
                key={departmentId}
                name="category"
                required
                disabled={!selected}
                defaultValue=""
              >
                <option value="">Select category</option>

                {selected?.categories?.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            </label>

            <label className="create-ticket-field">
              <span>Impact</span>

              <select name="impact" defaultValue="Medium">
                {["Low", "Medium", "High"].map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
            </label>

            <label className="create-ticket-field">
              <span>Urgency</span>

              <select name="urgency" defaultValue="Medium">
                {["Low", "Medium", "High"].map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
            </label>

            <label className="create-ticket-field full-width">
              <span>Subject *</span>

              <input
                type="text"
                name="subject"
                placeholder="Enter ticket subject"
                maxLength={500}
                required
              />
            </label>

            <label className="create-ticket-field full-width">
              <span>Description *</span>

              <textarea
                name="description"
                placeholder="Describe your issue in detail..."
                rows={6}
                maxLength={20000}
                required
              />
            </label>
          </div>

          <div className="create-ticket-actions">
            <button
              type="button"
              className="secondary-button"
              disabled={saving}
              onClick={() => navigate("/dashboard")}
            >
              Cancel
            </button>

            <button
              type="submit"
              className="primary-button"
              disabled={saving || !selected}
            >
              {saving ? "Submitting..." : "Submit Ticket"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
