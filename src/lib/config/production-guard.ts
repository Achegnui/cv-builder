/**
 * Runtime configuration guards for production deployments.
 * Ensures the app fails fast with clear errors if required secrets or services
 * are missing in production, and prevents in-memory stores or mocks from running.
 */

export const TEST_WEBHOOK_HASH_SENTINEL = "cv_flw_test_secret_hash_2026";

export function isProductionEnv(): boolean {
  return process.env.NODE_ENV === "production";
}

export function isValidConfiguredSecret(value: string | undefined): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (lower.includes("placeholder") || lower.includes("your-") || lower === "changeme") {
    return false;
  }
  return true;
}

/**
 * Verifies Supabase configuration when running in production.
 * Returns validated config or throws a clear error listing missing variable names.
 */
export function assertProductionSupabaseConfig(): {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
} {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  const missing: string[] = [];
  if (!isValidConfiguredSecret(url)) missing.push("NEXT_PUBLIC_SUPABASE_URL");
  if (!isValidConfiguredSecret(anonKey)) missing.push("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  if (!isValidConfiguredSecret(serviceRoleKey)) missing.push("SUPABASE_SERVICE_ROLE_KEY");

  if (missing.length > 0) {
    throw new Error(
      `[Production Config Error] Missing required Supabase configuration: ${missing.join(
        ", "
      )}. In-memory database fallback is disabled when NODE_ENV=production.`
    );
  }

  return {
    url: url!,
    anonKey: anonKey!,
    serviceRoleKey: serviceRoleKey!,
  };
}

/**
 * Verifies Flutterwave configuration when running in production.
 */
export function assertProductionFlutterwaveConfig(): {
  secretKey: string;
  webhookSecretHash: string;
} {
  const secretKey = process.env.FLUTTERWAVE_SECRET_KEY;
  const webhookSecretHash = process.env.FLUTTERWAVE_WEBHOOK_SECRET_HASH;

  const missing: string[] = [];
  if (!isValidConfiguredSecret(secretKey)) missing.push("FLUTTERWAVE_SECRET_KEY");
  if (!isValidConfiguredSecret(webhookSecretHash)) {
    missing.push("FLUTTERWAVE_WEBHOOK_SECRET_HASH");
  } else if (webhookSecretHash === TEST_WEBHOOK_HASH_SENTINEL) {
    throw new Error(
      "[Production Config Error] FLUTTERWAVE_WEBHOOK_SECRET_HASH cannot use the development default hash in production."
    );
  }

  if (missing.length > 0) {
    throw new Error(
      `[Production Config Error] Missing required Flutterwave configuration: ${missing.join(
        ", "
      )}. Test-mode payment fallbacks are disabled when NODE_ENV=production.`
    );
  }

  return {
    secretKey: secretKey!,
    webhookSecretHash: webhookSecretHash!,
  };
}

/**
 * Verifies Anthropic API key configuration when running in production.
 */
export function assertProductionAIConfig(): { apiKey: string } {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!isValidConfiguredSecret(apiKey)) {
    throw new Error(
      "[Production Config Error] Missing required AI configuration: ANTHROPIC_API_KEY. Mock AI responses are disabled when NODE_ENV=production."
    );
  }
  return { apiKey };
}

/**
 * Hard guard called before touching any in-memory store or mock generator.
 */
export function assertNotProductionInMemoryFallback(componentName: string): void {
  if (isProductionEnv()) {
    throw new Error(
      `[Production Security Error] ${componentName} cannot use in-memory or mock fallback when NODE_ENV=production.`
    );
  }
}
