import React, { useState } from "react";

import {
  useSearchParams,
  Link
} from "react-router-dom";

import { KeyRound } from "lucide-react";

import api, { errorMessage } from "../api";


export default function ResetPassword() {

  const [params] = useSearchParams();

  const token = params.get("token") || "";

  const [password, setPassword] = useState("");

  const [confirm, setConfirm] = useState("");

  const [message, setMessage] = useState("");

  const [completed, setCompleted] = useState(false);


  async function submit(e) {

    e.preventDefault();

    if (password !== confirm) {

      setMessage("Passwords do not match.");

      return;
    }

    try {

      const res = await api.post(
        "/auth/reset-password",

        { token, password }
      );

      setMessage(res.data.message);

      setCompleted(true);

    } catch (error) {

      setMessage(errorMessage(error));
    }
  }


  return (
    <div className="auth-page">

      <div className="auth-card glass">

        <div className="brand-icon">
          <KeyRound size={36} />
        </div>

        <h1>Set Your Password</h1>

        <p>Create a strong password for your account.</p>

        {!completed && (

          <form onSubmit={submit}>

            <label>New Password</label>

            <input
              type="password"
              minLength={12}
              maxLength={128}
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
            />

            <label>Confirm Password</label>

            <input
              type="password"
              value={confirm}
              onChange={e => setConfirm(e.target.value)}
              required
            />

            <button
              className="primary-button full-width"
              disabled={!token}
            >
              Save Password
            </button>

          </form>

        )}

        {message && (
          <div className="notice">{message}</div>
        )}

        <Link to="/login">Back to Login</Link>

      </div>

    </div>
  );
}