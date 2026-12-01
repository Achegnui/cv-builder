-- =========================================================================
-- Phase 8 (Hardened): Supabase PostgreSQL Schema, RLS Policies & Atomic RPCs
-- Multi-tenant isolation ensuring User A cannot read or modify User B's CVs,
-- tamper with payments/credits, or replay webhooks.
-- =========================================================================

-- -------------------------------------------------------------------------
-- 1. CV Versions Table & Full Row Level Security (SELECT, INSERT, UPDATE, DELETE)
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cv_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'Untitled CV',
  cv_data JSONB NOT NULL,
  vault_data JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_cv_versions_user_id ON public.cv_versions (user_id);
CREATE INDEX IF NOT EXISTS idx_cv_versions_updated_at ON public.cv_versions (updated_at DESC);

ALTER TABLE public.cv_versions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can only select their own cv versions" ON public.cv_versions;
CREATE POLICY "Users can only select their own cv versions"
  ON public.cv_versions
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can only insert their own cv versions" ON public.cv_versions;
CREATE POLICY "Users can only insert their own cv versions"
  ON public.cv_versions
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can only update their own cv versions" ON public.cv_versions;
CREATE POLICY "Users can only update their own cv versions"
  ON public.cv_versions
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can only delete their own cv versions" ON public.cv_versions;
CREATE POLICY "Users can only delete their own cv versions"
  ON public.cv_versions
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- Automatic updated_at timestamp trigger
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = timezone('utc'::text, now());
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_cv_versions_updated_at ON public.cv_versions;
CREATE TRIGGER trigger_cv_versions_updated_at
  BEFORE UPDATE ON public.cv_versions
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- -------------------------------------------------------------------------
-- 2. User Entitlements Table (Credits & Lifetime Passes)
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_entitlements (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  is_lifetime BOOLEAN NOT NULL DEFAULT FALSE,
  export_credits INTEGER NOT NULL DEFAULT 0 CHECK (export_credits >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.user_entitlements ENABLE ROW LEVEL SECURITY;

-- Users can read their own entitlement, but NEVER directly insert/update/delete credits
DROP POLICY IF EXISTS "Users can select their own entitlement" ON public.user_entitlements;
CREATE POLICY "Users can select their own entitlement"
  ON public.user_entitlements
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Deny direct insert on user_entitlements" ON public.user_entitlements;
CREATE POLICY "Deny direct insert on user_entitlements"
  ON public.user_entitlements
  FOR INSERT
  TO authenticated, anon
  WITH CHECK (FALSE);

DROP POLICY IF EXISTS "Deny direct update on user_entitlements" ON public.user_entitlements;
CREATE POLICY "Deny direct update on user_entitlements"
  ON public.user_entitlements
  FOR UPDATE
  TO authenticated, anon
  USING (FALSE)
  WITH CHECK (FALSE);

DROP POLICY IF EXISTS "Deny direct delete on user_entitlements" ON public.user_entitlements;
CREATE POLICY "Deny direct delete on user_entitlements"
  ON public.user_entitlements
  FOR DELETE
  TO authenticated, anon
  USING (FALSE);

-- -------------------------------------------------------------------------
-- 3. Payment Transactions Table (Unique constraint on tx_ref for idempotency)
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tx_ref TEXT UNIQUE NOT NULL,
  flw_ref TEXT,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  customer_email TEXT NOT NULL,
  plan_type TEXT NOT NULL CHECK (plan_type IN ('per_export', 'lifetime')),
  amount NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL CHECK (currency IN ('USD', 'XAF', 'EUR', 'GBP')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'successful', 'failed')),
  payment_method TEXT NOT NULL DEFAULT 'unknown',
  receipt_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  processed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_payment_transactions_user_id ON public.payment_transactions (user_id);

ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can select their own transactions" ON public.payment_transactions;
CREATE POLICY "Users can select their own transactions"
  ON public.payment_transactions
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Deny direct insert on payment_transactions" ON public.payment_transactions;
CREATE POLICY "Deny direct insert on payment_transactions"
  ON public.payment_transactions
  FOR INSERT
  TO authenticated, anon
  WITH CHECK (FALSE);

DROP POLICY IF EXISTS "Deny direct update on payment_transactions" ON public.payment_transactions;
CREATE POLICY "Deny direct update on payment_transactions"
  ON public.payment_transactions
  FOR UPDATE
  TO authenticated, anon
  USING (FALSE)
  WITH CHECK (FALSE);

DROP POLICY IF EXISTS "Deny direct delete on payment_transactions" ON public.payment_transactions;
CREATE POLICY "Deny direct delete on payment_transactions"
  ON public.payment_transactions
  FOR DELETE
  TO authenticated, anon
  USING (FALSE);

-- -------------------------------------------------------------------------
-- 4. Payment Receipts Table
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_receipts (
  id TEXT PRIMARY KEY,
  transaction_id UUID NOT NULL REFERENCES public.payment_transactions(id) ON DELETE RESTRICT,
  tx_ref TEXT UNIQUE NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  customer_email TEXT NOT NULL,
  plan_type TEXT NOT NULL,
  plan_name TEXT NOT NULL,
  amount NUMERIC(10, 2) NOT NULL,
  currency TEXT NOT NULL,
  payment_method TEXT NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_payment_receipts_user_id ON public.payment_receipts (user_id, issued_at DESC);

ALTER TABLE public.payment_receipts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can select their own receipts" ON public.payment_receipts;
CREATE POLICY "Users can select their own receipts"
  ON public.payment_receipts
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Deny direct insert on payment_receipts" ON public.payment_receipts;
CREATE POLICY "Deny direct insert on payment_receipts"
  ON public.payment_receipts
  FOR INSERT
  TO authenticated, anon
  WITH CHECK (FALSE);

DROP POLICY IF EXISTS "Deny direct update on payment_receipts" ON public.payment_receipts;
CREATE POLICY "Deny direct update on payment_receipts"
  ON public.payment_receipts
  FOR UPDATE
  TO authenticated, anon
  USING (FALSE)
  WITH CHECK (FALSE);

DROP POLICY IF EXISTS "Deny direct delete on payment_receipts" ON public.payment_receipts;
CREATE POLICY "Deny direct delete on payment_receipts"
  ON public.payment_receipts
  FOR DELETE
  TO authenticated, anon
  USING (FALSE);

-- -------------------------------------------------------------------------
-- 5. Rate Limits Table (Server-only persistent sliding window)
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rate_limits (
  key TEXT PRIMARY KEY,
  timestamps_ms BIGINT[] NOT NULL DEFAULT '{}'::BIGINT[],
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Deny all client select on rate_limits" ON public.rate_limits;
CREATE POLICY "Deny all client select on rate_limits"
  ON public.rate_limits FOR SELECT TO authenticated, anon USING (FALSE);

DROP POLICY IF EXISTS "Deny all client insert on rate_limits" ON public.rate_limits;
CREATE POLICY "Deny all client insert on rate_limits"
  ON public.rate_limits FOR INSERT TO authenticated, anon WITH CHECK (FALSE);

DROP POLICY IF EXISTS "Deny all client update on rate_limits" ON public.rate_limits;
CREATE POLICY "Deny all client update on rate_limits"
  ON public.rate_limits FOR UPDATE TO authenticated, anon USING (FALSE) WITH CHECK (FALSE);

DROP POLICY IF EXISTS "Deny all client delete on rate_limits" ON public.rate_limits;
CREATE POLICY "Deny all client delete on rate_limits"
  ON public.rate_limits FOR DELETE TO authenticated, anon USING (FALSE);

-- -------------------------------------------------------------------------
-- 6. Atomic Server RPCs (Service Role / SECURITY DEFINER)
-- -------------------------------------------------------------------------

-- Atomic, idempotent payment fulfillment.
-- Conditional UPDATE WHERE status = 'pending' guarantees concurrent or replayed
-- webhooks with the same tx_ref can only grant credits once.
CREATE OR REPLACE FUNCTION public.fulfill_payment_transaction(
  p_tx_ref TEXT,
  p_flw_ref TEXT,
  p_payment_method TEXT,
  p_receipt_id TEXT,
  p_plan_name TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tx public.payment_transactions%ROWTYPE;
  v_entitlement public.user_entitlements%ROWTYPE;
  v_receipt public.payment_receipts%ROWTYPE;
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
  -- Attempt atomic transition from 'pending' -> 'successful'
  UPDATE public.payment_transactions
  SET status = 'successful',
      processed_at = v_now,
      flw_ref = COALESCE(NULLIF(p_flw_ref, ''), flw_ref),
      payment_method = COALESCE(NULLIF(p_payment_method, ''), payment_method),
      receipt_id = p_receipt_id
  WHERE tx_ref = p_tx_ref AND status = 'pending'
  RETURNING * INTO v_tx;

  IF NOT FOUND THEN
    -- Check if it already succeeded (idempotent replay)
    SELECT * INTO v_tx FROM public.payment_transactions WHERE tx_ref = p_tx_ref;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Transaction with reference "%" not found', p_tx_ref;
    END IF;

    IF v_tx.status = 'successful' THEN
      SELECT * INTO v_entitlement FROM public.user_entitlements WHERE user_id = v_tx.user_id;
      SELECT * INTO v_receipt FROM public.payment_receipts WHERE tx_ref = p_tx_ref;
      RETURN jsonb_build_object(
        'already_processed', TRUE,
        'transaction', to_jsonb(v_tx),
        'entitlement', to_jsonb(v_entitlement),
        'receipt', to_jsonb(v_receipt)
      );
    END IF;

    RAISE EXCEPTION 'Transaction "%" is in non-fulfillable status "%"', p_tx_ref, v_tx.status;
  END IF;

  -- Grant entitlement atomically inside the same transaction
  IF v_tx.user_id IS NOT NULL THEN
    INSERT INTO public.user_entitlements (user_id, is_lifetime, export_credits, updated_at)
    VALUES (
      v_tx.user_id,
      (v_tx.plan_type = 'lifetime'),
      CASE WHEN v_tx.plan_type = 'per_export' THEN 1 ELSE 0 END,
      v_now
    )
    ON CONFLICT (user_id) DO UPDATE
    SET is_lifetime = public.user_entitlements.is_lifetime OR (v_tx.plan_type = 'lifetime'),
        export_credits = public.user_entitlements.export_credits + CASE WHEN v_tx.plan_type = 'per_export' THEN 1 ELSE 0 END,
        updated_at = v_now
    RETURNING * INTO v_entitlement;
  END IF;

  -- Issue official receipt (unique tx_ref prevents duplicates)
  INSERT INTO public.payment_receipts (
    id, transaction_id, tx_ref, user_id, customer_email, plan_type, plan_name, amount, currency, payment_method, issued_at
  ) VALUES (
    p_receipt_id, v_tx.id, v_tx.tx_ref, v_tx.user_id, v_tx.customer_email, v_tx.plan_type, p_plan_name, v_tx.amount, v_tx.currency, v_tx.payment_method, v_now
  )
  ON CONFLICT (tx_ref) DO NOTHING
  RETURNING * INTO v_receipt;

  RETURN jsonb_build_object(
    'already_processed', FALSE,
    'transaction', to_jsonb(v_tx),
    'entitlement', to_jsonb(v_entitlement),
    'receipt', to_jsonb(v_receipt)
  );
END;
$$;

-- Atomic credit consumption (prevents negative credits under concurrent requests)
CREATE OR REPLACE FUNCTION public.consume_export_credit(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_updated INT;
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.user_entitlements
    WHERE user_id = p_user_id AND is_lifetime = TRUE
  ) THEN
    RETURN TRUE;
  END IF;

  UPDATE public.user_entitlements
  SET export_credits = export_credits - 1,
      updated_at = timezone('utc'::text, now())
  WHERE user_id = p_user_id AND export_credits > 0;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated > 0;
END;
$$;

-- Atomic sliding-window rate limiter in PostgreSQL
CREATE OR REPLACE FUNCTION public.check_and_increment_rate_limit(
  p_key TEXT,
  p_max_requests INT,
  p_window_ms BIGINT,
  p_now_ms BIGINT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cutoff BIGINT := p_now_ms - p_window_ms;
  v_existing BIGINT[];
  v_recent BIGINT[];
  v_oldest BIGINT;
  v_reset_ms BIGINT;
BEGIN
  INSERT INTO public.rate_limits (key, timestamps_ms)
  VALUES (p_key, '{}'::BIGINT[])
  ON CONFLICT (key) DO NOTHING;

  SELECT timestamps_ms INTO v_existing
  FROM public.rate_limits
  WHERE key = p_key
  FOR UPDATE;

  SELECT COALESCE(array_agg(ts ORDER BY ts), '{}'::BIGINT[])
  INTO v_recent
  FROM unnest(COALESCE(v_existing, '{}'::BIGINT[])) AS ts
  WHERE ts > v_cutoff;

  IF COALESCE(array_length(v_recent, 1), 0) >= p_max_requests THEN
    v_oldest := v_recent[1];
    v_reset_ms := GREATEST(1000, (v_oldest + p_window_ms) - p_now_ms);
    RETURN jsonb_build_object(
      'allowed', FALSE,
      'remaining', 0,
      'reset_ms', v_reset_ms
    );
  END IF;

  v_recent := array_append(v_recent, p_now_ms);

  UPDATE public.rate_limits
  SET timestamps_ms = v_recent,
      updated_at = timezone('utc'::text, now())
  WHERE key = p_key;

  RETURN jsonb_build_object(
    'allowed', TRUE,
    'remaining', p_max_requests - COALESCE(array_length(v_recent, 1), 0),
    'reset_ms', p_window_ms
  );
END;
$$;

-- Restrict RPC execution from anonymous/public roles where only server service_role should invoke them
REVOKE EXECUTE ON FUNCTION public.fulfill_payment_transaction(TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.consume_export_credit(UUID) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.check_and_increment_rate_limit(TEXT, INT, BIGINT, BIGINT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fulfill_payment_transaction(TEXT, TEXT, TEXT, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.consume_export_credit(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.check_and_increment_rate_limit(TEXT, INT, BIGINT, BIGINT) TO service_role;
