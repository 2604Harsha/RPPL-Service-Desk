import React, { useState } from "react";
import api, { errorMessage } from "../api";
import useAdminData from "./useAdminData";

const INITIAL_FORM = {
  employee_id: "",
  full_name: "",
  email: "",
  department_id: "",
  designation: "",
  role: "agent",
};

const EMPLOYEE_FIELDS = [
  ["employee_id", "Employee ID", "text"],
  ["full_name", "Employee Name", "text"],
  ["email", "Official Email", "email"],
  ["designation", "Designation", "text"],
];

export default function UserManagement() {
  const {
    departments,
    users,
    departmentError,
    userError,
    refresh,
  } = useAdminData();

  const [form, setForm] = useState(INITIAL_FORM);
  const [saving, setSaving] = useState(false);
  const [formMessage, setFormMessage] = useState("");
  const [formError, setFormError] = useState("");

  const activeDepartments = (departments ?? []).filter(
    (department) => department.is_active
  );

  function change(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  }

  async function createUser(event) {
    event.preventDefault();
    if (saving) return;

    setSaving(true);
    setFormError("");
    setFormMessage("");

    try {
      const { data } = await api.post("/admin/users", {
        ...form,
        department_id: Number(form.department_id),
      });

      setFormMessage(data.message || "Employee account created.");
      setForm(INITIAL_FORM);
      refresh();
    } catch (error) {
      setFormError(errorMessage(error) || "Unable to create employee account.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="admin-dashboard">
      <div className="page-heading">
        <div>
          <h1>User Management</h1>
          <p>Create employee accounts and review their activation status.</p>
        </div>

        <button type="button" className="secondary-button" onClick={refresh}>
          Refresh
        </button>
      </div>

      <form className="glass panel" onSubmit={createUser}>
        <h2>Create Employee Account</h2>

        {departmentError && (
          <p className="error" role="alert">{departmentError}</p>
        )}
        {formMessage && <p className="notice" role="status">{formMessage}</p>}
        {formError && <p className="error" role="alert">{formError}</p>}

        <div className="form-grid">
          {EMPLOYEE_FIELDS.map(([name, label, type]) => (
            <div key={name}>
              <label htmlFor={`admin-${name}`}>{label}</label>
              <input
                id={`admin-${name}`}
                name={name}
                type={type}
                value={form[name]}
                onChange={change}
                required
              />
            </div>
          ))}

          <div>
            <label htmlFor="admin-department">Department</label>
            <select
              id="admin-department"
              name="department_id"
              value={form.department_id}
              onChange={change}
              required
            >
              <option value="">Select Department</option>

              {activeDepartments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name}
                </option>
              ))}
            </select>

            {departments && activeDepartments.length === 0 && (
              <small>An active department is required to create an account.</small>
            )}
          </div>

          <div>
            <label htmlFor="admin-role">Role</label>
            <select
              id="admin-role"
              name="role"
              value={form.role}
              onChange={change}
            >
              <option value="employee">Employee</option>
              <option value="agent">Support Agent</option>
              <option value="manager">Department Manager</option>
            </select>
          </div>
        </div>

        <button
          type="submit"
          className="primary-button"
          disabled={saving || activeDepartments.length === 0}
        >
          {saving ? "Creating Account…" : "Create Account & Send Activation Email"}
        </button>
      </form>

      <section className="glass panel">
        <div className="section-heading">
          <h2>Employee Accounts</h2>
          {users && <small>{users.length} accounts</small>}
        </div>

        {userError && <p className="error" role="alert">{userError}</p>}
        {users === null && !userError && (
          <p role="status">Loading employee accounts…</p>
        )}
        {users?.length === 0 && <p>No employee accounts found.</p>}

        {users?.length > 0 && (
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Employee ID</th>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Department</th>
                  <th>Role</th>
                  <th>Status</th>
                </tr>
              </thead>

              <tbody>
                {users.map((user) => (
                  <tr key={user.id}>
                    <td>{user.employee_id}</td>
                    <td>{user.full_name}</td>
                    <td>{user.email}</td>
                    <td>{user.department || "—"}</td>
                    <td>{user.role}</td>
                    <td>{user.is_active ? "Active" : "Pending Activation"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}