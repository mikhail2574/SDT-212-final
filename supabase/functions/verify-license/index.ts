// deno-lint-ignore-file no-explicit-any
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL =
  Deno.env.get("SUPABASE_URL") ?? Deno.env.get("LOCAL_SUPABASE_URL") ?? "";
const SUPABASE_ANON_KEY =
  Deno.env.get("SUPABASE_ANON_KEY") ??
  Deno.env.get("LOCAL_SUPABASE_ANON_KEY") ??
  "";
// Default to the known Gumroad product permalink if env is missing to avoid 500s.
const GUMROAD_PRODUCT_ID = Deno.env.get("GUMROAD_PRODUCT_ID") ?? "czfeom";

serve(async (req) => {
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  const supabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: {
      headers: {
        Authorization: req.headers.get("Authorization") ?? "",
      },
    },
  });

  const {
    data: { user },
    error: authError,
  } = await supabaseClient.auth.getUser();

  if (authError || !user) {
    return new Response("Unauthorized", { status: 401 });
  }

  let payload: any;
  try {
    payload = await req.json();
  } catch (_e) {
    return new Response("Invalid JSON", { status: 400 });
  }

  const licenseKey = String(payload.licenseKey ?? "").trim();
  if (!licenseKey) {
    return new Response("Missing licenseKey", { status: 400 });
  }

  // Ensure profile exists
  try {
    const { data: existingProfile } = await supabaseClient
      .from("profiles")
      .select("id")
      .eq("id", user.id)
      .maybeSingle();

    if (!existingProfile) {
      await supabaseClient
        .from("profiles")
        .upsert({ id: user.id, subscription_status: "free", usage_count: 0 })
        .eq("id", user.id);
    }
  } catch (e: any) {
    console.error("profiles upsert error", e);
  }

  const body = new URLSearchParams();
  body.append("product_id", GUMROAD_PRODUCT_ID);
  body.append("license_key", licenseKey);
  body.append("increment_uses_count", "true");

  try {
    const gumRes = await fetch("https://api.gumroad.com/v2/licenses/verify", {
      method: "POST",
      body,
    });

    const data = await gumRes.json();

    if (!gumRes.ok || !data.success) {
      const msg = data?.message ?? "License verification failed";
      return new Response(JSON.stringify({ ok: false, message: msg }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    try {
      await supabaseClient
        .from("profiles")
        .update({
          subscription_status: "active",
          gumroad_license_key: licenseKey,
        })
        .eq("id", user.id);
    } catch (e: any) {
      console.error("profiles update error", e);
    }

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (e: any) {
    console.error("verify-license error", e);
    return new Response("Verification error", { status: 500 });
  }
});
