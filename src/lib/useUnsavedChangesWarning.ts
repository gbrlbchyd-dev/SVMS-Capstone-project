import { useEffect } from "react";

/**
 * Attaches a native `beforeunload` confirmation prompt while `when` is true,
 * skipping `preventDefault()` when the frame has no prior user activation
 * so Chromium never logs blocked-confirmation errors during non-gesture reloads.
 */
export function useUnsavedChangesWarning(when: boolean): void {
  useEffect(() => {
    if (!when) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      const activation = (
        navigator as Navigator & { userActivation?: { hasBeenActive?: boolean } }
      ).userActivation;
      if (activation && !activation.hasBeenActive) {
        return;
      }
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [when]);
}
