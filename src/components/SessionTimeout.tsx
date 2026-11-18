import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Clock, LogIn } from "lucide-react";

const IDLE_TIMEOUT_MINUTES = 3;
const IDLE_TIMEOUT_MS = IDLE_TIMEOUT_MINUTES * 60_000;
const REDIRECT_DELAY_MS = 10_000;

const isAuthenticated = () => Boolean(
  sessionStorage.getItem("token") && sessionStorage.getItem("role")
);

export default function SessionTimeout() {
  const location = useLocation();
  const navigate = useNavigate();
  const [isTimedOut, setIsTimedOut] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(10);
  const timerRef = useRef<number | null>(null);
  const redirectRef = useRef<number | null>(null);
  const countdownIntervalRef = useRef<number | null>(null);
  const timedOutRef = useRef(false);
  const lastActivityRef = useRef(0);

  useEffect(() => {
    const isPublicRoute = location.pathname === "/" || location.pathname === "/logout";
    if (isPublicRoute || !isAuthenticated()) {
      timedOutRef.current = false;
      const resetPopup = window.setTimeout(() => setIsTimedOut(false), 0);
      return () => window.clearTimeout(resetPopup);
    }

    const expireSession = () => {
      const remainingTime = IDLE_TIMEOUT_MS - (Date.now() - lastActivityRef.current);
      if (remainingTime > 0) {
        timerRef.current = window.setTimeout(expireSession, remainingTime);
        return;
      }

      void fetch("/api/logout", { method: "POST" }).catch((logoutError: unknown) => {
        console.error("Could not invalidate the idle server session:", logoutError);
      });
      sessionStorage.clear();
      localStorage.removeItem("token");
      localStorage.removeItem("role");
      localStorage.removeItem("username");
      localStorage.removeItem("department");
      timedOutRef.current = true;
      setIsTimedOut(true);
      setSecondsLeft(10);

      countdownIntervalRef.current = window.setInterval(() => {
        setSecondsLeft((prev) => {
          if (prev <= 1) {
            if (countdownIntervalRef.current !== null) {
              window.clearInterval(countdownIntervalRef.current);
            }
            return 0;
          }
          return prev - 1;
        });
      }, 1000);

      redirectRef.current = window.setTimeout(() => navigate("/", { replace: true }), REDIRECT_DELAY_MS);
    };

    const resetTimer = () => {
      if (timedOutRef.current) return;
      lastActivityRef.current = Date.now();
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(expireSession, IDLE_TIMEOUT_MS);
    };

    const activityEvents = [
      "pointermove",
      "pointerdown",
      "keydown",
      "mousedown",
      "touchstart",
      "scroll",
      "wheel",
      "click",
      "input",
      "change",
      "focusin",
      "focus",
    ] as const;

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible" && !timedOutRef.current) {
        resetTimer();
      }
    };

    const handlePageShow = () => {
      if (!timedOutRef.current) {
        resetTimer();
      }
    };

    activityEvents.forEach((eventName) => {
      document.addEventListener(eventName, resetTimer, { capture: true, passive: true });
    });
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handlePageShow);
    window.addEventListener("pageshow", handlePageShow);
    resetTimer();

    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      if (redirectRef.current !== null) window.clearTimeout(redirectRef.current);
      if (countdownIntervalRef.current !== null) window.clearInterval(countdownIntervalRef.current);
      activityEvents.forEach((eventName) => {
        document.removeEventListener(eventName, resetTimer, true);
      });
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handlePageShow);
      window.removeEventListener("pageshow", handlePageShow);
    };
  }, [location.pathname, navigate]);

  if (!isTimedOut) return null;

  return (
    <div className="session-timeout-backdrop" role="presentation">
      <section
        className="session-timeout-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="session-timeout-title"
        aria-describedby="session-timeout-message"
      >
        <div className="session-timeout-icon" aria-hidden="true">
          <Clock size={24} />
        </div>
        <h2 id="session-timeout-title">Session Timed Out</h2>
        <p id="session-timeout-message">
          To protect sensitive academic records, your session was closed due to {IDLE_TIMEOUT_MINUTES} minutes of inactivity.
        </p>
        <div className="session-timeout-progress-wrap" aria-label={`Redirecting in ${secondsLeft} seconds`}>
          <div
            className="session-timeout-progress-bar"
            style={{ width: `${(secondsLeft / 10) * 100}%` }}
          />
        </div>
        <p style={{ fontSize: "0.75rem", color: "#64748b", margin: "-10px 0 18px" }}>
          Redirecting to landing portal in <strong>{secondsLeft}s</strong>...
        </p>
        <div style={{ display: "flex", justifyContent: "center" }}>
          <button
            type="button"
            onClick={() => navigate("/", { replace: true })}
            style={{ display: "inline-flex", alignItems: "center", gap: 8 }}
          >
            <LogIn size={16} />
            <span>Return to Sign In</span>
          </button>
        </div>
      </section>
    </div>
  );
}
