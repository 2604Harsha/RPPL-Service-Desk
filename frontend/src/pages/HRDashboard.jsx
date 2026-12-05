import React from "react";

import Dashboard from "../components/Dashboard";


export default function HRDashboard({ user }) {

  return (
    <Dashboard

      title="Human Resources Dashboard"

      subtitle={
        "Manage attendance, payroll, onboarding, " +
        "leave and employee service requests."
      }

      departmentCode="HR"

      user={user}

    />
  );
}