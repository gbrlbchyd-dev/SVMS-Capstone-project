import AdminSidebar, { SIDEBAR_COLLAPSED_WIDTH, SIDEBAR_EXPANDED_WIDTH } from "../../components/AdminSidebar";

export interface JuniorHighSidebarProps {
  activeHref?: string;
  expanded?: boolean;
  onToggleExpand?: (expanded: boolean) => void;
  hovered?: boolean;
  onHoverChange?: (hovered: boolean) => void;
}

export { SIDEBAR_COLLAPSED_WIDTH, SIDEBAR_EXPANDED_WIDTH };

export default function JuniorHighSidebar({ activeHref, ...rest }: JuniorHighSidebarProps) {
  return <AdminSidebar variant="junior-high" activePath={activeHref} {...rest} />;
}
