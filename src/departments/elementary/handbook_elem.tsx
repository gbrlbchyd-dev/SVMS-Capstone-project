import { useState } from "react";
import AppHeader from "../../components/AppHeader";
import ElementarySideMenu, { SIDEBAR_COLLAPSED_WIDTH } from "./ElementarySideMenu";
import HandbookManager from "../../workspaces/HandbookManager";

export default function ElementaryHandbook() {
  const [hovered, setHovered] = useState(false);

  return (
    <div className="app-container">
      <AppHeader moduleName="Elementary - Student Handbook" accent="#12472d" />
      <div className="lower-layout">
        <ElementarySideMenu
          hovered={hovered}
          onHoverChange={setHovered}
          activeHref="/handbook_elem"
        />
        <main
          className="main-content hm-main-host"
          style={{ marginLeft: SIDEBAR_COLLAPSED_WIDTH }}
        >
          <HandbookManager
            readOnly
            departmentLabel="Elementary Department"
          />
        </main>
      </div>
    </div>
  );
}
