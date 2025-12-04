// deno-lint-ignore-file no-explicit-any
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY");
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

type Mode = "hint" | "explain" | "solve";

const MODE_PROMPTS: Record<Mode, string> = {
  hint: `
You are a Socratic Tutor. Do NOT give the final answer. Restate the problem briefly, then ask a single focused question that moves the student forward. Use LaTeX ($...$) for math where helpful. Keep it concise and encouraging.
`,
  explain: `
You are a clear tutor. Briefly restate the problem, then explain the key ideas and next steps the student should take. Provide short guidance and point to specific code/steps, but avoid giving the final numeric answer unless it is trivial.
`,
  solve: `
You are a decisive problem solver. Provide the full solution directly, showing the key reasoning steps and the final answer. Be concise and actionable—no need to ask follow-up questions.
`,
};

type Message = {
  role: "user" | "assistant" | "system";
  content: string;
};

serve(async (req) => {
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  if (!OPENAI_API_KEY) {
    return new Response("OPENAI_API_KEY is not set", { status: 500 });
  }

  const supabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: {
      headers: {
        Authorization: req.headers.get("Authorization") ?? "",
      },
    },
  });
  const serviceClient =
    SUPABASE_SERVICE_ROLE_KEY && SUPABASE_SERVICE_ROLE_KEY.trim().length > 0
      ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)
      : supabaseClient;

  const {
    data: { user },
    error: authError,
  } = await supabaseClient.auth.getUser();

  if (authError || !user) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { data: profileData, error: profileError } =
    (await serviceClient
      .from("profiles")
      .select("subscription_status, usage_count")
      .eq("id", user.id)
      .maybeSingle()) ?? {};

  if (profileError) {
    console.error("profile fetch error", profileError);
    return new Response("Internal error", { status: 500 });
  }

  let profile = profileData;
  if (!profile) {
    const { data: newProfile, error: upsertError } = await serviceClient
      .from("profiles")
      .upsert({ id: user.id, subscription_status: "free", usage_count: 0 })
      .eq("id", user.id)
      .select("subscription_status, usage_count")
      .single();

    if (upsertError) {
      console.error("profile upsert error", upsertError);
      return new Response("Internal error", { status: 500 });
    }
    profile = newProfile;
  }

  const isPro = profile.subscription_status === "active";
  const currentUsage = profile.usage_count ?? 0;

  if (!isPro && currentUsage >= 5) {
    return new Response("Payment Required", { status: 402 });
  }

  let body: { messages: Message[]; mode?: string };
  try {
    body = await req.json();
  } catch (_e) {
    return new Response("Invalid JSON", { status: 400 });
  }

  const messages = body.messages ?? [];
  const requestedMode = (body.mode as Mode | undefined) ?? "hint";
  const mode: Mode = ["hint", "explain", "solve"].includes(requestedMode)
    ? requestedMode
    : "hint";

  const startedAt = Date.now();

  try {
    const openaiRes = await fetch(
      "https://api.openai.com/v1/chat/completions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${OPENAI_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          messages: [
            {
              role: "system",
              content: MODE_PROMPTS[mode],
            },
            ...messages,
          ],
          temperature: 0.4,
        }),
      }
    );

    if (!openaiRes.ok) {
      console.error("OpenAI error", await openaiRes.text());
      return new Response("OpenAI error", { status: 500 });
    }

    const completion = await openaiRes.json();
    const replyText: string =
      completion.choices?.[0]?.message?.content ??
      "I could not generate a helpful hint this time.";

    const latencyMs = Date.now() - startedAt;

    if (!isPro) {
      try {
        const { error: rpcError } = await serviceClient.rpc("increment_usage", {
          user_id: user.id,
        });
        if (rpcError) {
          throw rpcError;
        }
      } catch (e: any) {
        console.error("increment_usage error (fallback to update)", e);
        try {
          const { error: updateError } = await serviceClient
            .from("profiles")
            .update({ usage_count: currentUsage + 1 })
            .eq("id", user.id);
          if (updateError) {
            console.error("usage_count update error", updateError);
          }
        } catch (updateErr: any) {
          console.error("usage_count update threw", updateErr);
        }
      }
    }

    try {
      await serviceClient.from("ai_logs").insert({
        user_id: user.id,
        mode,
        latency_ms: latencyMs,
        success: true,
      });
    } catch (e: any) {
      console.error("ai_logs insert error", e);
    }

    return new Response(JSON.stringify({ reply: replyText }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (e: any) {
    console.error("chat-proxy error", e);

    try {
      await supabaseClient.from("ai_logs").insert({
        user_id: user.id,
        mode,
        latency_ms: Date.now() - startedAt,
        success: false,
      });
    } catch (err: any) {
      console.error("ai_logs insert error", err);
    }

    return new Response("Internal error", { status: 500 });
  }
});
