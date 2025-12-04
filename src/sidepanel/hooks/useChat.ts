import { useEffect, useState } from "react";
import { ensureAuthSession, supabase } from "../../utils/supabase";
import { trackEvent } from "../../utils/analytics";

export type MessageRole = "user" | "assistant" | "system";

export type Message = {
  role: MessageRole;
  content: string;
};

type Mode = "hint" | "explain" | "solve";
type SubscriptionStatus = "unknown" | "free" | "pro";
type LicenseInfo = {
  expiresAt: string | null;
  plan: string | null;
};

type ChatStats = {
  totalRequests: number;
  lastLatencyMs?: number;
};

const CHAT_STORAGE_KEY = "chat_history";

export const useChat = (initialMode: Mode = "hint") => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [showPaywall, setShowPaywall] = useState(false);
  const [mode, setMode] = useState<Mode>(initialMode);
  const [stats, setStats] = useState<ChatStats>({ totalRequests: 0 });
  const [hasInitialized, setHasInitialized] = useState(false);
  const [subscriptionStatus, setSubscriptionStatus] =
    useState<SubscriptionStatus>("unknown");
  const [licenseInfo, setLicenseInfo] = useState<LicenseInfo>({
    expiresAt: null,
    plan: null
  });
  const [usageCount, setUsageCount] = useState<number | null>(null);

  const refreshSubscriptionStatus = async (existingSession?: {
    access_token: string;
    user: { id: string };
  } | null) => {
    try {
      const session = existingSession ?? (await ensureAuthSession());
      if (!session) {
        setSubscriptionStatus("free");
        setLicenseInfo({ expiresAt: null, plan: null });
        setUsageCount(0);
        return;
      }

      const { data, error } = await supabase
        .from("profiles")
        .select(
          "subscription_status, gumroad_license_expires_at, gumroad_license_plan, usage_count"
        )
        .eq("id", session.user.id)
        .maybeSingle();

      if (error) {
        throw error;
      }

      setSubscriptionStatus(
        data?.subscription_status === "active" ? "pro" : "free"
      );
      setLicenseInfo({
        expiresAt: data?.gumroad_license_expires_at ?? null,
        plan: data?.gumroad_license_plan ?? null
      });
      setUsageCount(typeof data?.usage_count === "number" ? data.usage_count : 0);
    } catch (err) {
      console.warn("[SocraticCoach] Failed to refresh subscription", err);
      setSubscriptionStatus((prev) => (prev === "pro" ? prev : "free"));
      setLicenseInfo((prev) => prev);
      setUsageCount((prev) => prev);
    }
  };

  // 1) Initial load: restore chat history + consume pending_problem
  useEffect(() => {
    const init = async () => {
      try {
        const session = await ensureAuthSession();

        if (session) {
          await refreshSubscriptionStatus(session);
        }

        const storage = await chrome.storage.local.get([
          CHAT_STORAGE_KEY,
          "pending_problem"
        ]);

        const storedMessages = storage[CHAT_STORAGE_KEY] as Message[] | undefined;
        const pending = storage["pending_problem"] as string | undefined;

        let nextMessages: Message[] = Array.isArray(storedMessages)
          ? storedMessages
          : [];

        if (pending && pending.trim().length > 0) {
          const problemText = pending.trim();
          nextMessages = [...nextMessages, { role: "user", content: problemText }];
          await chrome.storage.local.remove("pending_problem");
          trackEvent("pending_problem_consumed");

          // Immediately send the pending problem to the backend
          void callBackend(nextMessages);
        }

        if (nextMessages.length > 0) {
          setMessages(nextMessages);
        }
      } catch (err) {
        console.error("[SocraticCoach] Failed to restore history/pending problem", err);
      } finally {
        setHasInitialized(true);
      }
    };

    void init();
  }, []);

  // 2) Persist history on changes
  useEffect(() => {
    if (!hasInitialized) return;
    (async () => {
      try {
        await chrome.storage.local.set({ [CHAT_STORAGE_KEY]: messages });
      } catch (err) {
        console.warn("[SocraticCoach] Failed to persist chat history", err);
      }
    })();
  }, [messages, hasInitialized]);

  const callBackend = async (history: Message[]) => {
    setIsLoading(true);
    setShowPaywall(false);

    const startedAt = performance.now();
    trackEvent("chat_request_started", {
      mode,
      history_length: history.length
    });

    try {
      const session = await ensureAuthSession();
      if (!session) {
        throw new Error(
          "Authentication failed (no Supabase session). Reload the extension and confirm service email/password and anon key are correct."
        );
      }

      const { data, error } = await supabase.functions.invoke("chat-proxy", {
        body: { messages: history, mode },
        headers: {
          Authorization: `Bearer ${session.access_token}`
        }
      });

      const latencyMs = Math.round(performance.now() - startedAt);

      setStats((prev) => ({
        totalRequests: prev.totalRequests + 1,
        lastLatencyMs: latencyMs
      }));

      trackEvent("chat_request_finished", {
        mode,
        latency_ms: latencyMs,
        ok: !error
      });

      if (error) {
        const status =
          (error as { status?: number; context?: { status?: number } }).status ??
          (error as { status?: number; context?: { status?: number } })?.context
            ?.status ??
          500;
        const detail =
          (error as { message?: string }).message ??
          (error as { name?: string }).name ??
          "Unknown error";

        if (status === 402) {
          setShowPaywall(true);
          setSubscriptionStatus("free");
          setLicenseInfo({ expiresAt: null, plan: null });
          setUsageCount(5);
          trackEvent("paywall_shown", { mode });
        }
        throw new Error(`chat-proxy failed (${status}): ${detail}`);
      }

      if (!data || typeof data.reply !== "string") {
        throw new Error("Invalid reply from chat-proxy");
      }

      setMessages((prev) => [...prev, { role: "assistant", content: data.reply }]);

      if (subscriptionStatus !== "pro") {
        setUsageCount((prev) => (prev ?? 0) + 1);
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : typeof err === "object" && err !== null
            ? JSON.stringify(err)
            : String(err);
      console.error("[SocraticCoach] chat error", err);
      const friendly =
        message.includes("chat-proxy failed") ||
        message.includes("Authentication failed") ||
        message.includes("Supabase")
          ? message
          : `Something went wrong while talking to your Coach. ${message}`;

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: friendly
        }
      ]);
      trackEvent("chat_request_error", {
        mode,
        message
      });
    } finally {
      setIsLoading(false);
    }
  };

  const addMessage = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;

    setMessages((prev) => {
      const nextHistory: Message[] = [...prev, { role: "user", content: trimmed }];

      trackEvent("chat_message_sent", {
        mode,
        length: trimmed.length
      });

      void callBackend(nextHistory);

      return nextHistory;
    });
  };

  const clearMessages = () => {
    setMessages([]);
    setShowPaywall(false);
    trackEvent("chat_cleared");
    (async () => {
      try {
        await chrome.storage.local.remove(CHAT_STORAGE_KEY);
      } catch (err) {
        console.warn("[SocraticCoach] Failed to clear chat history from storage", err);
      }
    })();
  };

  const dismissPaywall = () => {
    setShowPaywall(false);
  };

  return {
    messages,
    isLoading,
    addMessage,
    clearMessages,
    showPaywall,
    mode,
    setMode,
    stats,
    dismissPaywall,
    subscriptionStatus,
    refreshSubscriptionStatus,
    licenseInfo,
    usageCount
  };
};
