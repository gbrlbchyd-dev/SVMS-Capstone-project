import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { MoreVertical } from "lucide-react";
import { useModalClosing } from "../lib/useModalClosing";

export interface RowActionMenuItem {
  key: string;
  label: string;
  icon?: ReactNode;
  badge?: string | number;
  tone?: "default" | "danger";
  disabled?: boolean;
  hidden?: boolean;
  onSelect: () => void;
}

export interface RowActionMenuProps {
  items: RowActionMenuItem[];
  ariaLabel?: string;
  title?: string;
  buttonClassName?: string;
  align?: "left" | "right";
  triggerIcon?: ReactNode;
  triggerBadge?: string | number;
}

interface MenuCoords {
  top: number;
  left: number;
  openUpward: boolean;
}

/**
 * Portal-rendered three-dots overflow menu for table rows and panel headers.
 * Prevents clipping inside scroll containers and enforces >= 36px touch targets.
 */
export default function RowActionMenu({
  items,
  ariaLabel = "More actions",
  title = "More actions",
  buttonClassName = "rpt-btn rpt-btn-secondary rpt-btn-sm svms-row-kebab-btn",
  align = "right",
  triggerIcon,
  triggerBadge,
}: RowActionMenuProps) {
  const visibleItems = items.filter((item) => !item.hidden);
  const [open, setOpen] = useState(false);
  const { isClosing, requestClose } = useModalClosing(open, () => setOpen(false), true, 140, false);
  const menuVisible = open || isClosing;
  const [coords, setCoords] = useState<MenuCoords | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const menuWidth = menuRef.current?.offsetWidth || 216;
    const menuHeight = menuRef.current?.offsetHeight || Math.min(340, visibleItems.length * 40 + 14);
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward = spaceBelow < menuHeight + 14 && rect.top > menuHeight + 14;
    const rawTop = openUpward ? rect.top - menuHeight - 6 : rect.bottom + 6;
    const clampedTop = Math.max(8, Math.min(rawTop, window.innerHeight - menuHeight - 8));
    const rawLeft = align === "left" ? rect.left : rect.right - menuWidth;
    const clampedLeft = Math.max(8, Math.min(rawLeft, window.innerWidth - menuWidth - 8));
    setCoords({ top: clampedTop, left: clampedLeft, openUpward });
  }, [align, visibleItems.length]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open || isClosing) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (
        (triggerRef.current && triggerRef.current.contains(target)) ||
        (menuRef.current && menuRef.current.contains(target))
      ) {
        return;
      }
      requestClose();
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        requestClose();
        triggerRef.current?.focus();
      }
    };
    const handleScrollOrResize = (event: Event) => {
      if (menuRef.current && event.target instanceof Node && menuRef.current.contains(event.target)) {
        return;
      }
      requestClose();
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleScrollOrResize);
    window.addEventListener("scroll", handleScrollOrResize, true);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleScrollOrResize);
      window.removeEventListener("scroll", handleScrollOrResize, true);
    };
  }, [isClosing, open, requestClose]);

  if (visibleItems.length === 0) return null;

  const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const buttons = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]:not(:disabled)') || [],
    );
    if (buttons.length === 0) return;
    const currentIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      buttons[(currentIndex + 1) % buttons.length].focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      buttons[(currentIndex - 1 + buttons.length) % buttons.length].focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      buttons[0].focus();
    } else if (event.key === "End") {
      event.preventDefault();
      buttons[buttons.length - 1].focus();
    }
  };

  const menuContent = menuVisible && coords ? (
    <div
      ref={menuRef}
      role="menu"
      aria-label={ariaLabel}
      className={`svms-row-menu${coords.openUpward ? " is-upward" : ""}${isClosing ? " is-closing" : ""}`}
      style={{ top: coords.top, left: coords.left }}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={handleMenuKeyDown}
    >
      {visibleItems.map((item) => (
        <button
          key={item.key}
          type="button"
          role="menuitem"
          disabled={item.disabled || isClosing}
          className={`svms-row-menu-item${item.tone === "danger" ? " is-danger" : ""}`}
          onClick={(e) => {
            e.stopPropagation();
            if (item.disabled || isClosing) return;
            requestClose();
            item.onSelect();
          }}
        >
          <span className="svms-row-menu-item__left">
            {item.icon}
            <span>{item.label}</span>
          </span>
          {item.badge !== undefined && item.badge !== null && item.badge !== "" && (
            <span className="svms-row-menu-item__badge">{item.badge}</span>
          )}
        </button>
      ))}
    </div>
  ) : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={buttonClassName}
        aria-haspopup="menu"
        aria-expanded={open && !isClosing}
        aria-label={ariaLabel}
        title={title}
        onClick={(e) => {
          e.stopPropagation();
          if (open && !isClosing) {
            requestClose();
          } else {
            setOpen(true);
          }
        }}
      >
        {triggerIcon ?? <MoreVertical size={15} aria-hidden="true" />}
        {triggerBadge !== undefined && triggerBadge !== null && triggerBadge !== "" && (
          <span className="svms-kebab-badge">{triggerBadge}</span>
        )}
      </button>
      {typeof document !== "undefined" && menuContent ? createPortal(menuContent, document.body) : null}
    </>
  );
}
