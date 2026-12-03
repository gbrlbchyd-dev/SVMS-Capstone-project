import type { ReactNode } from "react";
import { CollegeRoute } from "../../routes/RouteGuards";

export default function CollegeReportsLayout({ children }: { children: ReactNode }) {
  return <CollegeRoute>{children}</CollegeRoute>;
}
