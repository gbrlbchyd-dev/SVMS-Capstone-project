import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { clearStudentNotificationCache } from "../lib/studentNotifications";

export default function Logout() {
  const navigate = useNavigate();

  useEffect(() => {
    const navigateWithTransition = (path: string) => {
      const documentWithViewTransition = document as Document & {
        startViewTransition?: (update: () => void) => void;
      };

      if (documentWithViewTransition.startViewTransition) {
        documentWithViewTransition.startViewTransition(() => navigate(path, { replace: true }));
        return;
      }

      navigate(path, { replace: true });
    };

    const logout = async () => {
      try {
        await fetch("/api/logout", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            role: sessionStorage.getItem("role") || "",
            username: sessionStorage.getItem("username") || "",
          }),
        });
      } catch (error) {
        console.error("Logout request failed:", error);
      } finally {
        clearStudentNotificationCache();
        sessionStorage.clear();
        navigateWithTransition("/");
      }
    };

    logout();
  }, [navigate]);

  return (
    <div className="logout-screen" style={{
      minHeight: "100vh",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      background: "#f3f7f3",
      fontFamily: "IBM Plex Sans, sans-serif",
      color: "#1a4d1a",
      fontWeight: 600,
    }}>
      Logging out...
    </div>
  );
}
