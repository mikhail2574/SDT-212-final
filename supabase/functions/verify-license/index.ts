// supabase/functions/verify-license/index.ts
// deno-lint-ignore-file no-explicit-any
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL =
  Deno.env.get("SUPABASE_URL") ?? Deno.env.get("LOCAL_SUPABASE_URL") ?? "";
const SUPABASE_ANON_KEY =
  Deno.env.get("SUPABASE_ANON_KEY") ??
  Deno.env.get("LOCAL_SUPABASE_ANON_KEY") ??
  "";
const SUPABASE_SERVICE_ROLE_KEY =
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ??
  Deno.env.get("LOCAL_SUPABASE_SERVICE_ROLE_KEY") ??
  "";
const GUMROAD_PRODUCT_ID = Deno.env.get("GUMROAD_PRODUCT_ID") ?? "";

serve(async (req) => {
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  const fail = (status: number, error: string, extra?: Record<string, unknown>) =>
    new Response(JSON.stringify({ ok: false, error, ...extra }), {
      status,
      headers: { "Content-Type": "application/json" },
    });

  if (!GUMROAD_PRODUCT_ID) {
    console.error("[verify-license] GUMROAD_PRODUCT_ID is missing");
    return fail(500, "Server misconfigured");
  }

  // ---- parse body ----
  let body: any;
  try {
    body = await req.json();
  } catch {
    return fail(400, "Invalid JSON body");
  }

  const licenseKey = (body?.licenseKey ?? "").trim();
  if (!licenseKey) {
    return fail(400, "Missing licenseKey");
  }

  // ---- supabase client with auth from caller ----
  const supabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: {
      headers: {
        Authorization: req.headers.get("Authorization") ?? "",
      },
    },
  });

  if (!SUPABASE_SERVICE_ROLE_KEY) {
    console.error("[verify-license] SUPABASE_SERVICE_ROLE_KEY is missing");
    return fail(500, "Server misconfigured (no service key)");
  }

  // Service client for writes (bypass RLS)
  const serviceClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  const {
    data: { user },
    error: authError,
  } = await supabaseClient.auth.getUser();

  if (authError || !user) {
    console.error("[verify-license] unauthorized", authError);
    return fail(401, "Unauthorized");
  }

  // ---- call Gumroad /licenses/verify ----
  const params = new URLSearchParams();
  params.set("product_id", GUMROAD_PRODUCT_ID);
  params.set("license_key", licenseKey);

  const gumroadRes = await fetch("https://api.gumroad.com/v2/licenses/verify", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: params.toString(),
  });

  let gumroadData: any;
  try {
    gumroadData = await gumroadRes.json();
  } catch (e) {
    console.error("[verify-license] failed to parse Gumroad response", e);
    return fail(502, "Invalid Gumroad response");
  }

  if (!gumroadData?.success) {
    console.warn("[verify-license] invalid license", gumroadData);
    return fail(400, "Invalid or inactive license", {
      gumroad: gumroadData,
    });
  }

  // safety check: license действительно от нашего продукта
  const purchaseProductId = gumroadData.purchase?.product_id;
  if (purchaseProductId && purchaseProductId !== GUMROAD_PRODUCT_ID) {
    console.warn("[verify-license] product_id mismatch", {
      purchaseProductId,
      expected: GUMROAD_PRODUCT_ID,
    });
    return fail(400, "License belongs to a different product");
  }

  // ---- mark user as Pro in profiles (service role to bypass RLS) ----
  let expiresAtIso: string | null = null;
  let planName: string | null = null;
  try {
    const purchase = gumroadData.purchase ?? {};
    const expiresRaw =
      purchase.subscription_ended_at ??
      purchase.subscription_cancelled_at ??
      purchase.subscription_ends_at ??
      null;
    if (typeof expiresRaw === "string") {
      const parsed = new Date(expiresRaw);
      if (!Number.isNaN(parsed.getTime())) {
        expiresAtIso = parsed.toISOString();
      }
    }

    planName =
      typeof purchase.product_name === "string" && purchase.product_name.trim()
        ? purchase.product_name.trim()
        : null;

    const profilePayload = {
      id: user.id,
      subscription_status: "active",
      usage_count: 0,
      gumroad_license_key: licenseKey,
      gumroad_license_expires_at: expiresAtIso,
      gumroad_license_plan: planName,
    };

    const { error: profileError } = await serviceClient
      .from("profiles")
      .upsert(profilePayload, { onConflict: "id" });

    if (profileError) {
      console.error("[verify-license] failed to update profile", profileError);
      return fail(500, "Profile update failed", {
        code: profileError.code,
        message: profileError.message,
        details: profileError.details,
      });
    }
  } catch (e) {
    console.error("[verify-license] profile upsert threw", e);
    return fail(500, "Profile update error", {
      message: e instanceof Error ? e.message : String(e),
    });
  }

  return new Response(
    JSON.stringify({
      ok: true,
      status: "active",
      expiresAt: expiresAtIso,
      plan: planName,
    }),
    {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }
  );
});
