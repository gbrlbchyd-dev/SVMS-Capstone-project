import { useState } from "react";
import AppHeader from "../../components/AppHeader";
import ElementarySideMenu, { SIDEBAR_COLLAPSED_WIDTH } from "./ElementarySideMenu";
import HandbookWorkspace from "../../workspaces/HandbookWorkspace";

export default function ElementaryHandbook() {
  const [hovered, setHovered] = useState(false);

  return (
    <div className="app-container">
      <AppHeader moduleName="Elementary - Student Handbook" accent="#86efac" />
      <div className="lower-layout">
        <ElementarySideMenu
          hovered={hovered}
          onHoverChange={setHovered}
          activeHref="/handbook_elem"
        />
        <main
          className="main-content hb-main-host"
          style={{ marginLeft: SIDEBAR_COLLAPSED_WIDTH }}
        >
          <HandbookWorkspace
            departmentLabel="Elementary Department"
            defaultScope="elementary"
          />
        </main>
      </div>
    </div>
  );
}
