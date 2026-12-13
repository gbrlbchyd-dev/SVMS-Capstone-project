interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

const DEFAULT_TTL_MS = 8_000;
const STALE_WHILE_REVALIDATE_MS = 300_000;
const MAX_CLIENT_CACHE_ENTRIES = 24;
const MAX_CACHED_ARRAY_ROWS = 4_000;
const responseCache = new Map<string, CacheEntry<unknown>>();
const inFlightRequests = new Map<string, Promise<unknown>>();
let cacheGeneration = 0;

function getUserScopedCacheKey(url: string): string {
  return typeof window !== "undefined"
    ? `${(sessionStorage.getItem("role") || "").trim()}|${(sessionStorage.getItem("username") || "").trim()}|${url}`
    : url;
}

function setBoundedResponseCache<T>(key: string, data: T): void {
  if (Array.isArray(data) && data.length > MAX_CACHED_ARRAY_ROWS) return;
  const now = Date.now();
  for (const [k, entry] of responseCache.entries()) {
    if (now - entry.timestamp >= STALE_WHILE_REVALIDATE_MS) {
      responseCache.delete(k);
    }
  }
  responseCache.delete(key);
  while (responseCache.size >= MAX_CLIENT_CACHE_ENTRIES) {
    const oldest = responseCache.keys().next().value;
    if (oldest === undefined) break;
    responseCache.delete(oldest);
  }
  responseCache.set(key, { data, timestamp: now });
}

/** Invalidates matching entries (or all entries if no prefix is given) cleanly. */
export function invalidateFetchCache(urlPrefix?: string): void {
  cacheGeneration += 1;
  if (!urlPrefix) {
    responseCache.clear();
    inFlightRequests.clear();
    return;
  }
  for (const key of responseCache.keys()) {
    if (key.includes(urlPrefix)) responseCache.delete(key);
  }
  for (const key of inFlightRequests.keys()) {
    if (key.includes(urlPrefix)) inFlightRequests.delete(key);
  }
}

if (typeof window !== "undefined") {
  const clearIncidentCaches = () => {
    for (const prefix of [
      "/api/violations",
      "/api/complaints",
      "/api/investigations",
      "/api/dashboard/",
      "/api/notifications/",
      "/api/students",
      "/api/resolutions",
    ]) {
      invalidateFetchCache(prefix);
    }
  };
  const clearStudentImportCaches = () => {
    for (const prefix of [
      "/api/students",
      "/api/dashboard/",
      "/api/resolutions",
    ]) {
      invalidateFetchCache(prefix);
    }
  };
  window.addEventListener("svms_incident_updated", clearIncidentCaches);
  window.addEventListener("svms:students-imported", clearStudentImportCaches);
}

/**
 * Returns the most recent cached JSON payload synchronously (Stale-While-Revalidate)
 * when available within the SWR window so dashboards render immediately on mount.
 */
export function peekCachedJson<T>(url: string, maxAgeMs = STALE_WHILE_REVALIDATE_MS): T | null {
  const scope = getUserScopedCacheKey(url);
  const hit = responseCache.get(scope);
  if (!hit) return null;
  if (Date.now() - hit.timestamp > maxAgeMs) {
    responseCache.delete(scope);
    return null;
  }
  return hit.data as T;
}

/**
 * Deduplicates concurrent identical GET JSON requests and caches responses briefly
 * across route transitions so sidebars and widgets avoid redundant fetches.
 */
export async function cachedFetchJson<T>(
  url: string,
  options?: { ttlMs?: number; force?: boolean; init?: RequestInit },
): Promise<T> {
  const ttlMs = options?.ttlMs ?? DEFAULT_TTL_MS;
  const scope = getUserScopedCacheKey(url);

  if (!options?.force && ttlMs > 0) {
    const hit = responseCache.get(scope);
    if (hit && Date.now() - hit.timestamp < ttlMs) {
      return hit.data as T;
    }
  }

  const pending = inFlightRequests.get(scope);
  if (pending && !options?.force) {
    return pending as Promise<T>;
  }

  const reqGen = cacheGeneration;
  const task = (async (): Promise<T> => {
    const res = await fetch(url, { cache: "no-store", ...(options?.init || {}) });
    const data = (await res.json()) as T & { error?: string };
    if (!res.ok) {
      throw new Error(data?.error || `Request failed (${res.status})`);
    }
    if (reqGen === cacheGeneration && ttlMs > 0) {
      setBoundedResponseCache(scope, data);
    }
    return data;
  })();

  inFlightRequests.set(scope, task);
  try {
    return await task;
  } finally {
    if (inFlightRequests.get(scope) === task) {
      inFlightRequests.delete(scope);
    }
  }
}

/** Background-warms a GET JSON endpoint into cache without surfacing unhandled errors. */
export function prefetchCachedJson<T = unknown>(
  url: string,
  options?: { ttlMs?: number },
): void {
  if (typeof window === "undefined") return;
  const token = (sessionStorage.getItem("token") || "").trim();
  if (!token) return;
  void cachedFetchJson<T>(url, options).catch(() => {
    // Ignore speculative prefetch failures; live views handle visible retries.
  });
}
