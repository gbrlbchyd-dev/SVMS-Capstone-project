import React, {
  Children,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

export interface UnifiedSelectOption {
  value: string;
  label: string;
  disabled?: boolean;
  group?: string;
}

export interface UnifiedSelectChangeEvent {
  target: { value: string; name?: string; id?: string };
  currentTarget: { value: string; name?: string; id?: string };
}

export interface UnifiedSelectProps {
  value?: string | number;
  defaultValue?: string | number;
  onChange?: (event: UnifiedSelectChangeEvent) => void;
  onValueChange?: (value: string) => void;
  children?: ReactNode;
  options?: UnifiedSelectOption[];
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  id?: string;
  name?: string;
  className?: string;
  menuClassName?: string;
  style?: CSSProperties;
  title?: string;
  tabIndex?: number;
  "aria-label"?: string;
  compact?: boolean;
  align?: "left" | "right";
  preserveFocus?: boolean;
  onMouseDown?: (event: React.MouseEvent<HTMLButtonElement>) => void;
}

function extractTextContent(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractTextContent).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractTextContent(node.props.children);
  }
  return "";
}

function flattenOptions(children: ReactNode, group?: string): UnifiedSelectOption[] {
  const result: UnifiedSelectOption[] = [];
  Children.forEach(children, (child) => {
    if (!isValidElement<Record<string, unknown>>(child)) return;

    if (child.type === "optgroup") {
      const groupLabel = typeof child.props.label === "string" ? child.props.label : undefined;
      result.push(...flattenOptions(child.props.children as ReactNode, groupLabel));
      return;
    }

    if (child.type === "option") {
      const label = extractTextContent(child.props.children as ReactNode).trim();
      const rawValue =
        child.props.value !== undefined && child.props.value !== null
          ? String(child.props.value)
          : label;
      result.push({
        value: rawValue,
        label: label || rawValue,
        disabled: Boolean(child.props.disabled),
        group,
      });
      return;
    }

    if (child.props && "children" in child.props) {
      result.push(...flattenOptions(child.props.children as ReactNode, group));
    }
  });
  return result;
}

const CLOSE_DURATION_MS = 155;

