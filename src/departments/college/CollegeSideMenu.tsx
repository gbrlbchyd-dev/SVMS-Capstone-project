import AdminSidebar, { SIDEBAR_COLLAPSED_WIDTH, SIDEBAR_EXPANDED_WIDTH } from "../../components/AdminSidebar";

export interface CollegeSideMenuProps {
  hovered?: boolean;
  onHoverChange?: (hovered: boolean) => void;
  expanded?: boolean;
  onToggleExpand?: (expanded: boolean) => void;
  activeHref?: string;
}

export { SIDEBAR_COLLAPSED_WIDTH, SIDEBAR_EXPANDED_WIDTH };

export default function CollegeSideMenu(props: CollegeSideMenuProps) {
  return <AdminSidebar variant="college" activePath={props.activeHref} {...props} />;
}
