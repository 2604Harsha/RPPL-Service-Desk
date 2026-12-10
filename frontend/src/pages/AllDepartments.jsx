import React from "react";
import DepartmentTickets from "./DepartmentTickets";
import useAdminData from "./useAdminData";

export default function AllDepartments() {
  const {
    departments,
    users,
    departmentError,
    userError,
    refresh,
    revision,
  } = useAdminData();

  const employeeCounts = new Map();

  for (const user of users ?? []) {
    const key = String(user.department_id);
    employeeCounts.set(key, (employeeCounts.get(key) ?? 0) + 1);
  }

  const activeCount = departments?.filter((department) => department.is_active).length;

  return (
    <div className="admin-dashboard">
      <div className="page-heading">
        <div>
          <h1>All Departments</h1>
          <p>Search tickets across RPPL or select a department.</p>
        </div>

        <button type="button" className="secondary-button" onClick={refresh}>
          Refresh
        </button>
      </div>

      {departmentError && (
        <p className="error" role="alert">{departmentError}</p>
      )}

      <DepartmentTickets departments={departments ?? []} revision={revision} />

      <section className="glass panel">
        <div className="section-heading">
          <h2>Department Directory</h2>

          {departments && (
            <small>
              {activeCount} active · {departments.length - activeCount} inactive
            </small>
          )}
        </div>

        {userError && <p className="error" role="alert">{userError}</p>}

        {departments === null && !departmentError && (
          <p role="status">Loading departments…</p>
        )}

        {departments?.length === 0 && <p>No departments are configured.</p>}

        {departments?.length > 0 && (
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Department</th>
                  <th>Code</th>
                  <th>Department Email</th>
                  <th>Employee Accounts</th>
                  <th>Status</th>
                </tr>
              </thead>

              <tbody>
                {departments.map((department) => (
                  <tr key={department.id}>
                    <td>{department.name}</td>
                    <td>{department.code || "—"}</td>
                    <td>{department.email || "—"}</td>
                    <td>
                      {users === null
                        ? "—"
                        : employeeCounts.get(String(department.id)) ?? 0}
                    </td>
                    <td>{department.is_active ? "Active" : "Inactive"}</td>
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