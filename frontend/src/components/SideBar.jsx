import React, { useEffect, useId, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  Archive,
  BarChart3,
  Building2,
  CalendarDays,
  CheckCircle,
  ChevronDown,
  Clock,
  FileText,
  Folder,
  Gauge,
  LayoutDashboard,
  LogOut,
  Mail,
  MessageSquare,
  Ticket,
  Users,
} from "lucide-react";

const IT_SERVICES = [
  "Hardware Support",
  "Network & Wi-Fi",
  "Software Support",
  "Outlook & Email",
  "Access & Password",
  "IT Assets",
  "System Errors",
];

const HR_SERVICES = [
  "Onboarding",
  "Attendance",
  "Leave Requests",
  "Payroll & Payslips",
  "HR Letters",
  "Employee Master",
  "Exit Clearance",
];

const TICKET_MENU = [
  { name: "All Tickets", icon: Ticket, path: "/tickets" },
  { name: "New Email Tickets", icon: Mail, path: "/tickets?status=New" },
  { name: "Assigned Tickets", icon: Users, path: "/tickets?status=Assigned" },
  { name: "In Progress", icon: Clock, path: "/tickets?status=In+Progress" },
  { name: "Pending User", icon: Clock, path: "/tickets?status=Pending+User" },
  { name: "On Hold", icon: Clock, path: "/tickets?status=On+Hold" },
  { name: "Resolved Tickets", icon: CheckCircle, path: "/tickets?status=Resolved" },
  { name: "Closed Tickets", icon: Archive, path: "/tickets?status=Closed" },
  { name: "Reopened Tickets", icon: Ticket, path: "/tickets?status=Reopened" },
];

const REPORT_MENU = [
  { name: "Reports", icon: FileText, path: "/reports" },
  { name: "Analytics", icon: BarChart3, path: "/analytics" },
  { name: "SLA Measurement", icon: Gauge, path: "/sla-measurement" },
  { name: "Ticket Feedback", icon: MessageSquare, path: "/feedback-results" },
];

const MENU_PARAMS = ["status", "category", "view"];

function SidebarLink({ to, icon: Icon, size = 18, children }) {
  const { pathname, search } = useLocation();
  const [targetPath, targetSearch = ""] = to.split("?");

  const currentParams = new URLSearchParams(search);
  const targetParams = new URLSearchParams(targetSearch);

  const isSelected =
    pathname.replace(/\/$/, "") === targetPath &&
    MENU_PARAMS.every(
      (key) => currentParams.get(key) === targetParams.get(key)
    );

  return (
    <Link
      to={to}
      className={isSelected ? "menu-link active" : "menu-link"}
      aria-current={isSelected ? "page" : undefined}
    >
      <Icon size={size} aria-hidden="true" />
      <span>{children}</span>
    </Link>
  );
}

function SidebarDropdown({ label, icon: Icon, activePath, children }) {
  const panelId = useId();
  const [isOpen, setIsOpen] = useState(Boolean(activePath));

  useEffect(() => {
    if (activePath) setIsOpen(true);
  }, [activePath]);

  return (
    <div className="sidebar-dropdown">
      <button
        type="button"
        className="menu-link sidebar-dropdown-toggle"
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={() => setIsOpen((open) => !open)}
      >
        <Icon size={18} aria-hidden="true" />
        <span>{label}</span>
        <ChevronDown
          size={16}
          className="sidebar-dropdown-chevron"
          aria-hidden="true"
        />
      </button>

      <div id={panelId} className="sidebar-submenu" hidden={!isOpen}>
        {children}
      </div>
    </div>
  );
}

export default function Sidebar({ user, logout }) {
  const { pathname, search } = useLocation();

  const isAdmin = user.role === "admin";
  const categories =
    user.department_code === "HR" ? HR_SERVICES : IT_SERVICES;

  const isTicketPage = pathname.replace(/\/$/, "") === "/tickets";
  const currentParams = new URLSearchParams(search);
  const category = currentParams.get("category");
  const status = currentParams.get("status");

  const activeTicketPath =
    isTicketPage && !category ? status || "/tickets" : null;

  const activeDepartmentPath =
    isTicketPage && categories.includes(category) ? category : null;

  return (
    <aside className="sidebar">
      <div className="brand">
        <Building2 size={35} aria-hidden="true" />
        <div>
          <h2>RPPL</h2>
          <small>SERVICE DESK</small>
        </div>
      </div>

      <div className="department-label">
        {isAdmin ? "System Administration" : user.department}
      </div>

      <div className="menu-heading">WORKSPACE</div>

      <SidebarLink to="/dashboard" icon={LayoutDashboard}>
        Dashboard
      </SidebarLink>

      <SidebarDropdown
        label="Tickets"
        icon={Ticket}
        activePath={activeTicketPath}
      >
        {TICKET_MENU.map(({ name, icon, path }) => (
          <SidebarLink key={path} to={path} icon={icon} size={16}>
            {name}
          </SidebarLink>
        ))}
      </SidebarDropdown>

      <SidebarLink to="/ticket-calendar" icon={CalendarDays}>
        Ticket Calendar
      </SidebarLink>

      {!isAdmin && (
        <SidebarDropdown
          label="Department Services"
          icon={Folder}
          activePath={activeDepartmentPath}
        >
          {categories.map((service) => (
            <SidebarLink
              key={service}
              to={`/tickets?category=${encodeURIComponent(service)}`}
              icon={Folder}
              size={16}
            >
              {service}
            </SidebarLink>
          ))}
        </SidebarDropdown>
      )}

      {REPORT_MENU.map(({ name, icon, path }) => (
        <SidebarLink key={path} to={path} icon={icon}>
          {name}
        </SidebarLink>
      ))}

      {isAdmin && (
        <>
          <div className="menu-heading">ADMINISTRATION</div>

          <SidebarLink to="/admin/departments" icon={Building2}>
            All Departments
          </SidebarLink>

          <SidebarLink to="/admin/users" icon={Users}>
            User Management
          </SidebarLink>
        </>
      )}

      <button type="button" className="logout-button" onClick={logout}>
        <LogOut size={18} aria-hidden="true" />
        <span>Logout</span>
      </button>
    </aside>
  );
}