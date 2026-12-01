import { NextResponse } from "next/server";
import { logoutSession, AUTH_COOKIE_NAME } from "@/lib/supabase/store";
import { authenticateRequest } from "@/lib/supabase/server-auth";
import { enforceSameOrigin, getAuthCookieClearOptions } from "@/lib/security/origin-guard";

export async function POST(req: Request) {
  const csrfError = enforceSameOrigin(req);
  if (csrfError) return csrfError;

  const auth = await authenticateRequest(req);
  if (auth) {
    await logoutSession(auth.token);
  }

  const response = NextResponse.json({ success: true });
  response.cookies.set(AUTH_COOKIE_NAME, "", getAuthCookieClearOptions());
  return response;
}
