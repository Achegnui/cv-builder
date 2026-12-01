#!/usr/bin/env node
/**
 * Real Supabase Row-Level Security (RLS) & Atomic RPC Verification Script.
 *
 * Run this against a real Supabase project after applying `src/lib/supabase/schema.sql`.
 *
 * Required environment variables (can be loaded from `.env.local`):
 *   NEXT_PUBLIC_SUPABASE_URL
 *   NEXT_PUBLIC_SUPABASE_ANON_KEY
 *   SUPABASE_SERVICE_ROLE_KEY
 *
 * Usage:
 *   node --env-file=.env.local scripts/test-supabase-rls.mjs
 */

import assert from "node:assert/strict";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !ANON_KEY || !SERVICE_ROLE_KEY) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, or SUPABASE_SERVICE_ROLE_KEY."
  );
  console.error("Run with: node --env-file=.env.local scripts/test-supabase-rls.mjs");
  process.exit(1);
}

async function createTestUser(email, password) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
    },
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(`Failed to create test user ${email}: ${JSON.stringify(data)}`);
  }

  const loginRes = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: ANON_KEY,
    },
    body: JSON.stringify({ email, password }),
  });
  const loginData = await loginRes.json();
  if (!loginRes.ok) {
    throw new Error(`Failed to sign in test user ${email}: ${JSON.stringify(loginData)}`);
  }

  return {
    id: data.id,
    email,
    accessToken: loginData.access_token,
  };
}

