import crypto from "crypto";
import type {
  Currency,
  PaymentMethod,
  PaymentPlanType,
  PaymentTransaction,
  Receipt,
  UserEntitlement,
} from "./types";
import { PRICING_PLANS } from "./pricing";
import {
  isProductionEnv,
  isValidConfiguredSecret,
  assertProductionSupabaseConfig,
  assertNotProductionInMemoryFallback,
} from "@/lib/config/production-guard";

// In-memory payment collections (strictly non-production local/test only)
const transactionsByTxRef: Map<string, PaymentTransaction> = new Map();
const entitlementsByUserId: Map<string, UserEntitlement> = new Map();
const receiptsById: Map<string, Receipt> = new Map();

function shouldUseSupabaseDatabase(): { url: string; serviceRoleKey: string } | null {
  if (isProductionEnv()) {
    const cfg = assertProductionSupabaseConfig();
    return { url: cfg.url, serviceRoleKey: cfg.serviceRoleKey };
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (isValidConfiguredSecret(url) && isValidConfiguredSecret(serviceRoleKey)) {
    return { url, serviceRoleKey };
  }

  return null;
}

/**
 * Resets the in-memory payment store (for test suite isolation)
 */
export function resetPaymentStore(): void {
  assertNotProductionInMemoryFallback("Payment Store Reset");
  transactionsByTxRef.clear();
  entitlementsByUserId.clear();
  receiptsById.clear();
}

function mapRowToTransaction(row: any): PaymentTransaction {
  return {
    id: row.id,
    txRef: row.tx_ref,
    flwRef: row.flw_ref || undefined,
    userId: row.user_id || "",
    customerEmail: row.customer_email,
    planType: row.plan_type,
    amount: Number(row.amount),
    currency: row.currency,
    status: row.status,
    paymentMethod: row.payment_method,
    receiptId: row.receipt_id || undefined,
    createdAt: row.created_at,
    processedAt: row.processed_at || undefined,
  };
}

function mapRowToReceipt(row: any): Receipt {
  return {
    id: row.id,
    transactionId: row.transaction_id,
    txRef: row.tx_ref,
    userId: row.user_id || "",
    customerEmail: row.customer_email,
    planType: row.plan_type,
    planName: row.plan_name,
    amount: Number(row.amount),
    currency: row.currency,
    paymentMethod: row.payment_method,
    issuedAt: row.issued_at,
  };
}

/**
 * Retrieves the current entitlement for a user.
 * Defaults to free tier (0 credits, lifetime = false).
 */
export async function getUserEntitlement(userId: string): Promise<UserEntitlement> {
  if (!userId) {
    return {
      userId: "",
      isLifetime: false,
      exportCredits: 0,
      updatedAt: new Date().toISOString(),
    };
  }

  const db = shouldUseSupabaseDatabase();
  if (db) {
    const res = await fetch(
      `${db.url}/rest/v1/user_entitlements?user_id=eq.${encodeURIComponent(userId)}&select=*`,
      {
        headers: {
          apikey: db.serviceRoleKey,
          Authorization: `Bearer ${db.serviceRoleKey}`,
        },
      }
    );

    if (!res.ok) {
      throw new Error("Failed to query user entitlements from database.");
    }

    const rows = await res.json();
    if (!rows || rows.length === 0) {
      return {
        userId,
        isLifetime: false,
        exportCredits: 0,
        updatedAt: new Date().toISOString(),
      };
    }

    return {
      userId: rows[0].user_id,
      isLifetime: Boolean(rows[0].is_lifetime),
      exportCredits: Number(rows[0].export_credits),
      updatedAt: rows[0].updated_at,
    };
  }

  assertNotProductionInMemoryFallback("Payment Store");
  const existing = entitlementsByUserId.get(userId);
  if (existing) {
    return existing;
  }

  const defaultEntitlement: UserEntitlement = {
    userId,
    isLifetime: false,
    exportCredits: 0,
    updatedAt: new Date().toISOString(),
  };

  entitlementsByUserId.set(userId, defaultEntitlement);
  return defaultEntitlement;
}

/**
 * Checks if a user has clean export privileges (either lifetime or > 0 credits).
 */
export async function hasCleanExportAccess(userId: string): Promise<boolean> {
  if (!userId) return false;
  const entitlement = await getUserEntitlement(userId);
  return entitlement.isLifetime || entitlement.exportCredits > 0;
}

/**
 * Atomically consumes 1 export credit for a user if they do not have lifetime access.
 * In production, uses PostgreSQL `consume_export_credit` RPC (`WHERE export_credits > 0`)
 * so concurrent requests can never result in negative credits.
 */
export async function consumeExportCredit(userId: string): Promise<boolean> {
  if (!userId) return false;

  const db = shouldUseSupabaseDatabase();
  if (db) {
    const res = await fetch(`${db.url}/rest/v1/rpc/consume_export_credit`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: db.serviceRoleKey,
        Authorization: `Bearer ${db.serviceRoleKey}`,
      },
      body: JSON.stringify({ p_user_id: userId }),
    });

    if (!res.ok) {
      throw new Error("Failed to consume export credit in database.");
    }

    const consumed = await res.json();
    return Boolean(consumed);
  }

  assertNotProductionInMemoryFallback("Payment Store");
  const entitlement = await getUserEntitlement(userId);

  if (entitlement.isLifetime) {
    return true;
  }

  if (entitlement.exportCredits > 0) {
    entitlement.exportCredits -= 1;
    entitlement.updatedAt = new Date().toISOString();
    entitlementsByUserId.set(userId, entitlement);
    return true;
  }

  return false;
}

