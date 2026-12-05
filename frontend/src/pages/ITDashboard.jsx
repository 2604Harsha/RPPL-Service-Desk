import React from "react";

import Dashboard from "../components/Dashboard";


export default function ITDashboard({ user }) {

  return (
    <Dashboard

      title="IT Support Dashboard"

      subtitle={
        "Manage hardware, software, network, " +
        "Outlook and employee access requests."
      }

      departmentCode="IT"

      user={user}

    />
  );
}