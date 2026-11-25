import { createElement, forwardRef, type ReactNode } from "react";
import {
  Award,
  BookOpen,
  Building2,
  CalendarRange,
  CheckCircle2,
  FileSearch,
  FileText,
  History,
  Home,
  LayoutDashboard,
  LogOut,
  MessageSquareWarning,
  Settings,
  ShieldAlert,
  UserRoundPen,
  UsersRound,
  UserRound,
} from "lucide-react";
import type { LucideIcon, LucideProps } from "lucide-react";

export type SidebarIcon = LucideIcon;

type IconNodeSpec = Array<[tag: string, attrs: Record<string, string | number>]>;

function createStudentIcon(displayName: string, nodes: IconNodeSpec): SidebarIcon {
  const IconComponent = forwardRef<SVGSVGElement, LucideProps>(
    ({ color = "currentColor", size = 24, strokeWidth = 2, className, ...rest }, ref) =>
      createElement(
        "svg",
        {
          ref,
          xmlns: "http://www.w3.org/2000/svg",
          width: size,
          height: size,
          viewBox: "0 0 24 24",
          fill: "none",
          stroke: color,
          strokeWidth,
          strokeLinecap: "round",
          strokeLinejoin: "round",
          className,
          "aria-hidden": true,
          ...rest,
        },
        nodes.map(([tag, attrs], index): ReactNode => createElement(tag, { key: index, ...attrs }))
      )
  );
  IconComponent.displayName = displayName;
  return IconComponent as unknown as SidebarIcon;
}

/** Elementary student (learner portrait paired with school backpack) */
const ElementaryStudentIcon = createStudentIcon("ElementaryStudentIcon", [
  ["circle", { cx: "9.5", cy: "8", r: "4.5" }],
  ["path", { d: "M2 21a7.5 7.5 0 0 1 10-7.07" }],
  ["rect", { x: "15", y: "12.5", width: "7", height: "8.5", rx: "2" }],
  ["path", { d: "M17 12.5v-1a1.5 1.5 0 0 1 3 0v1" }],
  ["path", { d: "M15 16.5h7" }],
]);

/** Senior High student (learner portrait paired with specialized track book) */
const SeniorHighStudentIcon = createStudentIcon("SeniorHighStudentIcon", [
  ["circle", { cx: "10", cy: "8", r: "5" }],
  ["path", { d: "M2 21a8 8 0 0 1 10.4-7.63" }],
  ["rect", { x: "14.5", y: "13", width: "7", height: "8", rx: "1.2" }],
  ["path", { d: "M17.5 13v8" }],
]);

/** College student (learner bust wearing graduation mortarboard) */
const CollegeStudentIcon = createStudentIcon("CollegeStudentIcon", [
  ["path", { d: "M12 2 5 5.5 12 9 19 5.5Z" }],
  ["path", { d: "M19 5.5v4" }],
  ["path", { d: "M8 7v2.5a4 4 0 0 0 8 0V7" }],
  ["path", { d: "M4.5 21a7.5 6 0 0 1 15 0" }],
]);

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
  Resolved: CheckCircle2,
  "Resolved Cases": CheckCircle2,
  "Good Moral": Award,
  Department: Building2,
  Departments: Building2,
  Elementary: ElementaryStudentIcon,
  "Junior High": UserRoundPen,
  "Junior High School": UserRoundPen,
  "Senior High": SeniorHighStudentIcon,
  "Senior High School": SeniorHighStudentIcon,
  College: CollegeStudentIcon,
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
