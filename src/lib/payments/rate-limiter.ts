import {
  isProductionEnv,
  isValidConfiguredSecret,
  assertProductionSupabaseConfig,
  assertNotProductionInMemoryFallback,
} from "@/lib/config/production-guard";

interface RateLimitEntry {
  timestamps: number[];
}

const rateLimitMap: Map<string, RateLimitEntry> = new Map();

/**
 * Resets the in-memory rate limiter (useful for test isolation)
 */
export function resetRateLimiter(): void {
  assertNotProductionInMemoryFallback("Rate Limiter Reset");
  rateLimitMap.clear();
}

/**
 * Synchronous in-memory sliding window rate limiter (non-production tests/dev only).
 */
export function checkRateLimit(
  key: string,
  maxRequests = 10,
  windowSeconds = 60
): { allowed: boolean; remaining: number; resetInSeconds: number } {
  assertNotProductionInMemoryFallback("In-Memory Payment Rate Limiter");
  const now = Date.now();
  const windowMs = windowSeconds * 1000;
  const cutoff = now - windowMs;

  const entry = rateLimitMap.get(key) || { timestamps: [] };
  const recent = entry.timestamps.filter((ts) => ts > cutoff);

  if (recent.length >= maxRequests) {
    const oldest = recent[0];
    const resetInSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    return {
      allowed: false,
      remaining: 0,
      resetInSeconds,
    };
  }

  recent.push(now);
  rateLimitMap.set(key, { timestamps: recent });

  return {
    allowed: true,
    remaining: maxRequests - recent.length,
    resetInSeconds: windowSeconds,
  };
}

/**
 * Persistent database-backed rate limiter for production API routes.
 * Uses PostgreSQL `check_and_increment_rate_limit` RPC when Supabase is configured
 * (mandatory when NODE_ENV === "production").
 */
export async function checkPersistentPaymentRateLimit(
  key: string,
  maxRequests = 10,
  windowSeconds = 60
): Promise<{ allowed: boolean; remaining: number; resetInSeconds: number }> {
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
        p_key: key,
        p_max_requests: maxRequests,
        p_window_ms: windowSeconds * 1000,
        p_now_ms: Date.now(),
      }),
    });

    if (!res.ok) {
      throw new Error("Rate limiter database RPC failed.");
    }

    const result = await res.json();
    return {
      allowed: Boolean(result.allowed),
      remaining: Number(result.remaining ?? 0),
      resetInSeconds: Math.max(1, Math.ceil(Number(result.reset_ms ?? 60000) / 1000)),
    };
  }

  return checkRateLimit(key, maxRequests, windowSeconds);
}

/**
 * Validates request payload size using Content-Length header.
 * Default maximum size: 2 MB (2 * 1024 * 1024 bytes).
 */
export function isRequestSizeWithinLimit(
  request: Request,
  maxSizeBytes = 2 * 1024 * 1024
): boolean {
  const contentLength = request.headers.get("content-length");
  if (contentLength) {
    const bytes = parseInt(contentLength, 10);
    if (!isNaN(bytes) && bytes > maxSizeBytes) {
      return false;
    }
  }
  return true;
}
