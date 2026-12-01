import { NextResponse } from "next/server";

/**
 * Standardized secure cookie options for session management.
 * - httpOnly: Prevents client-side JS (XSS) from reading the token.
 * - secure: Requires HTTPS in production.
 * - sameSite: "lax" blocks cross-site POST/PUT/DELETE cookie attachment while allowing top-level GET redirects.
 * - path: "/" ensures consistent scoping on set and delete.
 */
export function getAuthCookieOptions(maxAgeSeconds = 60 * 60 * 24 * 7) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: maxAgeSeconds,
  };
}

export function getAuthCookieClearOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: 0,
  };
}

/**
 * Computes allowed same-origin origins for an incoming request.
 */
function getAllowedOrigins(req: Request): Set<string> {
  const allowed = new Set<string>();

  try {
    const reqUrl = new URL(req.url);
    allowed.add(reqUrl.origin);
  } catch {
    // ignore invalid URL
  }

  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  if (host) {
    const proto =
      req.headers.get("x-forwarded-proto") ||
      (process.env.NODE_ENV === "production" ? "https" : "http");
    allowed.add(`${proto}://${host}`);
  }

  if (process.env.NEXT_PUBLIC_APP_URL) {
    try {
      allowed.add(new URL(process.env.NEXT_PUBLIC_APP_URL).origin);
    } catch {
      // ignore invalid env URL
    }
  }

  return allowed;
}

/**
 * Verifies that a state-changing request originates from the same site (CSRF defense-in-depth).
 * Safe HTTP methods (GET, HEAD, OPTIONS) pass immediately.
 * Webhook routes must NOT call this because external gateways (Flutterwave) send server-to-server POSTs
 * authenticated via cryptographic signature (`verif-hash`).
 */
export function verifySameOrigin(req: Request): { ok: boolean; reason?: string } {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return { ok: true };
  }

  // 1. Browser Fetch Metadata guard
  const secFetchSite = req.headers.get("sec-fetch-site");
  if (secFetchSite && secFetchSite.toLowerCase() === "cross-site") {
    return { ok: false, reason: "Blocked cross-site request (Sec-Fetch-Site: cross-site)." };
  }

  const allowedOrigins = getAllowedOrigins(req);

  // 2. Origin header verification
  const originHeader = req.headers.get("origin");
  if (originHeader) {
    if (originHeader === "null") {
      return { ok: false, reason: "Blocked request with null Origin header." };
    }
    try {
      const origin = new URL(originHeader).origin;
      if (!allowedOrigins.has(origin)) {
        return { ok: false, reason: "Cross-site Origin header does not match application origin." };
      }
      return { ok: true };
    } catch {
      return { ok: false, reason: "Malformed Origin header." };
    }
  }

  // 3. Fallback to Referer header if Origin is omitted
  const refererHeader = req.headers.get("referer");
  if (refererHeader) {
    try {
      const refererOrigin = new URL(refererHeader).origin;
      if (!allowedOrigins.has(refererOrigin)) {
        return { ok: false, reason: "Cross-site Referer header does not match application origin." };
      }
      return { ok: true };
    } catch {
      return { ok: false, reason: "Malformed Referer header." };
    }
  }

  // 4. In production, if a request relies solely on browser cookies without Origin/Referer, reject it
  const hasCookie = Boolean(req.headers.get("cookie"));
  const hasBearer = Boolean(req.headers.get("authorization")?.startsWith("Bearer "));
  if (process.env.NODE_ENV === "production" && hasCookie && !hasBearer) {
    return {
      ok: false,
      reason: "Missing Origin or Referer header on cookie-authenticated mutation.",
    };
  }

  return { ok: true };
}

/**
 * Convenience helper returning a 403 NextResponse if verifySameOrigin fails, or null if allowed.
 */
export function enforceSameOrigin(req: Request): NextResponse | null {
  const result = verifySameOrigin(req);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.reason || "Cross-site request blocked." },
      { status: 403 }
    );
  }
  return null;
}
