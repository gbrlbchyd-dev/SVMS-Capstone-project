import { useEffect, useState } from "react";
import { ShieldCheck, UserRound } from "lucide-react";

const readSessionIdentity = () => {
  const username =
    sessionStorage.getItem("username") || sessionStorage.getItem("email") || "Signed in";
  const role = (sessionStorage.getItem("role") || "").trim().toLowerCase().replace(/[-\s]+/g, "_");
  const accountType = (sessionStorage.getItem("accountType") || "")
    .trim()
    .toLowerCase()
    .replace(/[-\s]+/g, "_");
  const department = (sessionStorage.getItem("department") || "").trim();

  const isExplicitAdmin = role === "super_admin" || role === "admin" || accountType === "admin";
  const isSubAdminRole =
    accountType === "sub_admin" ||
    role === "sub_admin" ||
    role === "subadmin" ||
    role === "sub_administrator" ||
    role === "subadministrator" ||
    role === "elementary" ||
    role === "junior_high" ||
    role === "senior_high" ||
    role === "college";
  const isSubAdmin = !isExplicitAdmin && isSubAdminRole;

  const deptSource = department || role;
  const deptLower = deptSource.toLowerCase();
  let deptBadge = "";
  if (isSubAdmin) {
    if (deptLower.includes("elem")) deptBadge = "ELEM";
    else if (deptLower.includes("junior") || deptLower === "jhs") deptBadge = "JHS";
    else if (deptLower.includes("senior") || deptLower === "shs") deptBadge = "SHS";
    else if (deptLower.includes("college")) deptBadge = "COLLEGE";
  }

  return {
    username,
    isSubAdmin,
    roleLabel: isSubAdmin ? (deptBadge ? `Sub Admin · ${deptBadge}` : "Sub Admin") : "Super Admin",
  };
};

export default function RoleIdentity() {
  const [identity, setIdentity] = useState(readSessionIdentity);
  const { username, isSubAdmin, roleLabel } = identity;
  const RoleIcon = isSubAdmin ? UserRound : ShieldCheck;

  useEffect(() => {
    const syncIdentity = () => setIdentity(readSessionIdentity());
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
