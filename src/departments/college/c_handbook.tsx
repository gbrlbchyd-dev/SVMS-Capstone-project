import { useState } from "react";
import AppHeader from "../../components/AppHeader";
import CollegeSideMenu, { SIDEBAR_COLLAPSED_WIDTH } from "./CollegeSideMenu";
import HandbookWorkspace from "../../workspaces/HandbookWorkspace";

export default function CollegeHandbook() {
  const [hovered, setHovered] = useState(false);

  return (
    <div className="app-container">
      <AppHeader moduleName="College - Student Handbook" accent="#6ee7b7" />
      <div className="lower-layout">
        <CollegeSideMenu
          hovered={hovered}
          onHoverChange={setHovered}
          activeHref="/c_handbook"
        />
        <main
          className="main-content hb-main-host"
          style={{ marginLeft: SIDEBAR_COLLAPSED_WIDTH }}
        >
          <HandbookWorkspace
            departmentLabel="College / Higher Education Department"
            defaultScope="college"
          />
        </main>
      </div>
    </div>
  );
}
