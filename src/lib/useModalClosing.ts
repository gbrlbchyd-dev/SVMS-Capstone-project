import { useCallback, useEffect, useRef, useState } from "react";

/** Manages animated exit transitions (`is-closing`) and Escape key handling before invoking `onClose`. */
export function useModalClosing(
  isOpen: boolean,
  onClose: () => void,
  canClose = true,
  durationMs = 140,
  handleEscape = true,
) {
  const [isClosing, setIsClosing] = useState(false);
  const timerRef = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => clearTimer, [isOpen, clearTimer]);

  const requestClose = useCallback(() => {
    if (!canClose || isClosing) return;
    setIsClosing(true);
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setIsClosing(false);
      onCloseRef.current();
    }, durationMs);
  }, [canClose, isClosing, clearTimer, durationMs]);

  useEffect(() => {
    if (!isOpen || !handleEscape) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") requestClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, handleEscape, requestClose]);

  return { isClosing, requestClose };
}