/**
 * Creates a new pending payment transaction with a unique tx_ref.
 */
export async function createPendingTransaction(params: {
  userId: string;
  customerEmail: string;
  planType: PaymentPlanType;
  amount: number;
  currency: Currency;
  txRef?: string;
}): Promise<PaymentTransaction> {
  const txRef = params.txRef || `cv_tx_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
  const now = new Date().toISOString();

  const db = shouldUseSupabaseDatabase();
  if (db) {
    const res = await fetch(`${db.url}/rest/v1/payment_transactions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: db.serviceRoleKey,
        Authorization: `Bearer ${db.serviceRoleKey}`,
        Prefer: "return=representation",
      },
      body: JSON.stringify({
        id: crypto.randomUUID(),
        tx_ref: txRef,
        user_id: params.userId,
        customer_email: params.customerEmail,
        plan_type: params.planType,
        amount: params.amount,
        currency: params.currency,
        status: "pending",
        payment_method: "unknown",
        created_at: now,
      }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || "Failed to persist pending transaction in database.");
    }

    const rows = await res.json();
    const row = Array.isArray(rows) ? rows[0] : rows;
    return mapRowToTransaction(row);
  }

  assertNotProductionInMemoryFallback("Payment Store");
  if (transactionsByTxRef.has(txRef)) {
    throw new Error(`Duplicate transaction reference "${txRef}".`);
  }

  const transaction: PaymentTransaction = {
    id: crypto.randomUUID(),
    txRef,
    userId: params.userId,
    customerEmail: params.customerEmail,
    planType: params.planType,
    amount: params.amount,
    currency: params.currency,
    status: "pending",
    paymentMethod: "unknown",
    createdAt: now,
  };

  transactionsByTxRef.set(txRef, transaction);
  return transaction;
}

/**
 * Looks up a transaction by txRef.
 */
export async function getTransactionByTxRef(txRef: string): Promise<PaymentTransaction | null> {
  const db = shouldUseSupabaseDatabase();
  if (db) {
    const res = await fetch(
      `${db.url}/rest/v1/payment_transactions?tx_ref=eq.${encodeURIComponent(txRef)}&select=*`,
      {
        headers: {
          apikey: db.serviceRoleKey,
          Authorization: `Bearer ${db.serviceRoleKey}`,
        },
      }
    );

    if (!res.ok) return null;
    const rows = await res.json();
    if (!rows || rows.length === 0) return null;
    return mapRowToTransaction(rows[0]);
  }

  assertNotProductionInMemoryFallback("Payment Store");
  return transactionsByTxRef.get(txRef) || null;
}

/**
 * Idempotently fulfills a payment transaction.
 * In production, invokes atomic PostgreSQL RPC `fulfill_payment_transaction` which locks the row,
 * transitions `status` from `'pending'` -> `'successful'` exactly once, inserts a unique receipt,
 * and increments credits/lifetime access atomically.
 */
