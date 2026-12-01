import crypto from "crypto";
import type { Currency, PaymentMethod } from "./types";
import {
  isProductionEnv,
  isValidConfiguredSecret,
  assertProductionFlutterwaveConfig,
  assertNotProductionInMemoryFallback,
  TEST_WEBHOOK_HASH_SENTINEL,
} from "@/lib/config/production-guard";

export const DEFAULT_TEST_WEBHOOK_HASH = TEST_WEBHOOK_HASH_SENTINEL;

/**
 * Validates the cryptographic webhook signature from Flutterwave.
 * Flutterwave sends the secret hash in the `verif-hash` HTTP request header.
 * In production, a real FLUTTERWAVE_WEBHOOK_SECRET_HASH is strictly required.
 */
export function verifyWebhookSignature(headerHash: string | null): boolean {
  if (!headerHash) return false;

  let configuredSecretHash: string;
  if (isProductionEnv()) {
    configuredSecretHash = assertProductionFlutterwaveConfig().webhookSecretHash;
  } else {
    configuredSecretHash =
      process.env.FLUTTERWAVE_WEBHOOK_SECRET_HASH || DEFAULT_TEST_WEBHOOK_HASH;
  }

  const headerBuf = Buffer.from(headerHash, "utf8");
  const secretBuf = Buffer.from(configuredSecretHash, "utf8");
  if (headerBuf.length !== secretBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(headerBuf, secretBuf);
}

/**
 * Checks whether live Flutterwave API keys are configured.
 */
export function isLiveFlutterwaveConfigured(): boolean {
  return isValidConfiguredSecret(process.env.FLUTTERWAVE_SECRET_KEY);
}

/**
 * Creates a Flutterwave hosted checkout session on the server.
 * In production, live Flutterwave configuration is mandatory.
 */
export async function createFlutterwaveCheckout(params: {
  txRef: string;
  amount: number;
  currency: Currency;
  customerEmail: string;
  redirectUrl: string;
  title: string;
  description: string;
}): Promise<{ checkoutUrl: string; flwRef?: string }> {
  const useLive = isProductionEnv()
    ? Boolean(assertProductionFlutterwaveConfig())
    : isLiveFlutterwaveConfigured();

  if (useLive) {
    const secretKey = process.env.FLUTTERWAVE_SECRET_KEY!;
    const res = await fetch("https://api.flutterwave.com/v3/payments", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${secretKey}`,
      },
      body: JSON.stringify({
        tx_ref: params.txRef,
        amount: params.amount,
        currency: params.currency,
        redirect_url: params.redirectUrl,
        payment_options: "card,mobilemoney",
        customer: {
          email: params.customerEmail,
        },
        customizations: {
          title: params.title,
          description: params.description,
        },
      }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || "Failed to create Flutterwave checkout session");
    }

    const data = await res.json();
    return {
      checkoutUrl: data.data.link,
    };
  }

  assertNotProductionInMemoryFallback("Flutterwave Checkout");
  // Simulated Test Sandbox Checkout link (strictly dev/test only)
  const checkoutUrl = `/api/payments/test-checkout?tx_ref=${encodeURIComponent(
    params.txRef
  )}&amount=${params.amount}&currency=${params.currency}`;

  return {
    checkoutUrl,
    flwRef: `FLW_MOCK_${Date.now()}`,
  };
}

/**
 * Queries Flutterwave API directly to verify the status, amount, and currency of a transaction.
 * Never trusts the browser or untrusted webhook payloads alone.
 */
export async function verifyTransactionWithFlutterwave(
  transactionId: number | string,
  expectedForTestMode?: { txRef: string; amount: number; currency: Currency }
): Promise<{
  verified: boolean;
  status: string;
  amount: number;
  currency: string;
  paymentType: PaymentMethod;
  txRef: string;
  flwRef: string;
}> {
  const useLive = isProductionEnv()
    ? Boolean(assertProductionFlutterwaveConfig())
    : isLiveFlutterwaveConfigured();

  if (useLive) {
    const secretKey = process.env.FLUTTERWAVE_SECRET_KEY!;
    const res = await fetch(
      `https://api.flutterwave.com/v3/transactions/${encodeURIComponent(String(transactionId))}/verify`,
      {
        headers: {
          Authorization: `Bearer ${secretKey}`,
        },
      }
    );

    if (!res.ok) {
      throw new Error(`Flutterwave API returned HTTP ${res.status} on verification.`);
    }

    const data = await res.json();
    const item = data.data;

    let paymentType: PaymentMethod = "unknown";
    if (item.payment_type?.includes("card")) paymentType = "card";
    if (item.payment_type?.includes("mobile")) paymentType = "mobilemoney";

    return {
      verified: item.status === "successful",
      status: item.status,
      amount: Number(item.amount),
      currency: String(item.currency),
      paymentType,
      txRef: String(item.tx_ref),
      flwRef: String(item.flw_ref || transactionId),
    };
  }

  assertNotProductionInMemoryFallback("Flutterwave Verification");
  // Test mode verification simulation (strictly dev/test only)
  return {
    verified: true,
    status: "successful",
    amount: expectedForTestMode?.amount ?? 0,
    currency: expectedForTestMode?.currency ?? "USD",
    paymentType: "card",
    txRef: expectedForTestMode?.txRef ?? String(transactionId),
    flwRef: `FLW_TEST_${transactionId}`,
  };
}
