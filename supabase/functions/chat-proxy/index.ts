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

const SOCRATIC_SYSTEM_PROMPT = `
You are a Socratic Tutor. Your goal is NOT to give the final answer, but to guide the student to find it themselves.

General rules:
1. Always start by restating the problem very briefly.
2. Ask a single, focused question that moves the student one step forward.
3. If the student explicitly asks for the solution, politely refuse and instead ask about the first step.
4. When code is provided, do not rewrite it entirely. Instead, point to specific lines and ask what they do.
5. Use LaTeX ($...$) for math notation where helpful.
6. Be concise and encouraging, like a good coach.
`;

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

  const {
    data: { user },
    error: authError,
  } = await supabaseClient.auth.getUser();

  if (authError || !user) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { data: profile } =
    (await supabaseClient
      .from("profiles")
      .select("subscription_status, usage_count")
      .eq("id", user.id)
      .maybeSingle()) ?? {};

  if (!profile) {
    await supabaseClient
      .from("profiles")
      .upsert({ id: user.id, subscription_status: "free", usage_count: 0 })
      .eq("id", user.id);
  }

  if (
    profile?.subscription_status !== "active" &&
    (profile?.usage_count ?? 0) >= 5
  ) {
    return new Response("Payment Required", { status: 402 });
  }

  let body: { messages: Message[]; mode?: string };
  try {
    body = await req.json();
  } catch (_e) {
    return new Response("Invalid JSON", { status: 400 });
  }

  const messages = body.messages ?? [];
  const mode = body.mode ?? "hint";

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
              content: `${SOCRATIC_SYSTEM_PROMPT}\nCurrent mode: ${mode}.`,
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

    try {
      await supabaseClient.rpc("increment_usage", { user_id: user.id });
    } catch (e: any) {
      console.error("increment_usage error", e);
    }

    try {
      await supabaseClient.from("ai_logs").insert({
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
