import React, { useEffect, useState } from "react";

import {
  Navigate,
  Route,
  Routes,
  useNavigate,
} from "react-router-dom";

import api from "./api";

import Sidebar from "./components/SideBar";

import Login from "./pages/Login";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";

import Feedback from "./pages/Feedback";
import FeedbackResults from "./pages/FeedbackResults";

import ITDashboard from "./pages/ITDashboard";
import HRDashboard from "./pages/HRDashboard";
import AdminDashboard from "./pages/AdminDashboard";

import Tickets from "./pages/Tickets";
import TicketDetails from "./pages/TicketDetails";
import TicketCalendar from "./pages/TicketCalendar";
import ServiceDeskInsights from "./pages/ServiceDeskInsights";
import AllDepartments from "./pages/AllDepartments";
import UserManagement from "./pages/UserManagement";

export default function App() {
  const navigate = useNavigate();

  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!sessionStorage.getItem("token")) {
      setLoading(false);
      return;
    }

    api
      .get("/auth/me")
      .then((res) => setUser(res.data))
      .catch(() => sessionStorage.clear())
      .finally(() => setLoading(false));
  }, []);

  async function logout() {
    try {
      await api.post("/auth/logout");
    } finally {
      sessionStorage.clear();
      setUser(null);
      navigate("/login");
    }
  }

  function dashboard() {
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

  function protectedPage(element) {
    if (!user) {
      return <Navigate to="/login" replace />;
    }

    return (
      <div className="app-layout">
        <Sidebar user={user} logout={logout} />

        <main className="main-content">
          <header className="topbar">
            <div>
              <h2>RPPL Service Desk</h2>
              <small>Enterprise Ticket Management</small>
            </div>

            <div className="profile">
              <div className="avatar">
                {user.full_name.charAt(0)}
              </div>

              <div>
                <strong>{user.full_name}</strong>
                <small>
                  {user.role === "admin" ? "All Departments" : user.department}
                </small>
              </div>
            </div>
          </header>

          {element}
        </main>
      </div>
    );
  }

  if (loading) {
    return <div className="loading">Loading...</div>;
  }

  return (
    <Routes>
      <Route
        path="/login"
        element={
          user
            ? <Navigate to="/dashboard" />
            : <Login onLogin={setUser} />
        }
      />

      <Route
        path="/forgot-password"
        element={<ForgotPassword />}
      />

      <Route
        path="/reset-password"
        element={<ResetPassword />}
      />

      {/* Employee submits feedback using the link from the resolution email. */}
      <Route
        path="/feedback"
        element={<Feedback />}
      />

      <Route
        path="/dashboard"
        element={protectedPage(user ? dashboard() : null)}
      />

      <Route
        path="/admin/departments"
        element={protectedPage(
          user?.role === "admin"
            ? <AllDepartments />
            : <Navigate to="/dashboard" replace />
        )}
      />

      <Route
        path="/admin/users"
        element={protectedPage(
          user?.role === "admin"
            ? <UserManagement />
            : <Navigate to="/dashboard" replace />
        )}
      />

      <Route
        path="/tickets"
        element={protectedPage(<Tickets />)}
      />

      <Route
        path="/tickets/:id"
        element={protectedPage(<TicketDetails user={user} />)}
      />

      <Route
        path="/reports"
        element={protectedPage(
          <ServiceDeskInsights key="reports" view="reports" />
        )}
      />

      <Route
        path="/analytics"
        element={protectedPage(
          <ServiceDeskInsights key="analytics" view="analytics" />
        )}
      />

      <Route
        path="/sla-measurement"
        element={protectedPage(
          <ServiceDeskInsights
            key="sla-measurement"
            view="sla-measurement"
          />
        )}
      />

      {/* Staff view submitted employee feedback from the sidebar. */}
      <Route
        path="/feedback-results"
        element={protectedPage(<FeedbackResults />)}
      />

      <Route
        path="*"
        element={<Navigate to={user ? "/dashboard" : "/login"} />}
      />

      <Route
        path="/ticket-calendar"
        element={protectedPage(<TicketCalendar />)}
      />
    </Routes>
  );
}