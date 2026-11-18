import { useEffect, useState } from "react";

export interface ViolationSeverityCount {
  label: "Minor" | "Major" | "Grave";
  count: number;
}

interface ViolationSeverityResponse {
  Minor: number;
  Major: number;
  Grave: number;
}

interface ViolationSeverityState {
  data: ViolationSeverityCount[] | null;
  error: string | null;
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isViolationSeverityResponse(payload: unknown): payload is ViolationSeverityResponse {
  if (typeof payload !== "object" || payload === null) return false;
  return (
    "Minor" in payload &&
    isNonNegativeInteger(payload.Minor) &&
    "Major" in payload &&
    isNonNegativeInteger(payload.Major) &&
    "Grave" in payload &&
    isNonNegativeInteger(payload.Grave)
  );
}

export function useViolationSeverityCounts(department: string): ViolationSeverityState {
  const [state, setState] = useState<ViolationSeverityState>({ data: null, error: null });

  useEffect(() => {
    let isMounted = true;
    let isFetching = false;

    const fetchCounts = async () => {
      if (isFetching) return;
      isFetching = true;

      try {
        const response = await fetch(
          `/api/dashboard/violation-severity-counts?department=${encodeURIComponent(department)}`,
          { cache: "no-store" },
        );
        let payload: unknown;
        try {
          payload = JSON.parse(await response.text());
        } catch {
          if (!response.ok) {
            throw new Error(
              `Failed to load ${department} violation severity counts (${response.status}).`,
            );
          }
          throw new Error("The violation severity response was not valid JSON.");
        }
        if (!response.ok) {
          const message =
            typeof payload === "object" && payload !== null && "error" in payload
              ? String(payload.error)
              : `Failed to load ${department} violation severity counts (${response.status}).`;
          throw new Error(message);
        }
        if (!isViolationSeverityResponse(payload)) {
          throw new Error("The violation severity response was invalid.");
        }

        if (isMounted) {
          setState({
            data: [
              { label: "Minor", count: payload.Minor },
              { label: "Major", count: payload.Major },
              { label: "Grave", count: payload.Grave },
            ],
            error: null,
          });
        }
      } catch (error) {
        if (isMounted) {
          console.error(`Failed to load ${department} violation severity counts:`, error);
          setState((current) => ({
            ...current,
            error: error instanceof Error ? error.message : "Failed to load violation severity counts.",
          }));
        }
      } finally {
        isFetching = false;
      }
    };

    void fetchCounts();
    const refreshInterval = window.setInterval(fetchCounts, 30_000);
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void fetchCounts();
    };
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      isMounted = false;
      window.clearInterval(refreshInterval);
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [department]);

  return state;
}