async function deleteTestUser(userId) {
  await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${userId}`, {
    method: "DELETE",
    headers: {
      apikey: SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
    },
  });
}

async function main() {
  const suffix = Date.now();
  const password = `RlsTest!${suffix}`;
  let userA;
  let userB;

  try {
    console.log("1. Creating two temporary test users (User A and User B)...");
    userA = await createTestUser(`rls-a-${suffix}@example.com`, password);
    userB = await createTestUser(`rls-b-${suffix}@example.com`, password);

    // Test 1: User A inserts a CV version
    console.log("2. Testing INSERT policy on cv_versions for User A...");
    const insertRes = await fetch(`${SUPABASE_URL}/rest/v1/cv_versions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: ANON_KEY,
        Authorization: `Bearer ${userA.accessToken}`,
        Prefer: "return=representation",
      },
      body: JSON.stringify({
        user_id: userA.id,
        title: "RLS Test CV",
        cv_data: { profile: { fullName: "Test User A" } },
      }),
    });
    assert.equal(insertRes.status, 201, "User A should be able to INSERT their own CV");
    const [createdCv] = await insertRes.json();
    assert.ok(createdCv?.id, "Created CV should have an ID");

    // Test 2: User A tries to INSERT a CV claiming user_id = User B (must fail RLS)
    console.log("3. Testing INSERT spoofing protection (User A -> User B user_id)...");
    const spoofRes = await fetch(`${SUPABASE_URL}/rest/v1/cv_versions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: ANON_KEY,
        Authorization: `Bearer ${userA.accessToken}`,
      },
      body: JSON.stringify({
        user_id: userB.id,
        title: "Spoofed CV",
        cv_data: {},
      }),
    });
    assert.ok(
      spoofRes.status === 401 || spoofRes.status === 403,
      `Spoofed INSERT must be rejected by RLS (got ${spoofRes.status})`
    );

    // Test 3: User B tries to SELECT, UPDATE, DELETE User A's CV
    console.log("4. Testing cross-user SELECT/UPDATE/DELETE isolation on cv_versions...");
    const readBRes = await fetch(
      `${SUPABASE_URL}/rest/v1/cv_versions?id=eq.${encodeURIComponent(createdCv.id)}`,
      {
        headers: {
          apikey: ANON_KEY,
          Authorization: `Bearer ${userB.accessToken}`,
        },
      }
    );
    const readBData = await readBRes.json();
    assert.equal(readBData.length, 0, "User B must see 0 rows when querying User A's CV");

    const updateBRes = await fetch(
      `${SUPABASE_URL}/rest/v1/cv_versions?id=eq.${encodeURIComponent(createdCv.id)}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          apikey: ANON_KEY,
          Authorization: `Bearer ${userB.accessToken}`,
          Prefer: "return=representation",
        },
        body: JSON.stringify({ title: "Hacked by B" }),
      }
    );
    const updateBData = await updateBRes.json();
    assert.equal(updateBData.length, 0, "User B must not be able to UPDATE User A's CV");

    const deleteBRes = await fetch(
      `${SUPABASE_URL}/rest/v1/cv_versions?id=eq.${encodeURIComponent(createdCv.id)}`,
      {
        method: "DELETE",
        headers: {
          apikey: ANON_KEY,
          Authorization: `Bearer ${userB.accessToken}`,
          Prefer: "return=representation",
        },
      }
    );
    const deleteBData = await deleteBRes.json();
    assert.equal(deleteBData.length, 0, "User B must not be able to DELETE User A's CV");

    // Test 4: User A cannot directly grant themselves entitlements
    console.log("5. Testing that client users cannot INSERT/UPDATE user_entitlements...");
    const selfGrantRes = await fetch(`${SUPABASE_URL}/rest/v1/user_entitlements`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: ANON_KEY,
        Authorization: `Bearer ${userA.accessToken}`,
      },
      body: JSON.stringify({
        user_id: userA.id,
        is_lifetime: true,
        export_credits: 999,
      }),
    });
    assert.ok(
      selfGrantRes.status === 401 || selfGrantRes.status === 403,
      `User must not be able to self-grant entitlements (got ${selfGrantRes.status})`
    );

    // Test 5: Atomic credit consumption via service_role RPC
    console.log("6. Testing atomic fulfill_payment_transaction + consume_export_credit RPCs...");
    const txRef = `cv_tx_rls_${suffix}`;
    await fetch(`${SUPABASE_URL}/rest/v1/payment_transactions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SERVICE_ROLE_KEY,
        Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
      },
      body: JSON.stringify({
        tx_ref: txRef,
        user_id: userA.id,
        customer_email: userA.email,
        plan_type: "per_export",
        amount: 2.99,
        currency: "USD",
        status: "pending",
      }),
    });

    const fulfill1 = await fetch(`${SUPABASE_URL}/rest/v1/rpc/fulfill_payment_transaction`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SERVICE_ROLE_KEY,
        Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
      },
      body: JSON.stringify({
        p_tx_ref: txRef,
        p_flw_ref: "FLW_RLS_TEST",
        p_payment_method: "card",
        p_receipt_id: `REC-RLS-${suffix}`,
        p_plan_name: "Single Clean Export Pass",
      }),
    });
    const fulfill1Json = await fulfill1.json();
    assert.equal(fulfill1Json.already_processed, false, "First fulfillment should process");
    assert.equal(fulfill1Json.export_credits, 1, "User A should have 1 export credit");

    // Replayed fulfillment must be idempotent
    const fulfill2 = await fetch(`${SUPABASE_URL}/rest/v1/rpc/fulfill_payment_transaction`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SERVICE_ROLE_KEY,
        Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
      },
      body: JSON.stringify({
        p_tx_ref: txRef,
        p_flw_ref: "FLW_RLS_TEST",
        p_payment_method: "card",
        p_receipt_id: `REC-RLS-DUP-${suffix}`,
        p_plan_name: "Single Clean Export Pass",
      }),
    });
    const fulfill2Json = await fulfill2.json();
    assert.equal(fulfill2Json.already_processed, true, "Replay must be marked already_processed");
    assert.equal(fulfill2Json.export_credits, 1, "Credits must stay at 1 after replay");

    // Atomic credit consumption
    const consume1 = await fetch(`${SUPABASE_URL}/rest/v1/rpc/consume_export_credit`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SERVICE_ROLE_KEY,
        Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
      },
      body: JSON.stringify({ p_user_id: userA.id }),
    });
    assert.equal(await consume1.json(), true, "First credit consumption should succeed");

    const consume2 = await fetch(`${SUPABASE_URL}/rest/v1/rpc/consume_export_credit`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SERVICE_ROLE_KEY,
        Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
      },
      body: JSON.stringify({ p_user_id: userA.id }),
    });
    assert.equal(await consume2.json(), false, "Second credit consumption must fail when credits=0");

    console.log("ALL REAL SUPABASE RLS & ATOMIC RPC CHECKS PASSED!");
  } finally {
    console.log("Cleaning up temporary test users...");
    if (userA?.id) await deleteTestUser(userA.id);
    if (userB?.id) await deleteTestUser(userB.id);
  }
}

main().catch((err) => {
  console.error("RLS verification failed:", err);
  process.exit(1);
});
