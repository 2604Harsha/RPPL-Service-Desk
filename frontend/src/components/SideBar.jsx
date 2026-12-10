
import React, { useEffect, useId, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import rithwikLogo from "../assets/Rithwik_logo.jpg.webp";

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
  UserCircle,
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
  { name: "New Tickets", icon: Mail, path: "/tickets?status=New" },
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
      (key) =>
        currentParams.get(key) === targetParams.get(key)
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

function SidebarDropdown({
  label,
  icon: Icon,
  activePath,
  children,
}) {
  const panelId = useId();

  const [isOpen, setIsOpen] = useState(
    Boolean(activePath)
  );

  useEffect(() => {
    if (activePath) {
      setIsOpen(true);
    }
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

      <div
        id={panelId}
        className="sidebar-submenu"
        hidden={!isOpen}
      >
        {children}
      </div>
    </div>
  );
}

export default function Sidebar({ user, logout }) {
  const { pathname, search } = useLocation();

  const isAdmin = user.role === "admin";
  const isAgent = user.role === "agent";

  const categories =
    user.department_code === "HR"
      ? HR_SERVICES
      : IT_SERVICES;

  const isTicketPage =
    pathname.replace(/\/$/, "") === "/tickets";

  const currentParams = new URLSearchParams(search);

  const category = currentParams.get("category");
  const status = currentParams.get("status");

  const activeTicketPath =
    isTicketPage && !category
      ? status || "/tickets"
      : null;

  const activeDepartmentPath =
    isTicketPage && categories.includes(category)
      ? category
      : null;

  return (
    <aside className="sidebar">

      {/* BRAND */}

      <div className="brand">
        <div className="sidebar-logo-frame">
          <img
            src={rithwikLogo}
            alt="Rithwik Projects Service Desk"
            className="sidebar-brand-logo"
          />
        </div>
      </div>

      {/* DEPARTMENT */}

      <div className="department-label">
        {isAdmin
          ? "System Administration"
          : user.department || "Service Desk"}
      </div>

      {/* AGENT MENU */}

      {isAgent && (
        <>
          <div className="menu-heading">
            AGENT WORKSPACE
          </div>

          <SidebarLink
            to="/dashboard"
            icon={LayoutDashboard}
          >
            Dashboard
          </SidebarLink>

          <SidebarDropdown
            label="My Tickets"
            icon={Ticket}
            activePath={activeTicketPath}
          >
            {TICKET_MENU.map((item) => (
              <SidebarLink
                key={item.path}
                to={item.path}
                icon={item.icon}
                size={16}
              >
                {item.name}
              </SidebarLink>
            ))}
          </SidebarDropdown>

          <SidebarLink
            to="/ticket-calendar"
            icon={CalendarDays}
          >
            Ticket Calendar
          </SidebarLink>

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

          <div className="menu-heading">
            PERFORMANCE
          </div>

          {REPORT_MENU.map((item) => (
            <SidebarLink
              key={item.path}
              to={item.path}
              icon={item.icon}
            >
              {item.name}
            </SidebarLink>
          ))}

          <div className="menu-heading">
            ACCOUNT
          </div>

          <SidebarLink
            to="/agent/profile"
            icon={UserCircle}
          >
            Profile Management
          </SidebarLink>
        </>
      )}

      {/* ADMIN AND OTHER STAFF MENU */}

      {!isAgent && (
        <>
          <div className="menu-heading">
            WORKSPACE
          </div>

          <SidebarLink
            to="/dashboard"
            icon={LayoutDashboard}
          >
            Dashboard
          </SidebarLink>

          <SidebarDropdown
            label="Tickets"
            icon={Ticket}
            activePath={activeTicketPath}
          >
            {TICKET_MENU.map((item) => (
              <SidebarLink
                key={item.path}
                to={item.path}
                icon={item.icon}
                size={16}
              >
                {item.name}
              </SidebarLink>
            ))}
          </SidebarDropdown>

          <SidebarLink
            to="/ticket-calendar"
            icon={CalendarDays}
          >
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

          {REPORT_MENU.map((item) => (
            <SidebarLink
              key={item.path}
              to={item.path}
              icon={item.icon}
            >
              {item.name}
            </SidebarLink>
          ))}

          {isAdmin && (
            <>
              <div className="menu-heading">
                ADMINISTRATION
              </div>

              <SidebarLink
                to="/admin/departments"
                icon={Building2}
              >
                All Departments
              </SidebarLink>

              <SidebarLink
                to="/admin/users"
                icon={Users}
              >
                User Management
              </SidebarLink>
            </>
          )}
        </>
      )}

      {/* LOGOUT */}

      <button
        type="button"
        className="logout-button"
        onClick={logout}
      >
        <LogOut size={18} aria-hidden="true" />
        <span>Logout</span>
      </button>

    </aside>
  );
}
