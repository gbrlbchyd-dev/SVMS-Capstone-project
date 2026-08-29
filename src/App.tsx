import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import type { ChangeEvent, FormEvent } from "react";
import logo from "./marcellino.png";
import bgImage from "./marcell.jpg";

/**
 * Global reset — this is what was causing the thin white line around the
 * outside of the page. Browsers apply a default 8px margin to <body>, and
 * since this component only styled its own wrapper div (not html/body/#root),
 * that default margin showed through as a sliver of white around the edges.
 * Injecting this once removes it, and also brings in the two typefaces used
 * below so you don't have to touch index.html.
 */
const GlobalStyle = () => (
  <style>{`
    @import url('https://fonts.googleapis.com/css2?family=Poppins:wght@600;700&family=Inter:wght@400;500;600;700&display=swap');

    html, body, #root {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
    }

    *, *::before, *::after {
      box-sizing: border-box;
    }

    .login-email-input:focus,
    .login-password-input:focus {
      outline: none;
    }
  `}</style>
);

const COLORS = {
  accent: "#2e7d0e",
  accentDark: "#1a5204",
  accentFocusRing: "rgba(33, 104, 5, 0.12)",
  text: "#1a1a1a",
  subtleText: "#4a4a4a",
  error: "#b3261e",
};

