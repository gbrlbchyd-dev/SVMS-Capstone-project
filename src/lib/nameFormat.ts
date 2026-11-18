/**
 * Formats a person's name while typing or on submission so the beginning of the
 * text and every word after whitespace starts with an uppercase letter, without
 * stripping trailing or in-progress spaces.
 */
export function formatFormalNameInput(value: string): string {
  return value.replace(/(^|\s+)(\p{Ll})/gu, (_match, prefix: string, letter: string) => {
    return `${prefix}${letter.toUpperCase()}`;
  });
}

/**
 * Normalizes a text input event value into formal name capitalization while
 * preserving the caret position when editing inside an existing name.
 */
export function handleFormalNameInput(
  target: HTMLInputElement,
  onValue: (formatted: string) => void,
): void {
  const raw = target.value;
  const formatted = formatFormalNameInput(raw);
  if (formatted !== raw) {
    const selectionStart = target.selectionStart;
    const selectionEnd = target.selectionEnd;
    target.value = formatted;
    if (selectionStart !== null && selectionEnd !== null) {
      target.setSelectionRange(selectionStart, selectionEnd);
    }
  }
  onValue(formatted);
}
