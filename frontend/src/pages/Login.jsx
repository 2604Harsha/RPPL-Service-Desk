import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Building2,
  Eye,
  EyeOff,
  ListChecks,
  LockKeyhole,
  Ticket
} from "lucide-react";

import api, { errorMessage } from "../api";
import "../style.css";

export default function Login({ onLogin }) {
  const navigate = useNavigate();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (loading) return;

    setError("");
    setLoading(true);

    try {
      const res = await api.post("/auth/login", {
        username,
        password
      });

      sessionStorage.setItem("token", res.data.access_token);
      onLogin(res.data.user);
      navigate("/dashboard");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="rppl-login">
      <section className="rppl-intro" aria-labelledby="portal-title">
        <div className="rppl-intro-inner">
          <div className="rppl-company">
            <span className="rppl-company-icon">
              <Building2 size={25} aria-hidden="true" />
            </span>
            <span>Rithwik Projects</span>
          </div>

          <h1 id="portal-title">RPPL Service Desk</h1>

          <p className="rppl-intro-copy">
            Whether you work at a project site or in the office, this is
            your place to get IT and HR support.
          </p>

          <div className="rppl-benefits">
            <div className="rppl-benefit">
              <Ticket size={22} aria-hidden="true" />
              <div>
                <h2>Raise a support ticket</h2>
                <p>
                  Report a network issue, request software access, or ask
                  HR about attendance, leave, and payslips.
                </p>
              </div>
            </div>

            <div className="rppl-benefit">
              <ListChecks size={22} aria-hidden="true" />
              <div>
                <h2>Track your requests</h2>
                <p>
                  Open a ticket to check its status and follow updates
                  from the team handling your request.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="rppl-signin" aria-labelledby="signin-title">
        <div className="rppl-login-card">
          <div className="rppl-lock-icon">
            <LockKeyhole size={23} aria-hidden="true" />
          </div>

          <h2 id="signin-title">Employee sign in</h2>
          <p className="rppl-form-intro">
            Enter your RPPL credentials to open your workspace.
          </p>

          <form onSubmit={submit} className="rppl-login-form">
            <div className="rppl-field">
              <label htmlFor="rppl-username">Employee ID or official email</label>
              <input
                id="rppl-username"
                name="username"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="Enter employee ID or email"
                required
              />
            </div>

            <div className="rppl-field">
              <div className="rppl-password-label">
                <label htmlFor="rppl-password">Password</label>
                <Link to="/forgot-password">Forgot password?</Link>
              </div>

              <div className="rppl-password-input">
                <input
                  id="rppl-password"
                  name="password"
                  type={show ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Enter password"
                  required
                />
                <button
                  type="button"
                  className="rppl-eye-button"
                  aria-label={show ? "Hide password" : "Show password"}
                  onClick={() => setShow((visible) => !visible)}
                >
                  {show ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </div>
            </div>

            {error && (
              <p className="rppl-login-error" role="alert">{error}</p>
            )}

            <button
              type="submit"
              className="rppl-submit"
              disabled={loading}
            >
              {loading ? "Signing in..." : "Sign in"}
            </button>
          </form>

          <p className="rppl-login-footer">Authorized RPPL employees only</p>
        </div>
      </section>
    </main>
  );
}