import { useCallback, useEffect, useState } from "react";
import api, { errorMessage } from "../api";

export default function useAdminData() {
  const [departments, setDepartments] = useState(null);
  const [users, setUsers] = useState(null);
  const [departmentError, setDepartmentError] = useState("");
  const [userError, setUserError] = useState("");
  const [revision, setRevision] = useState(0);

  const refresh = useCallback(() => {
    setRevision((current) => current + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function load(url, setRows, setError, label) {
      setError("");

      try {
        const { data } = await api.get(url, {
          signal: controller.signal,
        });

        const rows = Array.isArray(data) ? data : data?.items;

        if (!Array.isArray(rows)) {
          throw new Error(`Invalid ${label} response.`);
        }

        if (!controller.signal.aborted) {
          setRows(rows);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setError(errorMessage(error) || `Unable to load ${label}.`);
        }
      }
    }

    void load(
      "/admin/departments",
      setDepartments,
      setDepartmentError,
      "departments"
    );

    void load("/admin/users", setUsers, setUserError, "employee accounts");

    return () => controller.abort();
  }, [revision]);

  return {
    departments,
    users,
    departmentError,
    userError,
    refresh,
    revision,
  };
}