import React, { useState } from "react";
import api, { errorMessage } from "../api";

const profileStyles = `
  .employee-profile-page .employee-profile-panel {
    box-sizing: border-box;
    width: 100%;
    max-width: 960px;
    padding: clamp(18px, 3vw, 32px);
  }

  .employee-profile-page .employee-profile-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 20px 28px;
    align-items: start;
  }

  .employee-profile-page .employee-profile-field {
    display: flex;
    flex-direction: column;
    gap: 7px;
    min-width: 0;
  }

  .employee-profile-page .employee-profile-field > label {
    margin: 0;
    color: #27354a;
    font-size: 14px;
    font-weight: 600;
    line-height: 1.4;
  }

  .employee-profile-page .employee-profile-field > input {
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    height: 46px;
    margin: 0;
    padding: 10px 13px;
    border: 1px solid #879bb3;
    border-radius: 9px;
    background: #f4f7fc;
    color: #192942;
    font: inherit;
    color-scheme: light;
  }

  .employee-profile-page .employee-profile-field > input[readonly] {
    border-color: #c2ccda;
    background: #e8edf4;
    color: #37465b;
  }

  .employee-profile-page .employee-profile-field > input:focus-visible {
    outline: 2px solid #315d94;
    outline-offset: 2px;
  }

  .employee-profile-page .employee-profile-actions {
    display: flex;
    justify-content: flex-start;
    margin-top: 24px;
  }

  .employee-profile-page .employee-profile-actions button {
    width: auto;
    min-height: 42px;
    padding: 10px 22px;
  }

  @media (max-width: 680px) {
    .employee-profile-page .employee-profile-grid {
      grid-template-columns: minmax(0, 1fr);
      gap: 16px;
    }

    .employee-profile-page .employee-profile-actions button {
      width: 100%;
    }
  }
`;

function ReadOnlyField({ id, label, value }) {
  return (
    <div className="employee-profile-field">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="text" value={value || "—"} readOnly />
    </div>
  );
}

export default function EmployeeProfile({ user, onUserChange }) {
  const [fullName, setFullName] = useState(user.full_name || "");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function saveProfile(event) {
    event.preventDefault();
    if (saving) return;

    const name = fullName.trim();
    setMessage("");
    setError("");

    if (!name) {
      setError("Enter your full name.");
      return;
    }

    setSaving(true);

    try {
      const { data } = await api.patch("/employee/profile", {
        full_name: name,
      });

      onUserChange(data);
      setFullName(data.full_name);
      setMessage("Your profile has been updated.");
    } catch (err) {
      const detail = err.response?.data?.detail;

      setError(
        Array.isArray(detail)
          ? detail.map((entry) => entry.msg).join(" ")
          : errorMessage(err)
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="employee-profile-page">
      <style>{profileStyles}</style>

      <div className="page-heading">
        <h1>Profile Management</h1>
      </div>

      <form
        className="glass panel employee-profile-panel"
        onSubmit={saveProfile}
      >
        {message && <p className="notice" role="status">{message}</p>}
        {error && <p className="error" role="alert">{error}</p>}

        <div className="employee-profile-grid">
          <div className="employee-profile-field">
            <label htmlFor="employee-full-name">Full name</label>
            <input
              id="employee-full-name"
              name="full_name"
              type="text"
              autoComplete="name"
              value={fullName}
              onChange={(event) => {
                setFullName(event.target.value);
                setMessage("");
                setError("");
              }}
              maxLength={150}
              required
            />
          </div>

          <ReadOnlyField
            id="employee-id"
            label="Employee ID"
            value={user.employee_id}
          />

          <ReadOnlyField
            id="employee-email"
            label="Official email"
            value={user.email}
          />

          <ReadOnlyField
            id="employee-department"
            label="Department"
            value={user.department}
          />

          <ReadOnlyField
            id="employee-designation"
            label="Designation"
            value={user.designation}
          />

          <ReadOnlyField
            id="employee-role"
            label="Account role"
            value="Employee"
          />
        </div>

        <div className="employee-profile-actions">
          <button
            className="primary-button"
            type="submit"
            disabled={saving || fullName === user.full_name}
          >
            {saving ? "Saving..." : "Save Profile"}
          </button>
        </div>
      </form>
    </section>
  );
}