export function UnifiedSelect({
  value,
  defaultValue,
  onChange,
  onValueChange,
  children,
  options: optionsProp,
  placeholder,
  disabled = false,
  id,
  name,
  className = "",
  menuClassName = "",
  style,
  title,
  tabIndex,
  "aria-label": ariaLabel,
  compact,
  align = "left",
  preserveFocus = false,
  onMouseDown,
}: UnifiedSelectProps) {
  const listId = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const typeBufferRef = useRef("");
  const typeTimerRef = useRef<number | null>(null);

  const parsedOptions = useMemo(
    () => (optionsProp ? optionsProp : flattenOptions(children)),
    [optionsProp, children],
  );

  const isControlled = value !== undefined;
  const [internalValue, setInternalValue] = useState<string>(() => {
    if (defaultValue !== undefined) return String(defaultValue);
    return parsedOptions[0]?.value ?? "";
  });

  const currentValue = isControlled ? String(value ?? "") : internalValue;
  const [isOpen, setIsOpen] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState<number>(-1);
  const [coords, setCoords] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    minWidth: number;
    maxWidth: number;
    maxHeight: number;
    placement: "bottom" | "top";
  }>({
    top: 0,
    left: 0,
    minWidth: 160,
    maxWidth: 360,
    maxHeight: 260,
    placement: "bottom",
  });

  const isCompactMode = useMemo(() => {
    if (compact !== undefined) return compact;
    return /\b(res-word-select|incident-notify__dept-select|compact)\b/.test(className);
  }, [compact, className]);

  const selectedOption = useMemo(
    () => parsedOptions.find((opt) => opt.value === currentValue) || null,
    [parsedOptions, currentValue],
  );

  const displayLabel = selectedOption?.label || placeholder || parsedOptions[0]?.label || "Select...";
  const isPlaceholderShown =
    (!selectedOption && Boolean(placeholder)) ||
    (selectedOption?.value === "" && /^(select|choose|--)/i.test(selectedOption.label));

  const updateMenuPosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 8;
    const gap = 6;
    const spaceBelow = vh - rect.bottom - margin - gap;
    const spaceAbove = rect.top - margin - gap;

    const estimatedMenuHeight = Math.min(280, Math.max(88, parsedOptions.length * 36 + 16));
    const flipTop = spaceBelow < Math.min(210, estimatedMenuHeight) && spaceAbove > spaceBelow;
    const maxHeight = Math.max(120, Math.min(290, flipTop ? spaceAbove : spaceBelow));
    const desiredMinWidth = Math.max(rect.width, isCompactMode ? 136 : 168);
    const maxWidth = Math.min(Math.max(desiredMinWidth, 280), vw - margin * 2);

    let left = align === "right" ? rect.right - desiredMinWidth : rect.left;
    left = Math.max(margin, Math.min(left, vw - desiredMinWidth - margin));

    if (flipTop) {
      setCoords({
        bottom: Math.max(margin, vh - rect.top + gap),
        left,
        minWidth: desiredMinWidth,
        maxWidth,
        maxHeight,
        placement: "top",
      });
    } else {
      setCoords({
        top: Math.min(vh - margin, rect.bottom + gap),
        left,
        minWidth: desiredMinWidth,
        maxWidth,
        maxHeight,
        placement: "bottom",
      });
    }
  }, [align, isCompactMode, parsedOptions.length]);

  const clearCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const openMenu = useCallback(() => {
    if (disabled || parsedOptions.length === 0) return;
    clearCloseTimer();
    setIsClosing(false);
    setIsOpen(true);
    const selectedIdx = parsedOptions.findIndex((o) => o.value === currentValue && !o.disabled);
    const firstEnabledIdx = parsedOptions.findIndex((o) => !o.disabled);
    setHighlightedIdx(selectedIdx >= 0 ? selectedIdx : firstEnabledIdx);
  }, [currentValue, disabled, parsedOptions]);

  const closeMenu = useCallback((restoreFocus = false) => {
    if (!isOpen || isClosing) return;
    setIsClosing(true);
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setIsOpen(false);
      setIsClosing(false);
      closeTimerRef.current = null;
    }, CLOSE_DURATION_MS);
    if (restoreFocus && !preserveFocus) {
      triggerRef.current?.focus();
    }
  }, [isOpen, isClosing, preserveFocus]);

  const commitValue = useCallback(
    (nextVal: string) => {
      if (!isControlled) {
        setInternalValue(nextVal);
      }
      const syntheticEvent: UnifiedSelectChangeEvent = {
        target: { value: nextVal, name, id },
        currentTarget: { value: nextVal, name, id },
      };
      onChange?.(syntheticEvent);
      onValueChange?.(nextVal);
      closeMenu(!preserveFocus);
    },
    [closeMenu, id, isControlled, name, onChange, onValueChange, preserveFocus],
  );

  useLayoutEffect(() => {
    if (!isOpen) return;
    updateMenuPosition();
    const handleReposition = () => updateMenuPosition();
    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);
    return () => {
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
    };
  }, [isOpen, updateMenuPosition]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      closeMenu(false);
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [isOpen, closeMenu]);

  useEffect(() => {
    return () => {
      clearCloseTimer();
      if (typeTimerRef.current !== null) window.clearTimeout(typeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isOpen || highlightedIdx < 0 || !menuRef.current) return;
    const activeEl = menuRef.current.querySelector<HTMLElement>(
      `[data-svms-opt-idx="${highlightedIdx}"]`,
    );
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [isOpen, highlightedIdx]);

  const moveHighlight = (delta: 1 | -1) => {
    if (!parsedOptions.length) return;
    let next = highlightedIdx;
    for (let i = 0; i < parsedOptions.length; i++) {
      next = (next + delta + parsedOptions.length) % parsedOptions.length;
      if (!parsedOptions[next].disabled) {
        setHighlightedIdx(next);
        return;
      }
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!isOpen) openMenu();
      else moveHighlight(1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!isOpen) openMenu();
      else moveHighlight(-1);
    } else if (event.key === "Home" && isOpen) {
      event.preventDefault();
      const idx = parsedOptions.findIndex((o) => !o.disabled);
      if (idx >= 0) setHighlightedIdx(idx);
    } else if (event.key === "End" && isOpen) {
      event.preventDefault();
      for (let i = parsedOptions.length - 1; i >= 0; i--) {
        if (!parsedOptions[i].disabled) {
          setHighlightedIdx(i);
          break;
        }
      }
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (!isOpen) {
        openMenu();
      } else if (highlightedIdx >= 0 && parsedOptions[highlightedIdx] && !parsedOptions[highlightedIdx].disabled) {
        commitValue(parsedOptions[highlightedIdx].value);
      } else {
        closeMenu(true);
      }
    } else if (event.key === "Escape" && isOpen) {
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
    } else if (event.key === "Tab" && isOpen) {
      closeMenu(false);
    } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const nextBuffer = (typeBufferRef.current + event.key).toLowerCase();
      typeBufferRef.current = nextBuffer;
      if (typeTimerRef.current !== null) window.clearTimeout(typeTimerRef.current);
      typeTimerRef.current = window.setTimeout(() => {
        typeBufferRef.current = "";
      }, 650);

      const matchIdx = parsedOptions.findIndex(
        (o) => !o.disabled && o.label.toLowerCase().startsWith(nextBuffer),
      );
      if (matchIdx >= 0) {
        if (isOpen) {
          setHighlightedIdx(matchIdx);
        } else {
          commitValue(parsedOptions[matchIdx].value);
        }
      }
    }
  };

  const shouldOpenMenu = isOpen;
  void shouldOpenMenu;

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        name={name}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={isOpen && !isClosing}
        aria-controls={isOpen ? listId : undefined}
        aria-label={ariaLabel}
        disabled={disabled}
        title={title}
        tabIndex={tabIndex}
        style={style}
        className={`svms-dd-trigger ${isCompactMode ? "is-compact" : ""} ${
          isOpen && !isClosing ? "is-open" : ""
        } ${isPlaceholderShown ? "is-placeholder" : ""} ${className}`.trim()}
        onMouseDown={(event) => {
          if (preserveFocus) event.preventDefault();
          onMouseDown?.(event);
        }}
        onClick={() => {
          if (disabled) return;
          if (isOpen && !isClosing) closeMenu(false);
          else openMenu();
        }}
        onKeyDown={handleKeyDown}
      >
        <span className="svms-dd-value">{displayLabel}</span>
        <ChevronDown
          size={isCompactMode ? 13 : 15}
          strokeWidth={2}
          className="svms-dd-chevron"
          aria-hidden="true"
        />
      </button>

      {isOpen &&
        createPortal(
          <div
            ref={menuRef}
            id={listId}
            role="listbox"
            data-svms-dd-portal="true"
            className={`svms-dd-menu ${isCompactMode ? "is-compact" : ""} ${
              coords.placement === "top" ? "is-top" : "is-bottom"
            } ${isClosing ? "is-closing" : "is-opening"} ${menuClassName}`.trim()}
            style={{
              top: coords.top,
              bottom: coords.bottom,
              left: coords.left,
              minWidth: coords.minWidth,
              maxWidth: coords.maxWidth,
              maxHeight: coords.maxHeight,
            }}
            onMouseDown={(event) => {
              if (preserveFocus) event.preventDefault();
              event.stopPropagation();
            }}
          >
            {parsedOptions.reduce<Array<{ opt: (typeof parsedOptions)[number]; showGroup: boolean; groupSeen: string }>>(
              (acc, opt) => {
                const prevSeen = acc.length > 0 ? acc[acc.length - 1].groupSeen : "";
                const showGroup = Boolean(opt.group && opt.group !== prevSeen);
                acc.push({ opt, showGroup, groupSeen: opt.group || prevSeen });
                return acc;
              },
              [],
            ).map(({ opt, showGroup }, index) => {
              const isSelected = opt.value === currentValue;
              const isActive = index === highlightedIdx;
              return (
                <React.Fragment key={`${opt.value}-${index}`}>
                  {showGroup && (
                    <div className="svms-dd-group-label" role="presentation">
                      {opt.group}
                    </div>
                  )}
                  <button
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={opt.disabled}
                    data-svms-opt-idx={index}
                    className={`svms-dd-option ${isSelected ? "is-selected" : ""} ${
                      isActive ? "is-highlighted" : ""
                    }`}
                    onMouseEnter={() => {
                      if (!opt.disabled) setHighlightedIdx(index);
                    }}
                    onMouseDown={(event) => {
                      if (preserveFocus) event.preventDefault();
                    }}
                    onClick={() => {
                      if (!opt.disabled) commitValue(opt.value);
                    }}
                  >
                    <span className="svms-dd-option-text">{opt.label}</span>
                    {isSelected && (
                      <Check
                        size={14}
                        strokeWidth={2.4}
                        className="svms-dd-check"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                </React.Fragment>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}

export default UnifiedSelect;
