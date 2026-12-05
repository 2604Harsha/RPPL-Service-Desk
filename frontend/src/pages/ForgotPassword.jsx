import React, { useState } from "react";

import { Link } from "react-router-dom";

import { Mail } from "lucide-react";

import api, { errorMessage } from "../api";


export default function ForgotPassword() {

  const [username, setUsername] = useState("");

  const [message, setMessage] = useState("");


  async function submit(e) {

    e.preventDefault();

    try {

      const res = await api.post(
        "/auth/forgot-password",
        { username }
      );

      setMessage(res.data.message);

    } catch (error) {

      setMessage(errorMessage(error));
    }
  }


  return (
    <div className="auth-page">

      <div className="auth-card glass">

        <div className="brand-icon">
          <Mail size={36} />
        </div>

        <h1>Forgot Password?</h1>

        <p>
          Enter your employee ID or registered email.
        </p>

        <form onSubmit={submit}>

          <label>Employee ID or Official Email</label>

          <input
            value={username}
            onChange={e => setUsername(e.target.value)}
            required
          />

          <button className="primary-button full-width">
            Send Reset Link
          </button>

        </form>

        {message && (
          <div className="notice">{message}</div>
        )}

        <Link to="/login">Back to Login</Link>

      </div>

    </div>
  );
}