export async function fulfillTransaction(params: {
  txRef: string;
  flwRef?: string;
  paymentMethod?: PaymentMethod;
  amount?: number;
  currency?: Currency;
}): Promise<{
  alreadyProcessed: boolean;
  transaction: PaymentTransaction;
  entitlement: UserEntitlement;
  receipt?: Receipt;
}> {
  const existingTx = await getTransactionByTxRef(params.txRef);
  if (!existingTx) {
    throw new Error(`Transaction with reference "${params.txRef}" not found.`);
  }

  const planName = PRICING_PLANS[existingTx.planType]?.name || "Export Pass";
  const receiptId = `REC-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;

  const db = shouldUseSupabaseDatabase();
  if (db) {
    const res = await fetch(`${db.url}/rest/v1/rpc/fulfill_payment_transaction`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: db.serviceRoleKey,
        Authorization: `Bearer ${db.serviceRoleKey}`,
      },
      body: JSON.stringify({
        p_tx_ref: params.txRef,
        p_flw_ref: params.flwRef || "",
        p_payment_method: params.paymentMethod || existingTx.paymentMethod || "unknown",
        p_receipt_id: receiptId,
        p_plan_name: planName,
      }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || "Failed to fulfill payment transaction in database.");
    }

    const result = await res.json();
    return {
      alreadyProcessed: Boolean(result.already_processed),
      transaction: mapRowToTransaction(result.transaction),
      entitlement: result.entitlement
        ? {
            userId: result.entitlement.user_id,
            isLifetime: Boolean(result.entitlement.is_lifetime),
            exportCredits: Number(result.entitlement.export_credits),
            updatedAt: result.entitlement.updated_at,
          }
        : await getUserEntitlement(existingTx.userId),
      receipt: result.receipt ? mapRowToReceipt(result.receipt) : undefined,
    };
  }

  assertNotProductionInMemoryFallback("Payment Store");
  const transaction = transactionsByTxRef.get(params.txRef)!;

  // Idempotency check: if already processed and successful, return immediately without duplicate fulfillment
  if (transaction.status === "successful" && transaction.processedAt) {
    const existingEntitlement = await getUserEntitlement(transaction.userId);
    const existingReceipt = transaction.receiptId
      ? receiptsById.get(transaction.receiptId)
      : undefined;

    return {
      alreadyProcessed: true,
      transaction,
      entitlement: existingEntitlement,
      receipt: existingReceipt,
    };
  }

  // Fulfill transaction
  const now = new Date().toISOString();
  transaction.status = "successful";
  transaction.processedAt = now;
  if (params.flwRef) transaction.flwRef = params.flwRef;
  if (params.paymentMethod) transaction.paymentMethod = params.paymentMethod;

  // Update user entitlement
  const entitlement = await getUserEntitlement(transaction.userId);
  if (transaction.planType === "lifetime") {
    entitlement.isLifetime = true;
  } else if (transaction.planType === "per_export") {
    entitlement.exportCredits += 1;
  }
  entitlement.updatedAt = now;
  entitlementsByUserId.set(transaction.userId, entitlement);

  const receipt: Receipt = {
    id: receiptId,
    transactionId: transaction.id,
    txRef: transaction.txRef,
    userId: transaction.userId,
    customerEmail: transaction.customerEmail,
    planType: transaction.planType,
    planName,
    amount: transaction.amount,
    currency: transaction.currency,
    paymentMethod: transaction.paymentMethod,
    issuedAt: now,
  };

  receiptsById.set(receiptId, receipt);
  transaction.receiptId = receiptId;

  return {
    alreadyProcessed: false,
    transaction,
    entitlement,
    receipt,
  };
}

/**
 * Lists all receipts issued to a specific user.
 */
export async function getUserReceipts(userId: string): Promise<Receipt[]> {
  if (!userId) return [];

  const db = shouldUseSupabaseDatabase();
  if (db) {
    const res = await fetch(
      `${db.url}/rest/v1/payment_receipts?user_id=eq.${encodeURIComponent(userId)}&order=issued_at.desc`,
      {
        headers: {
          apikey: db.serviceRoleKey,
          Authorization: `Bearer ${db.serviceRoleKey}`,
        },
      }
    );

    if (!res.ok) {
      throw new Error("Failed to load user receipts from database.");
    }

    const rows = await res.json();
    return (rows || []).map(mapRowToReceipt);
  }

  assertNotProductionInMemoryFallback("Payment Store");
  const results: Receipt[] = [];
  for (const receipt of receiptsById.values()) {
    if (receipt.userId === userId) {
      results.push(receipt);
    }
  }
  return results.sort((a, b) => new Date(b.issuedAt).getTime() - new Date(a.issuedAt).getTime());
}
