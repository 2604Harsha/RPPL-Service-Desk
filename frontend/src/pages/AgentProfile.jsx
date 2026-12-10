
import React, { useState } from "react";
import { UserCircle, Save, ShieldCheck } from "lucide-react";
import api, { errorMessage } from "../api";

export default function AgentProfile({ user, onUserUpdate }) {
  const [form, setForm] = useState({
    full_name: user?.full_name || "",
    designation: user?.designation || "",
  });

  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function handleChange(event) {
    setForm({
      ...form,
      [event.target.name]: event.target.value,
    });
  }

  async function handleSubmit(event) {
    event.preventDefault();

    setSaving(true);
    setMessage("");
    setError("");

    try {
      const response = await api.patch("/profile", form);

      onUserUpdate(response.data.user);

      setMessage("Your profile has been updated successfully.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="agent-dashboard">
      <div className="page-heading">
        <div>
          <h1>Profile Management</h1>
          <p>View and manage your agent account information.</p>
        </div>
      </div>

      <div className="agent-profile-layout">
        <section className="agent-panel agent-profile-card">
          <div className="agent-profile-avatar">
            <UserCircle size={58} />
          </div>

          <h2>{user?.full_name}</h2>
          <p>{user?.designation || "Service Desk Agent"}</p>

          <span className="agent-account-status">
            <ShieldCheck size={15} />
            Active Account
          </span>
        </section>

        <section className="agent-panel">
          <h3>Personal Information</h3>
          <p>Update the editable details of your profile.</p>

          {message && (
            <div className="agent-success">{message}</div>
          )}

          {error && (
            <div className="error">{error}</div>
          )}

          <form onSubmit={handleSubmit} className="agent-profile-form">
            <label>
              Full Name
              <input
                name="full_name"
                value={form.full_name}
                onChange={handleChange}
                maxLength={150}
                required
              />
            </label>

            <label>
              Designation
              <input
                name="designation"
                value={form.designation}
                onChange={handleChange}
                maxLength={100}
              />
            </label>

            <label>
              Employee ID
              <input value={user?.employee_id || ""} disabled />
            </label>

            <label>
              Email Address
              <input value={user?.email || ""} disabled />
            </label>

            <label>
              Department
              <input value={user?.department || ""} disabled />
            </label>

            <label>
              Account Role
              <input value={user?.role || ""} disabled />
            </label>

            <button type="submit" disabled={saving}>
              <Save size={17} />
              {saving ? "Saving..." : "Save Changes"}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
