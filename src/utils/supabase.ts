import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = import.meta.env.VITE_LOCAL_SUPABASE_URL as
  | string
  | undefined;
const SUPABASE_ANON_KEY = import.meta.env.VITE_LOCAL_SUPABASE_ANON_KEY as
  | string
  | undefined;
const FALLBACK_EMAIL = import.meta.env.VITE_LOCAL_SUPABASE_SERVICE_EMAIL as
  | string
  | undefined;
const FALLBACK_PASSWORD = import.meta.env
  .VITE_LOCAL_SUPABASE_SERVICE_PASSWORD as string | undefined;

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.warn(
    "Supabase env vars are not set. Extension will not work correctly."
  );
}

export const supabase = createClient(
  SUPABASE_URL ?? "",
  SUPABASE_ANON_KEY ?? ""
);

export const ensureAuthSession = async () => {
  try {
    const { data } = await supabase.auth.getSession();
    if (data.session) return data.session;
  } catch (err) {
    console.warn("[SocraticCoach] getSession failed, trying to re-auth", err);
  }

  // If we have service credentials, try them first (works even when anon is disabled).
  if (FALLBACK_EMAIL && FALLBACK_PASSWORD) {
    try {
      const { data: pwData, error: pwError } =
        await supabase.auth.signInWithPassword({
          email: FALLBACK_EMAIL,
          password: FALLBACK_PASSWORD,
        });
      if (pwError) {
        console.error("[SocraticCoach] Password sign-in failed", pwError);
      } else if (pwData.session) {
        return pwData.session;
      }
    } catch (err) {
      console.error("[SocraticCoach] Password sign-in threw", err);
    }
  }

  // Fall back to anonymous if allowed.
  try {
    const { data: anonData, error: anonError } =
      await supabase.auth.signInAnonymously();
    if (!anonError && anonData.session) return anonData.session;
    if (anonError) {
      console.warn(
        "[SocraticCoach] Anonymous sign-in failed/disabled",
        anonError
      );
    }
  } catch (err) {
    console.warn("[SocraticCoach] Anonymous sign-in threw", err);
  }

  console.error("[SocraticCoach] Supabase session could not be established");
  return null;
};
