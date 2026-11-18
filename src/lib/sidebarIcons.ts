import {
  BookOpen,
  Building2,
  CalendarRange,
  FileSearch,
  FileText,
  GraduationCap,
  History,
  Home,
  Landmark,
  LayoutDashboard,
  LogOut,
  MessageSquareWarning,
  School,
  Settings,
  ShieldAlert,
  University,
  UsersRound,
  UserRound,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type SidebarIcon = LucideIcon;

const SIDEBAR_ICONS: Record<string, SidebarIcon> = {
  Dashboard: LayoutDashboard,
  Home,
  Reports: FileText,
  Report: FileText,
  "Student Violation": ShieldAlert,
  "Student Violations": ShieldAlert,
  Complaints: MessageSquareWarning,
  Complaint: MessageSquareWarning,
  Complain: MessageSquareWarning,
  Investigation: FileSearch,
  Investigations: FileSearch,
  Department: Building2,
  Departments: Building2,
  Elementary: School,
  "Junior High": Landmark,
  "Junior High School": Landmark,
  "Senior High": GraduationCap,
  "Senior High School": GraduationCap,
  College: University,
  "Student Handbook": BookOpen,
  Settings,
  "Settings & Security": Settings,
  Profile: UserRound,
  "Profile & Security": UserRound,
  "Activity Log": History,
  "Academic Settings": CalendarRange,
  "Academic Period Settings": CalendarRange,
  "User Management": UsersRound,
  "User & Authority": UsersRound,
  "Log Out": LogOut,
};

const SIDEBAR_ICON_LABELS = Object.keys(SIDEBAR_ICONS).sort((left, right) => right.length - left.length);

export function getSidebarIcon(label: string): SidebarIcon {
  const matchingLabel = SIDEBAR_ICON_LABELS.find((candidate) => label.includes(candidate));
  return matchingLabel ? SIDEBAR_ICONS[matchingLabel] : FileText;
}
