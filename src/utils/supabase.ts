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

// Warn if service creds are present so you know they're unused in production.
if (FALLBACK_EMAIL || FALLBACK_PASSWORD) {
  console.warn(
    "[SocraticCoach] Service email/password provided but ignored; using per-user auth instead."
  );
}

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

  // Use anonymous auth to create a distinct user per browser profile.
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
