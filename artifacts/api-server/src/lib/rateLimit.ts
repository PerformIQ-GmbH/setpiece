import type { Response } from "express";

const WINDOW_MS = 15 * 60 * 1000;

/** Counts attempts per key for 15 minutes. Once a limit is reached it answers 429 and returns false. */
// shortcut: limits are per process; add a shared edge limiter before scaling to multiple instances.
export function createRateLimiter(error: string) {
  const buckets = new Map<string, { count: number; expiresAt: number }>();
  let lastCleanup = 0;

  return (res: Response, keys: { key: string; limit: number }[]): boolean => {
    const now = Date.now();
    if (now - lastCleanup >= 60_000) {
      for (const [key, bucket] of buckets) {
        if (bucket.expiresAt <= now) buckets.delete(key);
      }
      lastCleanup = now;
    }

    for (const { key, limit } of keys) {
      const bucket = buckets.get(key);
      if ((bucket && bucket.expiresAt > now && bucket.count >= limit) || (!bucket && buckets.size >= 20_000)) {
        res.setHeader("Retry-After", String(Math.max(1, Math.ceil(((bucket?.expiresAt ?? now + 60_000) - now) / 1000))));
        res.status(429).json({ error });
        return false;
      }
    }
    for (const { key } of keys) {
      const bucket = buckets.get(key);
      buckets.set(key, bucket && bucket.expiresAt > now
        ? { ...bucket, count: bucket.count + 1 }
        : { count: 1, expiresAt: now + WINDOW_MS });
    }
    return true;
  };
}
