import { useEffect, useState } from "react";
import { ShieldCheck, UserRound } from "lucide-react";

const readSessionUsername = () =>
  sessionStorage.getItem("username") || sessionStorage.getItem("email") || "Signed in";

export default function RoleIdentity() {
  const [username, setUsername] = useState(readSessionUsername);
  const role = sessionStorage.getItem("role")?.trim().toLowerCase().replace(/[-\s]+/g, "_");
  const isSubAdmin = role === "sub_admin" || role === "subadmin" || role === "sub_administrator" || role === "subadministrator";
  const roleLabel = isSubAdmin ? "Sub Admin" : "Super Admin";
  const RoleIcon = isSubAdmin ? UserRound : ShieldCheck;

  useEffect(() => {
    const syncIdentity = () => setUsername(readSessionUsername());
    window.addEventListener("svms:identity-updated", syncIdentity);
    window.addEventListener("storage", syncIdentity);
    return () => {
      window.removeEventListener("svms:identity-updated", syncIdentity);
      window.removeEventListener("storage", syncIdentity);
    };
  }, []);

  return (
    <div className="header-user-badge" aria-label={`Logged in as ${roleLabel}, ${username}`}>
      <span className="header-user-badge__icon">
        <RoleIcon size={15} strokeWidth={2.4} aria-hidden="true" />
      </span>
      <div className="header-user-badge__details">
        <strong className="header-user-badge__role">{roleLabel}</strong>
        <span className="header-user-badge__user" title={username}>
          Logged in as {username}
        </span>
      </div>
    </div>
  );
}
