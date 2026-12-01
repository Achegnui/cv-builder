#!/usr/bin/env node
/**
 * Build-time secret-leakage verification script.
 *
 * Scans the compiled Next.js client bundle directory (`.next/static/`) to verify
 * that no server-only environment variable names or configured secret values
 * were accidentally bundled into browser JavaScript.
 *
 * Usage:
 *   npm run build && node scripts/check-bundle-secrets.mjs
 */

import fs from "node:fs";
import path from "node:path";

const STATIC_DIR = path.resolve(process.cwd(), ".next", "static");

const SERVER_ONLY_ENV_NAMES = [
  "SUPABASE_SERVICE_ROLE_KEY",
  "FLUTTERWAVE_SECRET_KEY",
  "FLUTTERWAVE_ENCRYPTION_KEY",
  "FLUTTERWAVE_WEBHOOK_SECRET_HASH",
  "ANTHROPIC_API_KEY",
];

function walkFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath));
    } else if (entry.isFile() && /\.(js|mjs|cjs|css|json|txt)$/i.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

function main() {
  if (!fs.existsSync(STATIC_DIR)) {
    console.error(
      `[check-bundle-secrets] ERROR: "${STATIC_DIR}" does not exist. Run "npm run build" first.`
    );
    process.exit(1);
  }

  const files = walkFiles(STATIC_DIR);
  const violations = [];

  // Also check literal secret values if they are set in the build environment
  const secretValues = SERVER_ONLY_ENV_NAMES.map((name) => ({
    name,
    value: process.env[name],
  })).filter((entry) => entry.value && entry.value.length >= 12);

  for (const file of files) {
    const content = fs.readFileSync(file, "utf8");
    const relPath = path.relative(process.cwd(), file);

    for (const envName of SERVER_ONLY_ENV_NAMES) {
      if (content.includes(envName)) {
        violations.push({ file: relPath, reason: `Contains server-only key name "${envName}"` });
      }
    }

    for (const { name, value } of secretValues) {
      if (content.includes(value)) {
        violations.push({ file: relPath, reason: `Contains live secret value of "${name}"` });
      }
    }
  }

  if (violations.length > 0) {
    console.error("[check-bundle-secrets] FAILED: Server-only secrets detected in client bundle!");
    for (const v of violations) {
      console.error(`  - ${v.file}: ${v.reason}`);
    }
    process.exit(1);
  }

  console.log(
    `[check-bundle-secrets] PASSED: Scanned ${files.length} client bundle files. Zero server-only keys or secrets found.`
  );
}

main();
