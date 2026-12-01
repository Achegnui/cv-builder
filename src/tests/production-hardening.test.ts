import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  assertProductionSupabaseConfig,
  assertProductionFlutterwaveConfig,
  assertProductionAIConfig,
  assertNotProductionInMemoryFallback,
} from "@/lib/config/production-guard";
import {
  resetInMemoryStore,
  signUpUser,
} from "@/lib/supabase/store";
import {
  resetPaymentStore,
  resetRateLimiter,
  createPendingTransaction,
  getUserEntitlement,
  DEFAULT_TEST_WEBHOOK_HASH,
} from "@/lib/payments";
import {
  verifySameOrigin,
  getAuthCookieOptions,
  getAuthCookieClearOptions,
} from "@/lib/security/origin-guard";
import { GET as handleTestCheckoutGet, POST as handleTestCheckoutPost } from "@/app/api/payments/test-checkout/route";
import { POST as handleWebhook } from "@/app/api/payments/webhook/route";
import { POST as handleSignup } from "@/app/api/auth/signup/route";

describe("Phase 8 Production Hardening", () => {
  const originalEnv = process.env.NODE_ENV;
  const envSnapshot: Record<string, string | undefined> = {};
  const watchedKeys = [
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
    "FLUTTERWAVE_SECRET_KEY",
    "FLUTTERWAVE_WEBHOOK_SECRET_HASH",
    "ANTHROPIC_API_KEY",
    "NEXT_PUBLIC_APP_URL",
  ];

  beforeEach(() => {
    for (const k of watchedKeys) {
      envSnapshot[k] = process.env[k];
    }
    resetInMemoryStore();
    resetPaymentStore();
    resetRateLimiter();
  });

  afterEach(() => {
    // @ts-expect-error restoring NODE_ENV
    process.env.NODE_ENV = originalEnv;
    for (const k of watchedKeys) {
      if (envSnapshot[k] === undefined) {
        delete process.env[k];
      } else {
        process.env[k] = envSnapshot[k];
      }
    }
  });

  describe("1. Production Fail-Fast & Blocking Dev Fallbacks", () => {
    it("throws clear error in production when Supabase configuration is missing", () => {
      // @ts-expect-error mutating NODE_ENV for test
      process.env.NODE_ENV = "production";
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      delete process.env.SUPABASE_SERVICE_ROLE_KEY;

      expect(() => assertProductionSupabaseConfig()).toThrow(
        /\[Production Config Error\] Missing required Supabase configuration/
      );
    });

    it("throws clear error in production when Flutterwave configuration is missing", () => {
      // @ts-expect-error mutating NODE_ENV for test
      process.env.NODE_ENV = "production";
      delete process.env.FLUTTERWAVE_SECRET_KEY;
      delete process.env.FLUTTERWAVE_WEBHOOK_SECRET_HASH;

      expect(() => assertProductionFlutterwaveConfig()).toThrow(
        /\[Production Config Error\] Missing required Flutterwave configuration/
      );
    });

    it("throws clear error in production when AI configuration is missing", () => {
      // @ts-expect-error mutating NODE_ENV for test
      process.env.NODE_ENV = "production";
      delete process.env.ANTHROPIC_API_KEY;

      expect(() => assertProductionAIConfig()).toThrow(
        /\[Production Config Error\] Missing required AI configuration: ANTHROPIC_API_KEY/
      );
    });

    it("blocks in-memory fallback execution when NODE_ENV=production", () => {
      // @ts-expect-error mutating NODE_ENV for test
      process.env.NODE_ENV = "production";

      expect(() => assertNotProductionInMemoryFallback("In-Memory Payment Store")).toThrow(
        /\[Production Security Error\]/
      );
    });

    it("returns 404 for GET and POST on /api/payments/test-checkout when NODE_ENV=production", async () => {
      // @ts-expect-error mutating NODE_ENV for test
      process.env.NODE_ENV = "production";

      const getRes = await handleTestCheckoutGet(
        new Request("http://localhost:3000/api/payments/test-checkout?tx_ref=cv_tx_123")
      );
      expect(getRes.status).toBe(404);

      const form = new FormData();
      form.set("tx_ref", "cv_tx_123");
      form.set("method", "card");
      const postRes = await handleTestCheckoutPost(
        new Request("http://localhost:3000/api/payments/test-checkout", {
          method: "POST",
          body: form,
        })
      );
      expect(postRes.status).toBe(404);
    });
  });

  describe("2. Webhook Amount, Currency, and User Binding", () => {
    it("rejects webhook if verified amount is less than server price list", async () => {
      const { user } = await signUpUser("buyer-amount@example.com", "Password123!");
      const pendingTx = await createPendingTransaction({
        userId: user.id,
        customerEmail: user.email,
        planType: "lifetime",
        amount: 9.99,
        currency: "USD",
      });

      // Mock Flutterwave verification returns amount=1.00 when lifetime USD requires 9.99
      const res = await handleWebhook(
        new Request("http://localhost/api/payments/webhook", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "verif-hash": DEFAULT_TEST_WEBHOOK_HASH,
          },
          body: JSON.stringify({
            event: "charge.completed",
            data: {
              id: 777111,
              tx_ref: pendingTx.txRef,
              status: "successful",
              amount: 1.0,
              currency: "USD",
              payment_type: "card",
            },
          }),
        })
      );

      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toContain("amount or currency mismatch");

      // User must NOT receive entitlement
      const entitlement = await getUserEntitlement(user.id);
      expect(entitlement.isLifetime).toBe(false);
      expect(entitlement.exportCredits).toBe(0);
    });

    it("rejects webhook if verified currency mismatches pending transaction currency", async () => {
      const { user } = await signUpUser("buyer-currency@example.com", "Password123!");
      const pendingTx = await createPendingTransaction({
        userId: user.id,
        customerEmail: user.email,
        planType: "per_export",
        amount: 2.99,
        currency: "USD",
      });

      const res = await handleWebhook(
        new Request("http://localhost/api/payments/webhook", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "verif-hash": DEFAULT_TEST_WEBHOOK_HASH,
          },
          body: JSON.stringify({
            event: "charge.completed",
            data: {
              id: 777222,
              tx_ref: pendingTx.txRef,
              status: "successful",
              amount: 2.99,
              currency: "XAF",
              payment_type: "mobilemoney",
            },
          }),
        })
      );

      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toContain("amount or currency mismatch");

      const entitlement = await getUserEntitlement(user.id);
      expect(entitlement.exportCredits).toBe(0);
    });
  });

  describe("3. Cross-Site Request Forgery (CSRF) & Cookie Flags", () => {
    it("blocks cross-site POST requests with mismatched Origin header", async () => {
      const req = new Request("http://localhost:3000/api/auth/signup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://evil-attacker.example",
          Host: "localhost:3000",
        },
        body: JSON.stringify({ email: "victim@example.com", password: "Password123!" }),
      });

      const res = await handleSignup(req);
      expect(res.status).toBe(403);
      const data = await res.json();
      expect(data.error).toContain("Cross-site Origin header");
    });

    it("blocks requests with Sec-Fetch-Site: cross-site", () => {
      const req = new Request("http://localhost:3000/api/cvs", {
        method: "POST",
        headers: {
          "Sec-Fetch-Site": "cross-site",
          Host: "localhost:3000",
        },
      });
      const result = verifySameOrigin(req);
      expect(result.ok).toBe(false);
    });

    it("allows same-origin requests", () => {
      const req = new Request("http://localhost:3000/api/cvs", {
        method: "POST",
        headers: {
          Origin: "http://localhost:3000",
          Host: "localhost:3000",
          "Sec-Fetch-Site": "same-origin",
        },
      });
      const result = verifySameOrigin(req);
      expect(result.ok).toBe(true);
    });

    it("enforces secure cookie flags in production and consistent clear options", () => {
      // @ts-expect-error mutating NODE_ENV for test
      process.env.NODE_ENV = "production";
      const prodOpts = getAuthCookieOptions();
      expect(prodOpts.httpOnly).toBe(true);
      expect(prodOpts.secure).toBe(true);
      expect(prodOpts.sameSite).toBe("lax");
      expect(prodOpts.path).toBe("/");

      const clearOpts = getAuthCookieClearOptions();
      expect(clearOpts.httpOnly).toBe(true);
      expect(clearOpts.secure).toBe(true);
      expect(clearOpts.sameSite).toBe("lax");
      expect(clearOpts.path).toBe("/");
      expect(clearOpts.maxAge).toBe(0);
    });
  });
});
