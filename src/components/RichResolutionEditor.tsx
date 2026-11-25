import React, { useCallback, useEffect, useRef, useState } from "react";
import UnifiedSelect from "./UnifiedSelect";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Indent,
  Italic,
  List,
  ListOrdered,
  Outdent,
  RemoveFormatting,
  RotateCcw,
  Underline,
} from "lucide-react";

export interface RichResolutionEditorProps {
  id?: string;
  valueHtml: string;
  onChangeHtml: (html: string) => void;
  onResetTemplate?: () => void;
}

const FONT_SIZE_OPTIONS = [9, 10, 11, 12, 13, 14, 16, 18];
const LINE_SPACING_OPTIONS = [
  { label: "Single (1.0)", value: "1.15" },
  { label: "Standard (1.35)", value: "1.35" },
  { label: "1.5 Lines", value: "1.5" },
  { label: "Double (2.0)", value: "1.9" },
];
const PARAGRAPH_SPACING_OPTIONS = [
  { label: "Tight (4pt)", value: "4" },
  { label: "Normal (8pt)", value: "8" },
  { label: "Wide (12pt)", value: "12" },
];

type ParagraphAlign = "left" | "center" | "right" | "justify";

interface ToolbarActiveState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  align: ParagraphAlign;
  fontSizePt: number;
  lineHeight: string;
  paraSpacingPt: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Converts legacy plain-text with leading tabs into Word-style HTML paragraphs if needed. */
export function normalizeNarrativeToHtml(raw: string): string {
  const trimmed = String(raw || "");
  if (!trimmed.trim()) return "<p><br></p>";
  if (/<(p|div|strong|b|em|i|u|span|ul|ol|li)\b/i.test(trimmed)) {
    return trimmed;
  }
  return trimmed
    .split(/\r?\n/)
    .map((line) => {
      if (!line.trim()) return "";
      const indentMatch = line.match(/^([\t ]+)/);
      const leading = indentMatch ? indentMatch[1] : "";
      let tabsHtml = "";
      for (const ch of leading) {
        tabsHtml +=
          ch === "\t"
            ? '<span class="res-tab-stop" data-tab="1">&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;</span>'
            : "&nbsp;";
      }
      return `<p style="line-height: 1.35; margin-bottom: 8pt;">${tabsHtml}${escapeHtml(
        line.slice(leading.length),
      )}</p>`;
    })
    .filter(Boolean)
    .join("");
}

/** Extracts plain text content from HTML for validation checks. */
export function extractNarrativePlainText(htmlOrText: string): string {
  if (!htmlOrText) return "";
  if (typeof DOMParser === "undefined") {
    return htmlOrText.replace(/<[^>]+>/g, " ").trim();
  }
  const doc = new DOMParser().parseFromString(htmlOrText, "text/html");
  return (doc.body.textContent || "").replace(/\u00A0/g, " ").trim();
}

