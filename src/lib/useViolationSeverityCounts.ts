import { useEffect, useState } from "react";
import { cachedFetchJson } from "./fetchCache";
import { createVisibilityRefreshGuard } from "./refreshGuard";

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

export function useViolationSeverityCounts(
  department: string,
  schoolYear?: string,
): ViolationSeverityState {
  const [state, setState] = useState<ViolationSeverityState>({ data: null, error: null });

  useEffect(() => {
    let isMounted = true;
    let isFetching = false;

    const fetchCounts = async () => {
      if (isFetching) return;
      isFetching = true;

      try {
        const syParam = schoolYear ? `&school_year=${encodeURIComponent(schoolYear)}` : "";
        const payload = await cachedFetchJson<unknown>(
          `/api/dashboard/violation-severity-counts?department=${encodeURIComponent(department)}${syParam}`,
          { ttlMs: 8_000 },
        );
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
    const refreshWhenVisible = createVisibilityRefreshGuard(() => {
      void fetchCounts();
    }, 5_000);
    window.addEventListener("focus", refreshWhenVisible);
    window.addEventListener("svms_incident_updated", fetchCounts);
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      isMounted = false;
      window.clearInterval(refreshInterval);
      window.removeEventListener("focus", refreshWhenVisible);
      window.removeEventListener("svms_incident_updated", fetchCounts);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [department, schoolYear]);

  return state;
}
