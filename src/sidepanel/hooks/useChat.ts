import { useEffect, useState } from "react";
import { ensureAuthSession, supabase } from "../../utils/supabase";
import { trackEvent } from "../../utils/analytics";

export type MessageRole = "user" | "assistant" | "system";

export type Message = {
  role: MessageRole;
  content: string;
};

type Mode = "hint" | "explain" | "solve";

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

  // 1) Initial load: restore chat history + consume pending_problem
  useEffect(() => {
    const init = async () => {
      try {
        await ensureAuthSession();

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
          trackEvent("paywall_shown", { mode });
        }
        throw new Error(`chat-proxy failed (${status}): ${detail}`);
      }

      if (!data || typeof data.reply !== "string") {
        throw new Error("Invalid reply from chat-proxy");
      }

      setMessages((prev) => [...prev, { role: "assistant", content: data.reply }]);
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
    dismissPaywall
  };
};
