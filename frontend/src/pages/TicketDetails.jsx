import React, {
  useState,
  useEffect
} from "react";

import {
  useParams,
  Link
} from "react-router-dom";

import api, { errorMessage } from "../api";


const IT_CATEGORIES = [
  "Unclassified",
  "Hardware Support",
  "Network & Wi-Fi",
  "Software Support",
  "Outlook & Email",
  "Access & Password",
  "IT Assets",
  "System Errors"
];


const HR_CATEGORIES = [
  "Unclassified",
  "Onboarding",
  "Attendance",
  "Leave Requests",
  "Payroll & Payslips",
  "HR Letters",
  "Employee Master",
  "Exit Clearance"
];


const TRANSITIONS = {
  "New": ["Assigned", "In Progress"],

  "Assigned": [
    "In Progress",
    "Pending User",
    "On Hold"
  ],

  "In Progress": [
    "Pending User",
    "On Hold",
    "Resolved"
  ],

  "Pending User": ["In Progress"],

  "On Hold": ["In Progress"],

  "Resolved": ["Reopened"],

  "Reopened": ["Assigned", "In Progress"],

  "Closed": []
};


export default function TicketDetails({ user }) {

  const { id } = useParams();

  const [ticket, setTicket] = useState(null);

  const [agents, setAgents] = useState([]);

  const [departments, setDepartments] = useState([]);

  const [routeDepartment, setRouteDepartment] =
    useState("");

  const [form, setForm] = useState({});

  const [message, setMessage] = useState("");

  const [saving, setSaving] = useState(false);


  async function loadTicket() {

    try {

      const [ticketRes, agentsRes, departmentRes] =
        await Promise.all([

          api.get(`/tickets/${id}`),

          api.get("/agents"),

          api.get("/departments")

        ]);

      const t = ticketRes.data;

      setTicket(t);

      setAgents(agentsRes.data);

      setDepartments(departmentRes.data);

      setForm({
        category: t.category,
        subcategory: t.subcategory || "",
        impact: t.impact,
        urgency: t.urgency,
        status: t.status,
        assigned_to: t.assigned_to || "",
        project_name: t.project_name || "",
        site_location: t.site_location || "",
        asset_id: t.asset_id || "",
        device_type: t.device_type || "",
        operating_system: t.operating_system || "",
        payroll_month: t.payroll_month || "",
        from_date: t.from_date || "",
        to_date: t.to_date || "",
        resolution_notes: t.resolution_notes || ""
      });

    } catch (error) {

      setMessage(errorMessage(error));
    }
  }


  useEffect(() => {
    loadTicket();
  }, [id]);


  function change(e) {

    setForm(previous => ({
      ...previous,
      [e.target.name]: e.target.value
    }));
  }


  async function save(e) {

    e.preventDefault();

    setSaving(true);

    setMessage("");

    try {

      await api.patch(`/tickets/${id}`, {

        ...form,

        assigned_to: form.assigned_to
          ? Number(form.assigned_to)
          : null

      });

      setMessage(

        form.status === "Resolved" &&
        ticket.status !== "Resolved"

          ? "Ticket resolved. Resolution and feedback email queued."

          : "Ticket updated successfully."

      );

      await loadTicket();

    } catch (error) {

      setMessage(errorMessage(error));

    } finally {
      setSaving(false);
    }
  }


  async function updateAgentStatus(nextStatus) {
    if (!ticket || saving || nextStatus === ticket.status) return;

    setSaving(true);
    setMessage("");

    try {
      await api.patch(`/tickets/${id}/status`, {
        status: nextStatus
      });

      setMessage("Ticket status updated successfully.");
      await loadTicket();
    } catch (error) {
      setMessage(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }


  async function routeTicket() {

    try {

      await api.patch(
        `/tickets/${id}/route`,
        null,

        {
          params: {
            department_id: routeDepartment
          }
        }
      );

      await loadTicket();

      setMessage("Ticket assigned to department.");

    } catch (error) {

      setMessage(errorMessage(error));
    }
  }


  if (!ticket) {

    return (
      <div className="glass panel">
        {message || "Loading ticket..."}
      </div>
    );
  }


  const isAgent = user?.role === "agent";
  const isHR = ticket.department === "Human Resources";

  const categories = isHR
    ? HR_CATEGORIES
    : IT_CATEGORIES;


  const fields = [
    ["Ticket ID", ticket.ticket_number],
    ["Employee ID", ticket.employee_id],
    ["Requester", ticket.requester_name],
    ["Requester Email", ticket.requester_email],
    ["Employee Department", ticket.employee_department],
    ["Support Department", ticket.department],
    ["Source", ticket.source],
    ["Priority", ticket.priority],
    ["Status", ticket.status],
    [
      "Created At",
      new Date(ticket.created_at).toLocaleString()
    ],
    [
      "SLA Deadline",
      ticket.sla_deadline
        ? new Date(ticket.sla_deadline).toLocaleString()
        : "-"
    ],
    [
      "Resolved At",
      ticket.resolved_at
        ? new Date(ticket.resolved_at).toLocaleString()
        : "-"
    ]
  ];


  return (
    <div>

      <div className="page-heading">

        <div>
          <Link to={isAgent ? "/tickets?scope=assigned" : "/tickets"}>
            {isAgent ? "Back to My Tickets" : "Back to Tickets"}
          </Link>

          <h1>{ticket.subject}</h1>

          <p>{ticket.ticket_number}</p>
        </div>

        <span className="status">
          {ticket.status}
        </span>

      </div>

      {message && (
        <div className="notice">{message}</div>
      )}

      <div className="glass panel">

        <h3>Ticket Information</h3>

        <div className="details-grid">

          {fields.map(([label, value]) => (

            <div key={label}>

              <small>{label}</small>

              <strong>{value || "-"}</strong>

            </div>

          ))}

        </div>

      </div>

      <div className="glass panel">

        <h3>Original Email</h3>

        <p>From: {ticket.requester_email}</p>

        <p>Subject: {ticket.subject}</p>

        <div className="email-body">
          {ticket.description}
        </div>

      </div>

      {isAgent && (
        <div className="glass panel">
          <h3>Update Ticket Status</h3>
          <p>
            Ticket information is read-only. You can update only the
            status of tickets assigned to you.
          </p>

          <div className="form-grid">
            <div>
              <label htmlFor="agent-ticket-status">Ticket Status</label>
              <select
                id="agent-ticket-status"
                value={ticket.status}
                disabled={saving || ticket.status === "Closed"}
                onChange={(e) => updateAgentStatus(e.target.value)}
              >
                <option value={ticket.status}>{ticket.status}</option>
                {(TRANSITIONS[ticket.status] || []).map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {ticket.status === "Closed" && (
            <p>This ticket is closed and cannot be changed.</p>
          )}
        </div>
      )}

      {!isAgent && !ticket.department_id &&
        user.role === "admin" && (

          <div className="glass panel">

            <h3>Manual Department Routing</h3>

            <select
              value={routeDepartment}
              onChange={
                e => setRouteDepartment(e.target.value)
              }
            >

              <option value="">
                Select Department
              </option>

              {departments.map(department => (

                <option
                  key={department.id}
                  value={department.id}
                >
                  {department.name}
                </option>

              ))}

            </select>

            <button
              className="primary-button"
              disabled={!routeDepartment}
              onClick={routeTicket}
            >
              Assign Department
            </button>

          </div>

      )}

      {!isAgent && ticket.department_id &&
        ticket.status !== "Closed" && (

          <form
            className="glass panel"
            onSubmit={save}
          >

            <h3>Ticket Processing</h3>

            <div className="form-grid">

              <div>
                <label>Category</label>

                <select
                  name="category"
                  value={form.category}
                  onChange={change}
                >

                  {categories.map(category => (

                    <option key={category}>
                      {category}
                    </option>

                  ))}

                </select>
              </div>

              <div>
                <label>Subcategory</label>

                <input
                  name="subcategory"
                  value={form.subcategory}
                  onChange={change}
                />
              </div>

              <div>
                <label>Assign Agent</label>

                <select
                  name="assigned_to"
                  value={form.assigned_to}
                  onChange={change}
                >

                  <option value="">Unassigned</option>

                  {agents.filter(
                    agent =>
                      agent.department_id ===
                      ticket.department_id
                  ).map(agent => (

                    <option
                      key={agent.id}
                      value={agent.id}
                    >
                      {agent.full_name}
                    </option>

                  ))}

                </select>
              </div>

              <div>
                <label>Ticket Status</label>

                <select
                  name="status"
                  value={form.status}
                  onChange={change}
                >

                  {[
                    ticket.status,
                    ...(TRANSITIONS[ticket.status] || [])
                  ].map(status => (

                    <option key={status}>
                      {status}
                    </option>

                  ))}

                </select>
              </div>

              {["impact", "urgency"].map(field => (

                <div key={field}>

                  <label>{field.toUpperCase()}</label>

                  <select
                    name={field}
                    value={form[field]}
                    onChange={change}
                  >

                    {["Low", "Medium", "High"].map(v => (

                      <option key={v}>{v}</option>

                    ))}

                  </select>

                </div>

              ))}

              <div>
                <label>Project Name</label>

                <input
                  name="project_name"
                  value={form.project_name}
                  onChange={change}
                />
              </div>

              <div>
                <label>Site Location</label>

                <input
                  name="site_location"
                  value={form.site_location}
                  onChange={change}
                />
              </div>

              {!isHR ? (

                <>
                  <div>
                    <label>Asset ID</label>

                    <input
                      name="asset_id"
                      value={form.asset_id}
                      onChange={change}
                    />
                  </div>

                  <div>
                    <label>Device Type</label>

                    <select
                      name="device_type"
                      value={form.device_type}
                      onChange={change}
                    >

                      <option value="">Select Device</option>

                      {[
                        "Laptop",
                        "Desktop",
                        "Printer",
                        "Mobile",
                        "Network Device",
                        "Other"
                      ].map(device => (

                        <option key={device}>{device}</option>

                      ))}

                    </select>
                  </div>

                  <div>
                    <label>Operating System</label>

                    <input
                      name="operating_system"
                      value={form.operating_system}
                      onChange={change}
                    />
                  </div>
                </>

              ) : (

                <>
                  <div>
                    <label>Payroll Month</label>

                    <input
                      type="month"
                      name="payroll_month"
                      value={form.payroll_month}
                      onChange={change}
                    />
                  </div>

                  <div>
                    <label>From Date</label>

                    <input
                      type="date"
                      name="from_date"
                      value={form.from_date}
                      onChange={change}
                    />
                  </div>

                  <div>
                    <label>To Date</label>

                    <input
                      type="date"
                      name="to_date"
                      value={form.to_date}
                      onChange={change}
                    />
                  </div>
                </>

              )}

            </div>

            <label>Resolution Notes</label>

            <textarea
              name="resolution_notes"
              value={form.resolution_notes}
              onChange={change}
              rows={5}
              required={form.status === "Resolved"}
              placeholder="Describe the issue and resolution..."
            />

            <button
              className="primary-button"
              disabled={saving}
            >
              {
                saving
                  ? "Saving..."
                  : form.status === "Resolved"
                    ? "Save Resolution & Send Email"
                    : "Update Ticket"
              }
            </button>

          </form>

      )}

      <div className="glass panel">

        <h3>Ticket Activity History</h3>

        {(ticket.history || []).map(history => (

          <div
            className="timeline-item"
            key={history.id}
          >

            <strong>
              {history.old_status || "Email Received"}
              {" → "}
              {history.new_status}
            </strong>

            <p>{history.remarks}</p>

            <small>
              {
                new Date(
                  history.created_at
                ).toLocaleString()
              }
            </small>

          </div>

        ))}

      </div>

      <div className="glass panel">

        <h3>Employee Feedback</h3>

        {(!ticket.feedback || ticket.feedback.length === 0) && (
          <p>Feedback not received yet.</p>
        )}

        {(ticket.feedback || []).map(feedback => (

          <div
            key={feedback.id}
            className="timeline-item"
          >

            <div className="stars">
              {"★".repeat(feedback.rating)}
              {"☆".repeat(5 - feedback.rating)}
            </div>

            <p>
              Issue resolved:
              {feedback.issue_resolved ? " Yes" : " No"}
            </p>

            <p>{feedback.comments}</p>

          </div>

        ))}

      </div>

    </div>
  );
}