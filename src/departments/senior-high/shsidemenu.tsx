import AdminSidebar, { SIDEBAR_COLLAPSED_WIDTH, SIDEBAR_EXPANDED_WIDTH } from "../../components/AdminSidebar";

export interface ShSideMenuProps {
  hovered?: boolean;
  onHoverChange?: (hovered: boolean) => void;
  expanded?: boolean;
  onToggleExpand?: (expanded: boolean) => void;
  activeHref?: string;
}

export { SIDEBAR_COLLAPSED_WIDTH, SIDEBAR_EXPANDED_WIDTH };

export default function ShSideMenu(props: ShSideMenuProps) {
  return <AdminSidebar variant="senior-high" activePath={props.activeHref} {...props} />;
}
