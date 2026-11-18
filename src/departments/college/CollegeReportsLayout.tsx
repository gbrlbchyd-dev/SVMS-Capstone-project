import type { ReactNode } from "react";
import CollegeSideMenu from "./CollegeSideMenu";

export default function CollegeReportsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <style>{`
        .sve-sidebar:not(.admin-sidebar),
        .inv-sidebar:not(.admin-sidebar),
        .if-sidebar:not(.admin-sidebar) { display: none !important; }
      `}</style>
      <CollegeSideMenu />
      {children}
    </>
  );
}
