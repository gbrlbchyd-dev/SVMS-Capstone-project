import { useState } from "react";
import AppHeader from "../../components/AppHeader";
import ShSideMenu, { SIDEBAR_COLLAPSED_WIDTH } from "./shsidemenu";
import HandbookManager from "../../workspaces/HandbookManager";

export default function ShHandbook() {
  const [hovered, setHovered] = useState(false);

  return (
    <div className="app-container">
      <AppHeader moduleName="Senior High School - Student Handbook" accent="#bef264" />
      <div className="lower-layout">
        <ShSideMenu
          hovered={hovered}
          onHoverChange={setHovered}
          activeHref="/sh_handbook"
        />
        <main
          className="main-content hm-main-host"
          style={{ marginLeft: SIDEBAR_COLLAPSED_WIDTH }}
        >
          <HandbookManager
            readOnly
            departmentLabel="Senior High School Department"
          />
        </main>
      </div>
    </div>
  );
}
