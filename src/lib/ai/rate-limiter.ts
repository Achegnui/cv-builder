import {
  isProductionEnv,
  isValidConfiguredSecret,
  assertProductionSupabaseConfig,
  assertNotProductionInMemoryFallback,
} from "@/lib/config/production-guard";

/**
 * Sliding window rate limiter for AI endpoints.
 * Uses PostgreSQL `rate_limits` table in production, and in-memory Map in local dev/tests.
 */

interface RateLimitRecord {
  timestamps: number[];
}

const rateLimitStore = new Map<string, RateLimitRecord>();

// Periodic cleanup of stale rate-limit entries every 5 minutes (dev/test)
if (typeof setInterval !== "undefined") {
  setInterval(() => {
    const now = Date.now();
    for (const [key, record] of rateLimitStore.entries()) {
      record.timestamps = record.timestamps.filter((ts) => now - ts < 60000);
      if (record.timestamps.length === 0) {
        rateLimitStore.delete(key);
      }
    }
  }, 300000);
}

/**
 * Synchronous in-memory limiter (non-production local/tests only).
 */
export function checkRateLimit(
  identifier: string,
  maxRequests = 20,
  windowMs = 60000
): { allowed: boolean; remaining: number; resetMs: number } {
  assertNotProductionInMemoryFallback("In-Memory AI Rate Limiter");
  const now = Date.now();
  let record = rateLimitStore.get(identifier);

  if (!record) {
    record = { timestamps: [] };
    rateLimitStore.set(identifier, record);
  }

  record.timestamps = record.timestamps.filter((ts) => now - ts < windowMs);

  if (record.timestamps.length >= maxRequests) {
    const oldest = record.timestamps[0];
    const resetMs = Math.max(0, windowMs - (now - oldest));
    return {
      allowed: false,
      remaining: 0,
      resetMs,
    };
  }

  record.timestamps.push(now);
  return {
    allowed: true,
    remaining: maxRequests - record.timestamps.length,
    resetMs: windowMs,
  };
}

/**
 * Persistent database-backed AI rate limiter for API routes.
 */
export async function checkPersistentAIRateLimit(
  identifier: string,
  maxRequests = 20,
  windowMs = 60000
): Promise<{ allowed: boolean; remaining: number; resetMs: number }> {
  let db: { url: string; serviceRoleKey: string } | null = null;
  if (isProductionEnv()) {
    const cfg = assertProductionSupabaseConfig();
    db = { url: cfg.url, serviceRoleKey: cfg.serviceRoleKey };
  } else {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (isValidConfiguredSecret(url) && isValidConfiguredSecret(serviceRoleKey)) {
      db = { url, serviceRoleKey };
    }
  }

  if (db) {
    const res = await fetch(`${db.url}/rest/v1/rpc/check_and_increment_rate_limit`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: db.serviceRoleKey,
        Authorization: `Bearer ${db.serviceRoleKey}`,
      },
      body: JSON.stringify({
        p_key: `ai:${identifier}`,
        p_max_requests: maxRequests,
        p_window_ms: windowMs,
        p_now_ms: Date.now(),
      }),
    });

    if (!res.ok) {
      throw new Error("AI rate limiter database RPC failed.");
    }

    const result = await res.json();
    return {
      allowed: Boolean(result.allowed),
      remaining: Number(result.remaining ?? 0),
      resetMs: Number(result.reset_ms ?? windowMs),
    };
  }

  return checkRateLimit(identifier, maxRequests, windowMs);
}

export function resetRateLimits(): void {
  assertNotProductionInMemoryFallback("AI Rate Limiter Reset");
  rateLimitStore.clear();
}