export const RichResolutionEditor: React.FC<RichResolutionEditorProps> = ({
  id,
  valueHtml,
  onChangeHtml,
  onResetTemplate,
}) => {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const lastExternalHtmlRef = useRef<string>("");
  const [toolbarState, setToolbarState] = useState<ToolbarActiveState>({
    bold: false,
    italic: false,
    underline: false,
    align: "left",
    fontSizePt: 11,
    lineHeight: "1.35",
    paraSpacingPt: "8",
  });

  // Sync external programmatic updates (student switch / preset change / template reset) into contentEditable
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const normalized = normalizeNarrativeToHtml(valueHtml);
    if (normalized !== lastExternalHtmlRef.current && el.innerHTML !== normalized) {
      el.innerHTML = normalized;
    }
    lastExternalHtmlRef.current = normalized;
  }, [valueHtml]);

  const emitChange = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    const html = el.innerHTML;
    lastExternalHtmlRef.current = html;
    onChangeHtml(html);
  }, [onChangeHtml]);

  const findBlockParagraphs = useCallback((): HTMLElement[] => {
    const el = editorRef.current;
    if (!el) return [];
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return [];
    const range = sel.getRangeAt(0);
    if (!el.contains(range.commonAncestorContainer)) return [];

    const blockTags = new Set(["P", "DIV", "LI", "H1", "H2", "H3", "H4", "BLOCKQUOTE"]);
    const collected = new Set<HTMLElement>();

    const walkUpToBlock = (node: Node | null): HTMLElement | null => {
      let cur: Node | null = node;
      while (cur && cur !== el) {
        if (cur instanceof HTMLElement && blockTags.has(cur.tagName)) {
          return cur;
        }
        cur = cur.parentNode;
      }
      return null;
    };

    const startBlock = walkUpToBlock(range.startContainer);
    const endBlock = walkUpToBlock(range.endContainer);
    if (startBlock) collected.add(startBlock);
    if (endBlock) collected.add(endBlock);

    if (range.startContainer === el) {
      Array.from(el.children).forEach((child) => {
        if (child instanceof HTMLElement && range.intersectsNode(child)) {
          collected.add(child);
        }
      });
    } else {
      el.querySelectorAll("p, div, li").forEach((node) => {
        if (node instanceof HTMLElement && node.parentElement === el && range.intersectsNode(node)) {
          collected.add(node);
        }
      });
    }

    if (collected.size === 0 && el.firstElementChild instanceof HTMLElement) {
      collected.add(el.firstElementChild);
    }
    return Array.from(collected);
  }, []);

  const refreshToolbarState = useCallback(() => {
    const el = editorRef.current;
    const sel = window.getSelection();
    if (!el || !sel || sel.rangeCount === 0 || !el.contains(sel.anchorNode)) return;

    let bold = false;
    let italic = false;
    let underline = false;
    try {
      bold = document.queryCommandState("bold");
      italic = document.queryCommandState("italic");
      underline = document.queryCommandState("underline");
    } catch {
      // Ignore queryCommandState errors in detached DOM
    }

    let fontSizePt = 11;
    let anchorElem =
      sel.anchorNode instanceof HTMLElement ? sel.anchorNode : sel.anchorNode?.parentElement;
    while (anchorElem && anchorElem !== el) {
      const fs = anchorElem.style?.fontSize;
      if (fs) {
        const parsed = parseFloat(fs);
        if (Number.isFinite(parsed) && parsed > 0) {
          fontSizePt = Math.round(fs.endsWith("px") ? parsed * 0.75 : parsed);
          break;
        }
      }
      anchorElem = anchorElem.parentElement;
    }

    const blocks = findBlockParagraphs();
    const firstBlock = blocks[0];
    let align: ParagraphAlign = "left";
    let lineHeight = "1.35";
    let paraSpacingPt = "8";

    if (firstBlock) {
      const ta = firstBlock.style.textAlign as ParagraphAlign;
      if (ta === "center" || ta === "right" || ta === "justify" || ta === "left") {
        align = ta;
      }
      if (firstBlock.style.lineHeight) {
        lineHeight = firstBlock.style.lineHeight;
      }
      if (firstBlock.style.marginBottom) {
        const mb = parseFloat(firstBlock.style.marginBottom);
        if (Number.isFinite(mb)) paraSpacingPt = String(Math.round(mb));
      }
    }

    setToolbarState({
      bold,
      italic,
      underline,
      align,
      fontSizePt,
      lineHeight,
      paraSpacingPt,
    });
  }, [findBlockParagraphs]);

  useEffect(() => {
    const onSelectionChange = () => refreshToolbarState();
    document.addEventListener("selectionchange", onSelectionChange);
    return () => document.removeEventListener("selectionchange", onSelectionChange);
  }, [refreshToolbarState]);

  const execFormatCommand = (command: string, value?: string) => {
    editorRef.current?.focus();
    document.execCommand("styleWithCSS", false, "true");
    document.execCommand(command, false, value);
    emitChange();
    refreshToolbarState();
  };

  const applyFontSizePt = (sizePt: number) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;

    const range = sel.getRangeAt(0);
    if (!el.contains(range.commonAncestorContainer)) return;

    if (range.collapsed) {
      // Insert a zero-width placeholder span so subsequent typing uses chosen font size cleanly
      const span = document.createElement("span");
      span.style.fontSize = `${sizePt}pt`;
      const zwsp = document.createTextNode("\u200B");
      span.appendChild(zwsp);
      range.insertNode(span);
      const nextRange = document.createRange();
      nextRange.setStart(zwsp, 1);
      nextRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(nextRange);
    } else {
      // Wrap selection cleanly via styleWithCSS fontSize marker then replace <font> / inline size with exact pt span
      document.execCommand("styleWithCSS", false, "false");
      document.execCommand("fontSize", false, "7");
      el.querySelectorAll('font[size="7"]').forEach((fontNode) => {
        const span = document.createElement("span");
        span.style.fontSize = `${sizePt}pt`;
        while (fontNode.firstChild) {
          span.appendChild(fontNode.firstChild);
        }
        fontNode.parentNode?.replaceChild(span, fontNode);
      });
    }

    setToolbarState((prev) => ({ ...prev, fontSizePt: sizePt }));
    emitChange();
    refreshToolbarState();
  };

  const applyParagraphAlignment = (align: ParagraphAlign) => {
    editorRef.current?.focus();
    const blocks = findBlockParagraphs();
    if (blocks.length > 0) {
      blocks.forEach((b) => {
        b.style.textAlign = align;
      });
    } else {
      const cmdMap: Record<ParagraphAlign, string> = {
        left: "justifyLeft",
        center: "justifyCenter",
        right: "justifyRight",
        justify: "justifyFull",
      };
      document.execCommand(cmdMap[align], false);
    }
    setToolbarState((prev) => ({ ...prev, align }));
    emitChange();
  };

  const applyParagraphIndentDelta = (deltaPx: number) => {
    editorRef.current?.focus();
    const blocks = findBlockParagraphs();
    blocks.forEach((b) => {
      const current = parseFloat(b.style.paddingLeft || "0") || 0;
      const next = Math.max(0, Math.min(180, current + deltaPx));
      b.style.paddingLeft = next > 0 ? `${next}pt` : "";
    });
    emitChange();
  };

  const applyLineHeight = (lineHeight: string) => {
    editorRef.current?.focus();
    const el = editorRef.current;
    if (!el) return;
    const blocks = findBlockParagraphs();
    const targets = blocks.length > 0 ? blocks : (Array.from(el.children) as HTMLElement[]);
    targets.forEach((b) => {
      b.style.lineHeight = lineHeight;
    });
    setToolbarState((prev) => ({ ...prev, lineHeight }));
    emitChange();
  };

  const applyParagraphSpacing = (spacingPt: string) => {
    editorRef.current?.focus();
    const el = editorRef.current;
    if (!el) return;
    const blocks = findBlockParagraphs();
    const targets = blocks.length > 0 ? blocks : (Array.from(el.children) as HTMLElement[]);
    targets.forEach((b) => {
      b.style.marginBottom = `${spacingPt}pt`;
    });
    setToolbarState((prev) => ({ ...prev, paraSpacingPt: spacingPt }));
    emitChange();
  };

  const insertTabStopAtCaret = () => {
    const el = editorRef.current;
    const sel = window.getSelection();
    if (!el || !sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (!el.contains(range.commonAncestorContainer)) return;

    range.deleteContents();
    const tabSpan = document.createElement("span");
    tabSpan.className = "res-tab-stop";
    tabSpan.setAttribute("data-tab", "1");
    tabSpan.textContent = "\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0";
    range.insertNode(tabSpan);

    const afterRange = document.createRange();
    afterRange.setStartAfter(tabSpan);
    afterRange.collapse(true);
    sel.removeAllRanges();
    sel.addRange(afterRange);
    emitChange();
  };

  const removeLeadingTabOrIndent = () => {
    const el = editorRef.current;
    const sel = window.getSelection();
    if (!el || !sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    const blocks = findBlockParagraphs();
    const currentBlock = blocks[0];

    // If caret sits right after a tab span, remove it first
    const container = range.startContainer;
    if (
      container instanceof HTMLElement &&
      container.previousElementSibling?.getAttribute("data-tab") === "1"
    ) {
      container.previousElementSibling.remove();
      emitChange();
      return;
    }
    if (
      container.nodeType === Node.TEXT_NODE &&
      range.startOffset === 0 &&
      container.previousSibling instanceof HTMLElement &&
      container.previousSibling.getAttribute("data-tab") === "1"
    ) {
      container.previousSibling.remove();
      emitChange();
      return;
    }

    if (currentBlock) {
      const firstTab = currentBlock.querySelector(':scope > span[data-tab="1"]');
      if (firstTab) {
        firstTab.remove();
        emitChange();
        return;
      }
      applyParagraphIndentDelta(-24);
    }
  };

  const handleEditorKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Tab") {
      event.preventDefault();
      if (event.shiftKey) {
        removeLeadingTabOrIndent();
      } else {
        insertTabStopAtCaret();
      }
      return;
    }
    if ((event.ctrlKey || event.metaKey) && !event.altKey) {
      const key = event.key.toLowerCase();
      if (key === "b") {
        event.preventDefault();
        execFormatCommand("bold");
      } else if (key === "i") {
        event.preventDefault();
        execFormatCommand("italic");
      } else if (key === "u") {
        event.preventDefault();
        execFormatCommand("underline");
      }
    }
  };

  return (
    <div className="res-word-shell">
      <div className="res-word-toolbar" role="toolbar" aria-label="Resolution formatting toolbar">
        <div className="res-word-region" role="group" aria-label="Typography and font formatting">
          <span className="res-word-region__label">Format</span>
          <div className="res-word-group">
            <UnifiedSelect
              compact
              preserveFocus
              className="res-word-select"
              aria-label="Font size"
              title="Font Size (pt)"
              value={String(toolbarState.fontSizePt)}
              onChange={(e) => applyFontSizePt(Number(e.target.value))}
            >
              {FONT_SIZE_OPTIONS.map((pt) => (
                <option key={pt} value={pt}>
                  {pt} pt
                </option>
              ))}
            </UnifiedSelect>

            <button
              type="button"
              className={`res-word-btn${toolbarState.bold ? " is-active" : ""}`}
              title="Bold (Ctrl+B)"
              onMouseDown={(e) => {
                e.preventDefault();
                execFormatCommand("bold");
              }}
            >
              <Bold size={14} />
            </button>
            <button
              type="button"
              className={`res-word-btn${toolbarState.italic ? " is-active" : ""}`}
              title="Italic (Ctrl+I)"
              onMouseDown={(e) => {
                e.preventDefault();
                execFormatCommand("italic");
              }}
            >
              <Italic size={14} />
            </button>
            <button
              type="button"
              className={`res-word-btn${toolbarState.underline ? " is-active" : ""}`}
              title="Underline (Ctrl+U)"
              onMouseDown={(e) => {
                e.preventDefault();
                execFormatCommand("underline");
              }}
            >
              <Underline size={14} />
            </button>
            <button
              type="button"
              className="res-word-btn"
              title="Clear inline formatting"
              onMouseDown={(e) => {
                e.preventDefault();
                execFormatCommand("removeFormat");
              }}
            >
              <RemoveFormatting size={14} />
            </button>
          </div>
        </div>

        <div className="res-word-region" role="group" aria-label="Paragraph alignment">
          <span className="res-word-region__label">Align</span>
          <div className="res-word-group">
            <button
              type="button"
              className={`res-word-btn${toolbarState.align === "left" ? " is-active" : ""}`}
              title="Align Left"
              onMouseDown={(e) => {
                e.preventDefault();
                applyParagraphAlignment("left");
              }}
            >
              <AlignLeft size={14} />
            </button>
            <button
              type="button"
              className={`res-word-btn${toolbarState.align === "center" ? " is-active" : ""}`}
              title="Center"
              onMouseDown={(e) => {
                e.preventDefault();
                applyParagraphAlignment("center");
              }}
            >
              <AlignCenter size={14} />
            </button>
            <button
              type="button"
              className={`res-word-btn${toolbarState.align === "right" ? " is-active" : ""}`}
              title="Align Right"
              onMouseDown={(e) => {
                e.preventDefault();
                applyParagraphAlignment("right");
              }}
            >
              <AlignRight size={14} />
            </button>
            <button
              type="button"
              className={`res-word-btn${toolbarState.align === "justify" ? " is-active" : ""}`}
              title="Justify"
              onMouseDown={(e) => {
                e.preventDefault();
                applyParagraphAlignment("justify");
              }}
            >
              <AlignJustify size={14} />
            </button>
          </div>
        </div>

        <div className="res-word-region" role="group" aria-label="Indentation and lists">
          <span className="res-word-region__label">Lists &amp; Indent</span>
          <div className="res-word-group">
            <button
              type="button"
              className="res-word-btn"
              title="Insert Tab Indent (or press Tab)"
              onMouseDown={(e) => {
                e.preventDefault();
                insertTabStopAtCaret();
              }}
            >
              <Indent size={14} />
            </button>
            <button
              type="button"
              className="res-word-btn"
              title="Decrease Indent (Shift+Tab)"
              onMouseDown={(e) => {
                e.preventDefault();
                removeLeadingTabOrIndent();
              }}
            >
              <Outdent size={14} />
            </button>
            <button
              type="button"
              className="res-word-btn"
              title="Bulleted List"
              onMouseDown={(e) => {
                e.preventDefault();
                execFormatCommand("insertUnorderedList");
              }}
            >
              <List size={14} />
            </button>
            <button
              type="button"
              className="res-word-btn"
              title="Numbered List"
              onMouseDown={(e) => {
                e.preventDefault();
                execFormatCommand("insertOrderedList");
              }}
            >
              <ListOrdered size={14} />
            </button>
          </div>
        </div>

        <div className="res-word-region" role="group" aria-label="Line and paragraph spacing">
          <span className="res-word-region__label">Spacing</span>
          <div className="res-word-group">
            <UnifiedSelect
              compact
              preserveFocus
              className="res-word-select"
              aria-label="Line spacing"
              title="Line Spacing"
              value={toolbarState.lineHeight}
              onChange={(e) => applyLineHeight(e.target.value)}
            >
              {LINE_SPACING_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  LS: {opt.label}
                </option>
              ))}
            </UnifiedSelect>
            <UnifiedSelect
              compact
              preserveFocus
              className="res-word-select"
              aria-label="Paragraph spacing"
              title="Space After Paragraph"
              value={toolbarState.paraSpacingPt}
              onChange={(e) => applyParagraphSpacing(e.target.value)}
            >
              {PARAGRAPH_SPACING_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  Gap: {opt.label}
                </option>
              ))}
            </UnifiedSelect>
          </div>
        </div>

        {onResetTemplate && (
          <div className="res-word-region res-word-region--reset">
            <span className="res-word-region__label">Template</span>
            <button
              type="button"
              className="res-word-reset-btn"
              title="Restore formal letter template with auto-bolded student & offense terms"
              onClick={onResetTemplate}
            >
              <RotateCcw size={12} />
              <span>Reset Formal Template</span>
            </button>
          </div>
        )}
      </div>

      <div
        id={id}
        ref={editorRef}
        className="res-word-surface"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        onInput={emitChange}
        onKeyDown={handleEditorKeyDown}
        onMouseUp={refreshToolbarState}
        onKeyUp={refreshToolbarState}
      />
    </div>
  );
};
