import AdminSidebar, { SIDEBAR_COLLAPSED_WIDTH, SIDEBAR_EXPANDED_WIDTH } from "../../components/AdminSidebar";

export interface ElementarySideMenuProps {
  hovered?: boolean;
  onHoverChange?: (hovered: boolean) => void;
  expanded?: boolean;
  onToggleExpand?: (expanded: boolean) => void;
  activeHref?: string;
}

export { SIDEBAR_COLLAPSED_WIDTH, SIDEBAR_EXPANDED_WIDTH };

export default function ElementarySideMenu(props: ElementarySideMenuProps) {
  return <AdminSidebar variant="elementary" activePath={props.activeHref} {...props} />;
}