const LoginForm: React.FC = () => {
  const navigate = useNavigate();
  const [email, setEmail] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [showPassword, setShowPassword] = useState(false);
  const [emailActive, setEmailActive] = useState(false);
  const [passwordActive, setPasswordActive] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string>("");

  const normalizeDepartment = (value: string) =>
    (value || "").toString().trim().toLowerCase().replace(/\s+/g, " ");

  const getDashboardRoute = (department: string, role: string) => {
    if (role !== "sub_admin") return "/dash";

    const dept = normalizeDepartment(department);

    if (dept.includes("elementary")) return "/elemdash";
    if (dept.includes("junior high")) return "/jhdash";
    if (dept.includes("senior high")) return "/shdash";
    if (dept.includes("college")) return "/collegedash";

    return "/dash";
  };

  const handleLoginSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage("");
    setIsSubmitting(true);

    try {
      const response = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      if (!response.ok) {
        setErrorMessage(
          response.status === 401
            ? "That email or password doesn't look right. Please try again."
            : "We couldn't log you in right now. Please try again in a moment."
        );
        return;
      }

      const data = await response.json();
      localStorage.setItem("token", data.token);
      localStorage.setItem("role", data.role || "");
      localStorage.setItem("username", data.username || "");
      localStorage.setItem("department", data.department || "");

      const dept = (data.department || "").toString();
      const role = (data.role || "").toString().trim().toLowerCase();

      navigate(getDashboardRoute(dept, role));
    } catch (error) {
      console.error("Error during login:", error);
      setErrorMessage("Something went wrong. Please check your connection and try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <GlobalStyle />
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          minHeight: "100vh",
          width: "100%",
          margin: 0,
          fontFamily: "'Inter', sans-serif",
          backgroundImage: `url(${bgImage})`,
          backgroundSize: "cover",
          backgroundPosition: "center",
          backgroundRepeat: "no-repeat",
        }}
      >
        {/* Glassmorphism Card */}
        <div
          style={{
            background: "rgba(255, 255, 255, 0.25)",
            backdropFilter: "blur(12px)",
            WebkitBackdropFilter: "blur(12px)",
            borderRadius: "20px",
            border: "1px solid rgba(255, 255, 255, 0.4)",
            padding: "48px 56px",
            width: "100%",
            maxWidth: "500px",
            boxShadow: "0 8px 32px rgba(0, 0, 0, 0.2)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
          }}
        >
          {/* Logo */}
          <div style={{ marginBottom: "20px" }}>
            <img
              src={logo}
              alt="Marcelino Fule Memorial College Logo"
              style={{ height: "100px", width: "auto" }}
            />
          </div>

          {/* Welcome Heading */}
          <h1
            style={{
              fontSize: "1.9rem",
              fontWeight: 700,
              color: COLORS.text,
              marginBottom: "6px",
              marginTop: 0,
              textAlign: "center",
              fontFamily: "'Poppins', sans-serif",
              letterSpacing: "-0.01em",
            }}
          >
            Welcome, Marcelinians!
          </h1>
          <p
            style={{
              fontSize: "0.95rem",
              color: COLORS.subtleText,
              marginTop: 0,
              marginBottom: "28px",
              textAlign: "center",
              fontFamily: "'Inter', sans-serif",
            }}
          >
  
          </p>

          {/* Error banner */}
          {errorMessage && (
            <div
              role="alert"
              style={{
                width: "100%",
                background: "rgba(179, 38, 30, 0.1)",
                border: "1px solid rgba(179, 38, 30, 0.35)",
                color: COLORS.error,
                borderRadius: "8px",
                padding: "10px 14px",
                fontSize: "0.9rem",
                marginBottom: "18px",
                fontFamily: "'Inter', sans-serif",
              }}
            >
              {errorMessage}
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleLoginSubmit} style={{ width: "100%" }} noValidate>
            {/* Email Field */}
            <div style={{ marginBottom: "8px" }}>
              <label
                htmlFor="login-email"
                style={{
                  display: "block",
                  fontSize: "0.95rem",
                  fontWeight: 500,
                  color: COLORS.text,
                  marginBottom: "6px",
                }}
              >
                Email
              </label>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  background: "rgba(255,255,255,0.55)",
                  border: emailActive
                    ? `1.5px solid ${COLORS.accent}`
                    : "1.5px solid rgba(200,200,200,0.7)",
                  borderRadius: "8px",
                  padding: "0 14px",
                  boxShadow: emailActive ? `0 0 0 3px ${COLORS.accentFocusRing}` : "none",
                  transition: "all 0.2s ease",
                }}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#555"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={{ flexShrink: 0, marginRight: "10px" }}
                  aria-hidden="true"
                >
                  <rect x="2" y="4" width="20" height="16" rx="2" />
                  <polyline points="2,4 12,13 22,4" />
                </svg>
                <input
                  id="login-email"
                  type="email"
                  className="login-email-input"
                  style={{
                    flex: 1,
                    border: "none",
                    background: "transparent",
                    padding: "12px 0",
                    fontSize: "0.95rem",
                    color: COLORS.text,
                    fontFamily: "'Inter', sans-serif",
                    minWidth: 0,
                  }}
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e: ChangeEvent<HTMLInputElement>) => setEmail(e.target.value)}
                  onFocus={() => setEmailActive(true)}
                  onBlur={() => setEmailActive(false)}
                  required
                  autoComplete="email"
                />
              </div>
            </div>

            {/* Password Field */}
            <div style={{ marginBottom: "8px", marginTop: "20px" }}>
              <label
                htmlFor="login-password"
                style={{
                  display: "block",
                  fontSize: "0.95rem",
                  fontWeight: 500,
                  color: COLORS.text,
                  marginBottom: "6px",
                }}
              >
                Password
              </label>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  background: "rgba(255,255,255,0.55)",
                  border: passwordActive
                    ? `1.5px solid ${COLORS.accent}`
                    : "1.5px solid rgba(200,200,200,0.7)",
                  borderRadius: "8px",
                  padding: "0 14px",
                  boxShadow: passwordActive ? `0 0 0 3px ${COLORS.accentFocusRing}` : "none",
                  transition: "all 0.2s ease",
                }}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#555"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={{ flexShrink: 0, marginRight: "10px" }}
                  aria-hidden="true"
                >
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  className="login-password-input"
                  style={{
                    flex: 1,
                    border: "none",
                    background: "transparent",
                    padding: "12px 0",
                    fontSize: "0.95rem",
                    color: COLORS.text,
                    fontFamily: "'Inter', sans-serif",
                    minWidth: 0,
                  }}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e: ChangeEvent<HTMLInputElement>) => setPassword(e.target.value)}
                  onFocus={() => setPasswordActive(true)}
                  onBlur={() => setPasswordActive(false)}
                  required
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  style={{
                    background: "none",
                    border: "none",
                    cursor: "pointer",
                    padding: "4px",
                    display: "flex",
                    alignItems: "center",
                    color: "#888",
                    flexShrink: 0,
                  }}
                >
                  {showPassword ? (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                      <line x1="1" y1="1" x2="23" y2="23" />
                    </svg>
                  ) : (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            {/* Forgot Password */}
            <div style={{ textAlign: "center", margin: "10px 0 26px" }}>
              <a
                href="#"
                style={{
                  color: "black",
                  fontSize: "0.80rem",
                  textDecoration: "none",
                  fontWeight: 500,
                  fontFamily: "'Inter', sans-serif",
                }}
                onMouseEnter={(e) => (e.currentTarget.style.textDecoration = "underline")}
                onMouseLeave={(e) => (e.currentTarget.style.textDecoration = "none")}
              >
                Forgot password?
              </a>
            </div>

            {/* LOG IN Button */}
            <button
              type="submit"
              disabled={isSubmitting}
              style={{
                width: "100%",
                backgroundColor: isSubmitting ? COLORS.accentDark : COLORS.accent,
                color: "#ffffff",
                padding: "14px",
                border: "none",
                borderRadius: "8px",
                fontFamily: "'Poppins', sans-serif",
                fontSize: "1rem",
                fontWeight: 600,
                letterSpacing: "0.04em",
                cursor: isSubmitting ? "not-allowed" : "pointer",
                opacity: isSubmitting ? 0.85 : 1,
                transition: "background-color 0.2s ease, opacity 0.2s ease",
              }}
              onMouseEnter={(e) => {
                if (!isSubmitting) e.currentTarget.style.backgroundColor = COLORS.accentDark;
              }}
              onMouseLeave={(e) => {
                if (!isSubmitting) e.currentTarget.style.backgroundColor = COLORS.accent;
              }}
            >
              {isSubmitting ? "Logging in…" : "Log in"}
            </button>
          </form>
        </div>
      </div>
    </>
  );
};

export default LoginForm;