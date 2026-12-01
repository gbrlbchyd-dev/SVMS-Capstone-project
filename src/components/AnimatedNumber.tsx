import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from "react";

export interface AnimatedNumberProps {
  /** Final target integer or numeric value to animate toward. */
  value: number;
  /** Rendering mode: "ticker" mutates DOM directly in 1 shared rAF loop; "odometer" uses GPU translate3d digit columns. */
  variant?: "ticker" | "odometer";
  /** Animation duration in milliseconds. */
  durationMs?: number;
  /** Optional prefix (e.g. currency or symbol). */
  prefix?: string;
  /** Optional suffix (e.g. "%"). */
  suffix?: string;
  /** When false, holds initial display at 0 until async data loads in unison. */
  ready?: boolean;
  /** When true, initial non-zero ready mount animates from 0 -> value. */
  startFromZero?: boolean;
  className?: string;
}

const REEL_DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

interface TickerJob {
  from: number;
  to: number;
  startTime: number;
  duration: number;
  prefix: string;
  suffix: string;
  onFrame: (val: number, formatted: string) => void;
}

const activeTickerJobs = new Map<HTMLElement, TickerJob>();
let sharedRafId: number | null = null;

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function flushSharedTicker(now: number) {
  sharedRafId = null;
  for (const [el, job] of activeTickerJobs.entries()) {
    if (!el.isConnected) {
      activeTickerJobs.delete(el);
      continue;
    }
    const elapsed = Math.max(0, now - job.startTime);
    const progress = job.duration > 0 ? Math.min(1, elapsed / job.duration) : 1;
    // Balanced power-2.2 ease-out avoids tail stalling on small integer counts
    const eased = 1 - Math.pow(1 - progress, 2.2);
    const next = Math.round(job.from + (job.to - job.from) * eased);
    const text = `${job.prefix}${next.toLocaleString()}${job.suffix}`;
    if (el.textContent !== text) {
      el.textContent = text;
    }
    job.onFrame(next, text);

    if (progress >= 1) {
      const exactText = `${job.prefix}${job.to.toLocaleString()}${job.suffix}`;
      if (el.textContent !== exactText) {
        el.textContent = exactText;
      }
      job.onFrame(job.to, exactText);
      activeTickerJobs.delete(el);
    }
  }
  if (activeTickerJobs.size > 0) {
    sharedRafId = window.requestAnimationFrame(flushSharedTicker);
  }
}

function scheduleTickerJob(el: HTMLElement, job: TickerJob) {
  activeTickerJobs.set(el, job);
  if (sharedRafId === null) {
    sharedRafId = window.requestAnimationFrame(flushSharedTicker);
  }
}

function DirectDomTicker({
  value,
  durationMs = 520,
  prefix = "",
  suffix = "",
  ready = true,
  startFromZero = true,
  className,
}: Omit<AnimatedNumberProps, "variant">) {
  const safeTarget = ready && Number.isFinite(value) ? value : 0;
  const spanRef = useRef<HTMLSpanElement>(null);
  const currentRef = useRef<number>(
    ready && (!startFromZero || prefersReducedMotion()) ? safeTarget : 0,
  );
  const hasMountedTextRef = useRef(false);

  useLayoutEffect(() => {
    const el = spanRef.current;
    if (!el || hasMountedTextRef.current) return;
    hasMountedTextRef.current = true;
    el.textContent = `${prefix}${currentRef.current.toLocaleString()}${suffix}`;
  }, [prefix, suffix]);

  useEffect(() => {
    const el = spanRef.current;
    if (!el) return;

    if (!ready) {
      activeTickerJobs.delete(el);
      currentRef.current = 0;
      const zeroText = `${prefix}0${suffix}`;
      if (el.textContent !== zeroText) el.textContent = zeroText;
      return;
    }

    const from = currentRef.current;
    if (safeTarget === from || durationMs <= 0 || prefersReducedMotion()) {
      activeTickerJobs.delete(el);
      currentRef.current = safeTarget;
      const finalText = `${prefix}${safeTarget.toLocaleString()}${suffix}`;
      if (el.textContent !== finalText) el.textContent = finalText;
      return;
    }

    const delta = Math.abs(safeTarget - from);
    const effectiveDuration = delta <= 2 ? Math.min(durationMs, 220) : durationMs;

    scheduleTickerJob(el, {
      from,
      to: safeTarget,
      startTime: performance.now(),
      duration: effectiveDuration,
      prefix,
      suffix,
      onFrame: (val) => {
        currentRef.current = val;
      },
    });

    return () => {
      activeTickerJobs.delete(el);
    };
  }, [durationMs, prefix, ready, safeTarget, suffix]);

  return (
    <span
      ref={spanRef}
      className={className}
      style={{ fontVariantNumeric: "tabular-nums lining-nums" }}
      aria-label={`${prefix}${safeTarget.toLocaleString()}${suffix}`}
    />
  );
}

function OdometerDigits({
  value,
  durationMs = 620,
  prefix = "",
  suffix = "",
  ready = true,
  startFromZero = true,
  className,
}: Omit<AnimatedNumberProps, "variant">) {
  const safeTarget = ready && Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
  const [armed, setArmed] = useState(!startFromZero || prefersReducedMotion());

  useEffect(() => {
    if (!ready || armed || prefersReducedMotion()) return;
    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setArmed(true);
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
    };
  }, [armed, ready]);

  const formatted = safeTarget.toLocaleString();
  const active = ready && armed;
  const digitChars = formatted.split("");

  return (
    <span
      className={`svms-odo${className ? ` ${className}` : ""}`}
      aria-label={`${prefix}${formatted}${suffix}`}
    >
      {prefix && (
        <span className="svms-odo-affix" aria-hidden="true">
          {prefix}
        </span>
      )}
      {digitChars.map((ch, idx) => {
        const parsed = Number(ch);
        if (!Number.isInteger(parsed) || ch < "0" || ch > "9") {
          return (
            <span key={`sep-${idx}`} className="svms-odo-sep" aria-hidden="true">
              {ch}
            </span>
          );
        }
        const digitOrder = digitChars.slice(0, idx).filter((c) => c >= "0" && c <= "9").length;
        const displayDigit = active ? parsed : 0;
        const delayMs = Math.min(digitOrder * 35, 105);
        const reelStyle: CSSProperties & { "--svms-odo-digit": number } = {
          "--svms-odo-digit": displayDigit,
          transitionDuration: `${durationMs}ms`,
          transitionDelay: `${delayMs}ms`,
        };
        return (
          <span key={`slot-${digitChars.length - idx}`} className="svms-odo-slot" aria-hidden="true">
            <span className="svms-odo-reel" style={reelStyle}>
              {REEL_DIGITS.map((d) => (
                <span key={d} className="svms-odo-digit">
                  {d}
                </span>
              ))}
            </span>
          </span>
        );
      })}
      {suffix && (
        <span className="svms-odo-affix" aria-hidden="true">
          {suffix}
        </span>
      )}
    </span>
  );
}

/**
 * High-smoothness localized metric counter supporting zero-rerender direct DOM ticking
 * (`variant="ticker"`) and GPU-composited rolling odometer digits (`variant="odometer"`).
 */
export default function AnimatedNumber({
  variant = "ticker",
  durationMs,
  ...rest
}: AnimatedNumberProps) {
  if (variant === "odometer") {
    return <OdometerDigits durationMs={durationMs ?? 620} {...rest} />;
  }
  return <DirectDomTicker durationMs={durationMs ?? 520} {...rest} />;
}
