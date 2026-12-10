
import React, { useEffect, useState } from "react";
import {
  Navigate,
  Outlet,
  Route,
  Routes,
  useNavigate,
} from "react-router-dom";

import api from "./api";

import Sidebar from "./components/SideBar";
import EmployeeDashboard, {
  EmployeeSidebar,
} from "./pages/EmployeeDashboard";
import EmployeeProfile from "./pages/EmployeeProfile";

import Login from "./pages/Login";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";

import Feedback from "./pages/Feedback";
import FeedbackResults from "./pages/FeedbackResults";

import ITDashboard from "./pages/ITDashboard";
import HRDashboard from "./pages/HRDashboard";
import AdminDashboard from "./pages/AdminDashboard";
import AgentDashboard from "./pages/AgentDashboard";
import AgentProfile from "./pages/AgentProfile";

import CreateTicket from "./pages/CreateTicket";
import Tickets from "./pages/Tickets";
import TicketDetails from "./pages/TicketDetails";
import TicketCalendar from "./pages/TicketCalendar";

import ServiceDeskInsights from "./pages/ServiceDeskInsights";
import AllDepartments from "./pages/AllDepartments";
import UserManagement from "./pages/UserManagement";

function AppLayout({ user, logout }) {
  const [notificationCount, setNotificationCount] = useState(0);

  useEffect(() => {
    if (user.role !== "employee") {
      setNotificationCount(0);
      return;
    }

    let active = true;

    async function loadNotificationCount() {
      try {
        const { data } = await api.get("/employee/workspace");

        if (!active) return;

        const notifications = Array.isArray(data.notifications)
          ? data.notifications
          : [];

        // Count unread notifications when is_read is supplied.
        // Otherwise fall back to total notifications.
        const hasReadState = notifications.some(
          (item) => typeof item.is_read === "boolean"
        );

        const count = hasReadState
          ? notifications.filter((item) => item.is_read === false).length
          : notifications.length;

        setNotificationCount(count);
      } catch (error) {
        console.error("Notification count loading failed:", error);
      }
    }

    loadNotificationCount();

    const interval = setInterval(loadNotificationCount, 30000);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [user.id, user.role]);

  return (
    <div className="app-layout">
      {user.role === "employee" ? (
        <EmployeeSidebar
          user={user}
          logout={logout}
          notificationCount={notificationCount}
        />
      ) : (
        <Sidebar user={user} logout={logout} />
      )}

      <main className="main-content">
        <header className="topbar">
          <div>
            <h2>RPPL Service Desk</h2>
            <small>Enterprise Ticket Management</small>
          </div>

          <div className="profile">
            <div className="avatar">
              {user.full_name?.charAt(0)?.toUpperCase()}
            </div>

            <div>
              <strong>{user.full_name}</strong>
              <small>
                {user.role === "admin"
                  ? "All Departments"
                  : user.department}
              </small>
            </div>
          </div>
        </header>

        <Outlet />
      </main>
    </div>
  );
}

function StaffDashboard({ user }) {
  if (user.role === "agent") {
    return <AgentDashboard user={user} />;
  }

  if (user.role === "admin") {
    return <AdminDashboard />;
  }

  if (user.department_code === "IT") {
    return <ITDashboard user={user} />;
  }

  if (user.department_code === "HR") {
    return <HRDashboard user={user} />;
  }

  return <p>Department is not configured.</p>;
}

export default function App() {
  const navigate = useNavigate();

  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!sessionStorage.getItem("token")) {
      setLoading(false);
      return;
    }

    const controller = new AbortController();

    async function loadUser() {
      try {
        const { data } = await api.get("/auth/me", {
          signal: controller.signal,
        });

        if (!controller.signal.aborted) {
          setUser(data);
        }
      } catch {
        if (!controller.signal.aborted) {
          sessionStorage.clear();
          setUser(null);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadUser();

    return () => controller.abort();
  }, []);

  function endSession() {
    sessionStorage.clear();
    setUser(null);
    navigate("/login", { replace: true });
  }

  async function logout() {
    try {
      await api.post("/auth/logout");
    } catch (error) {
      console.error("Logout failed:", error);
    } finally {
      endSession();
    }
  }

  if (loading) {
    return <div className="loading">Loading...</div>;
  }

  const isEmployee = user?.role === "employee";
  const isAdmin = user?.role === "admin";
  const isAgent = user?.role === "agent";

  const homePath = user ? "/dashboard" : "/login";

  const employeePage = isEmployee ? (
    <EmployeeDashboard
      key={user.id}
      user={user}
      onUserChange={setUser}
      onPasswordChanged={endSession}
    />
  ) : null;

  return (
    <Routes>
      {/* PUBLIC ROUTES */}

      <Route
        path="/login"
        element={
          user ? (
            <Navigate to="/dashboard" replace />
          ) : (
            <Login onLogin={setUser} />
          )
        }
      />

      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/feedback" element={<Feedback />} />

      {/* AUTHENTICATED ROUTES */}

      {user && (
        <Route element={<AppLayout user={user} logout={logout} />}>
          <Route
            path="/dashboard"
            element={
              isEmployee ? employeePage : <StaffDashboard user={user} />
            }
          />

          <Route
            path="/tickets/create"
            element={
              isEmployee
                ? <CreateTicket user={user} />
                : <Navigate to="/dashboard" replace />
            }
          />

          {/* EMPLOYEE ROUTES */}

          {isEmployee && (
            <>
              <Route
                path="/employee/profile"
                element={
                  <EmployeeProfile
                    key={user.id}
                    user={user}
                    onUserChange={setUser}
                  />
                }
              />

              <Route
                path="/employee/calendar"
                element={<TicketCalendar employee />}
              />

              <Route
                path="/employee/:view"
                element={employeePage}
              />
            </>
          )}

          {/* AGENT ROUTES */}

          {isAgent && (
            <>
              <Route path="/tickets" element={<Tickets user={user} />} />
              <Route path="/tickets/:id" element={<TicketDetails user={user} />} />
              <Route path="/ticket-calendar" element={<TicketCalendar />} />

              <Route
                path="/reports"
                element={<ServiceDeskInsights key="agent-reports" view="reports" />}
              />

              <Route
                path="/analytics"
                element={<ServiceDeskInsights key="agent-analytics" view="analytics" />}
              />

              <Route
                path="/sla-measurement"
                element={<ServiceDeskInsights key="agent-sla" view="sla-measurement" />}
              />

              <Route path="/feedback-results" element={<FeedbackResults />} />

              <Route
                path="/agent/profile"
                element={
                  <AgentProfile
                    user={user}
                    onUserUpdate={setUser}
                  />
                }
              />
            </>
          )}

          {/* ADMIN AND IT/HR STAFF ROUTES */}

          {!isEmployee && !isAgent && (
            <>
              <Route path="/tickets" element={<Tickets user={user} />} />
              <Route path="/tickets/:id" element={<TicketDetails user={user} />} />
              <Route path="/ticket-calendar" element={<TicketCalendar />} />

              <Route
                path="/reports"
                element={<ServiceDeskInsights key="reports" view="reports" />}
              />

              <Route
                path="/analytics"
                element={<ServiceDeskInsights key="analytics" view="analytics" />}
              />

              <Route
                path="/sla-measurement"
                element={<ServiceDeskInsights key="sla" view="sla-measurement" />}
              />

              <Route path="/feedback-results" element={<FeedbackResults />} />
            </>
          )}

          {/* ADMIN ONLY */}

          {isAdmin && (
            <>
              <Route path="/admin/departments" element={<AllDepartments />} />
              <Route path="/admin/users" element={<UserManagement />} />
            </>
          )}
        </Route>
      )}

      <Route
        path="*"
        element={<Navigate to={homePath} replace />}
      />
    </Routes>
  );
}
