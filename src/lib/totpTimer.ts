import { useEffect, useState } from "react";

export const TOTP_PERIOD_SECONDS = 30;
const MANUAL_OFFSET_STORAGE_KEY = "svms_totp_manual_offset_sec";

let serverClockOffsetMs = 0;
let lastServerUtcSynced = false;

function readManualOffsetSec(): number {
  try {
    const raw = localStorage.getItem(MANUAL_OFFSET_STORAGE_KEY);
    const parsed = Number(raw || 0);
    if (!Number.isFinite(parsed)) return 0;
    return Math.max(-60, Math.min(60, Math.round(parsed)));
  } catch {
    return 0;
  }
}

let manualOffsetSec = readManualOffsetSec();
const listeners = new Set<() => void>();

function notifyTotpListeners(): void {
  listeners.forEach((fn) => fn());
}

/**
 * Records clock delta between backend authoritative UTC timestamp and local device clock
 * so TOTP countdowns remain synchronized with Google Authenticator.
 */
export function recordServerTimeOffset(serverTimeMs?: number | null, utcSynced?: boolean): void {
  if (typeof utcSynced === "boolean") {
    lastServerUtcSynced = utcSynced;
  }
  if (typeof serverTimeMs !== "number" || !Number.isFinite(serverTimeMs) || serverTimeMs <= 0) {
    return;
  }
  const candidateMs = Date.now() + (serverTimeMs - Date.now());
  if (candidateMs >= 1_700_000_000_000 && candidateMs <= 4_102_444_800_000) {
    serverClockOffsetMs = serverTimeMs - Date.now();
    notifyTotpListeners();
  }
}

export function getManualTotpOffsetSeconds(): number {
  return manualOffsetSec;
}

export function setManualTotpOffsetSeconds(nextSec: number): void {
  const clamped = Number.isFinite(nextSec) ? Math.max(-60, Math.min(60, Math.round(nextSec))) : 0;
  manualOffsetSec = clamped;
  try {
    if (clamped === 0) {
      localStorage.removeItem(MANUAL_OFFSET_STORAGE_KEY);
    } else {
      localStorage.setItem(MANUAL_OFFSET_STORAGE_KEY, String(clamped));
    }
  } catch {
    // Ignore storage unavailability
  }
  notifyTotpListeners();
}

export function getTotpUtcSyncStatus(): { utcSynced: boolean; offsetMs: number; manualOffsetSec: number } {
  return {
    utcSynced: lastServerUtcSynced,
    offsetMs: Math.round(serverClockOffsetMs),
    manualOffsetSec,
  };
}

export async function syncTotpWithServer(): Promise<boolean> {
  try {
    const t0 = Date.now();
    const res = await fetch("/api/auth/time-sync", { cache: "no-store" });
    const t1 = Date.now();
    if (!res.ok) return false;
    const data = (await res.json()) as { serverTimeMs?: number; utcSynced?: boolean };
    if (typeof data.serverTimeMs === "number") {
      // Half round-trip time compensation for localhost/LAN accuracy
      const rttHalf = Math.max(0, Math.round((t1 - t0) / 2));
      recordServerTimeOffset(data.serverTimeMs + rttHalf, Boolean(data.utcSynced));
    }
    return Boolean(data.utcSynced);
  } catch {
    return false;
  }
}

export function getEffectiveTotpNowMs(): number {
  return Date.now() + serverClockOffsetMs + manualOffsetSec * 1000;
}

export function getTotpSecondsRemaining(nowMs = getEffectiveTotpNowMs()): number {
  const nowSec = Math.floor(nowMs / 1000);
  return TOTP_PERIOD_SECONDS - (nowSec % TOTP_PERIOD_SECONDS);
}

/**
 * Live 30-second countdown synchronized precisely to authoritative UTC second rollovers
 * (aligned with Google Authenticator 00s / 30s boundaries).
 */
export function useTotpCountdown(active: boolean = true): number {
  const [secondsLeft, setSecondsLeft] = useState<number>(() => getTotpSecondsRemaining());

  useEffect(() => {
    if (!active) return;

    let timerId: number | null = null;

    const scheduleNext = () => {
      if (timerId !== null) window.clearTimeout(timerId);
      const effectiveNow = getEffectiveTotpNowMs();
      const next = getTotpSecondsRemaining(effectiveNow);
      setSecondsLeft((prev) => (prev === next ? prev : next));
      const msUntilNextBoundary = Math.max(30, 1000 - (((effectiveNow % 1000) + 1000) % 1000) + 12);
      timerId = window.setTimeout(scheduleNext, msUntilNextBoundary);
    };

    const handleVisibilityOrFocus = () => {
      scheduleNext();
    };

    listeners.add(scheduleNext);
    scheduleNext();
    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);

    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      listeners.delete(scheduleNext);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    };
  }, [active]);

  return secondsLeft;
}
