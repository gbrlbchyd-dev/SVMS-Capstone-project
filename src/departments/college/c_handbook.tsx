import { useState } from "react";
import AppHeader from "../../components/AppHeader";
import CollegeSideMenu, { SIDEBAR_COLLAPSED_WIDTH } from "./CollegeSideMenu";
import HandbookManager from "../../workspaces/HandbookManager";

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
          className="main-content hm-main-host"
          style={{ marginLeft: SIDEBAR_COLLAPSED_WIDTH }}
        >
          <HandbookManager
            readOnly
            departmentLabel="College / Higher Education Department"
          />
        </main>
      </div>
    </div>
  );
}
