/**
 * Cooldown guard for paired window `focus` and document `visibilitychange` listeners,
 * avoiding duplicate burst fetches when a user switches back to the app window.
 */
export function createVisibilityRefreshGuard(
  triggerRefresh: () => void,
  cooldownMs = 5_000,
): () => void {
  let lastTriggeredAt = Date.now();
  return () => {
    if (document.hidden) return;
    const now = Date.now();
    if (now - lastTriggeredAt < cooldownMs) return;
    lastTriggeredAt = now;
    triggerRefresh();
  };
}
