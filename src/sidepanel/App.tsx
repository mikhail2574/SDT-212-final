import React from "react";
import { Send } from "lucide-react";
import { MessageBubble } from "./components/MessageBubble";
import { UpgradeModal } from "./components/UpgradeModal";
import { useChat } from "./hooks/useChat";

const App: React.FC = () => {
  const {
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
  } = useChat();

  const [input, setInput] = React.useState("");
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = React.useState(false);
  const [showStats, setShowStats] = React.useState(false);
  const planName = licenseInfo.plan ?? "Pro";
  const expiryLabel = React.useMemo(() => {
    if (!licenseInfo.expiresAt) return null;
    const parsed = new Date(licenseInfo.expiresAt);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toLocaleDateString();
  }, [licenseInfo.expiresAt]);
  const freeRequestsLeft =
    subscriptionStatus === "pro"
      ? Infinity
      : Math.max(5 - (usageCount ?? 0), 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isLoading || showPaywall) return;
    addMessage(input);
    setInput("");
  };

  const handleActivated = async (_expiresAt?: string | null) => {
    await refreshSubscriptionStatus();
    dismissPaywall();
    setIsUpgradeModalOpen(false);
  };

  return (
    <div className="h-screen flex flex-col bg-white text-gray-900">
      <header className="p-4 border-b border-gray-200 flex items-center justify-between bg-white shadow-sm">
        <div className="flex items-center gap-3 flex-wrap">
          <div>
            <h1 className="font-bold text-lg text-gray-800">Socratic Coach 🦉</h1>
            <p className="text-xs text-gray-500">
              Highlight a problem → right-click → “Solve with Socratic Coach”
            </p>
          </div>
          <span
            className={`text-[11px] px-3 py-1 rounded-full border shadow-sm ${
              subscriptionStatus === "pro"
                ? "bg-gradient-to-r from-green-50 to-emerald-50 text-green-700 border-green-200"
                : "bg-gray-100 text-gray-600 border-gray-200"
            }`}
          >
            {subscriptionStatus === "pro"
              ? expiryLabel
                ? `Pro • access until ${expiryLabel}`
                : "Pro • lifetime access"
              : subscriptionStatus === "unknown"
                ? "Checking plan…"
                : "Free plan"}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-full bg-gray-100 text-xs overflow-hidden">
            {(["hint", "explain", "solve"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`px-2 py-1 capitalize ${
                  mode === m ? "bg-blue-600 text-white" : "text-gray-600"
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={clearMessages}
            className="text-xs bg-gray-100 hover:bg-gray-200 px-2 py-1 rounded"
          >
            Clear
          </button>
        </div>
      </header>

      {subscriptionStatus !== "unknown" && subscriptionStatus !== "pro" && (
        <div className="px-4 py-2 text-[11px] text-gray-600 bg-gray-50 border-b border-gray-200 flex items-center justify-between">
          <span>
            {`Free requests left: ${freeRequestsLeft}/5`}
          </span>
          <button
            type="button"
            onClick={() => setIsUpgradeModalOpen(true)}
            className="text-blue-600 hover:underline"
          >
            Upgrade
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.length === 0 && !isLoading && (
          <div className="text-center text-gray-400 mt-10 text-sm">
            <p>Start by selecting a problem on any page,</p>
            <p>or type your question below.</p>
          </div>
        )}

        {messages.map((msg, i) => (
          <MessageBubble key={i} role={msg.role} content={msg.content} />
        ))}

        {isLoading && (
          <div className="text-gray-400 text-xs animate-pulse mt-2">Thinking…</div>
        )}

        {showPaywall && (
          <div className="mt-3 p-4 border border-yellow-300 bg-yellow-50 rounded text-center">
            <p className="font-bold text-yellow-800 mb-1">Free limit reached</p>
            <p className="text-xs text-yellow-700 mb-3">
              You have used all free questions for today. Activate Pro to continue.
            </p>
            <button
              onClick={() => setIsUpgradeModalOpen(true)}
              className="bg-black text-white px-4 py-2 text-xs rounded w-full hover:bg-gray-900"
            >
              Upgrade to Pro
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => setShowStats((v) => !v)}
          className="mt-4 text-[11px] text-gray-400 hover:text-gray-600"
        >
          {showStats ? "Hide" : "Show"} session stats
        </button>

        {showStats && (
          <div className="mt-1 text-[11px] text-gray-500 border border-gray-100 rounded p-2 bg-gray-50">
            <div>Total requests this session: {stats.totalRequests}</div>
            <div>
              Last latency:{" "}
              {stats.lastLatencyMs != null ? `${stats.lastLatencyMs} ms` : "—"}
            </div>
          </div>
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="p-3 border-t border-gray-200 bg-gray-50 flex-shrink-0"
      >
        <div className="relative">
          <input
            type="text"
            value={input}
            disabled={isLoading || showPaywall}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              showPaywall
                ? "Activate Pro to keep asking questions…"
                : "Ask for a hint…"
            }
            className="w-full pl-4 pr-10 py-3 rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-sm text-sm disabled:bg-gray-100"
          />
          <button
            type="submit"
            disabled={isLoading || showPaywall}
            className="absolute right-2 top-2 p-1.5 text-gray-400 hover:text-blue-600 disabled:opacity-40"
          >
            <Send size={18} />
          </button>
        </div>
        {subscriptionStatus !== "pro" && (
          <div className="mt-1 flex justify-end">
            <button
              type="button"
              onClick={() => setIsUpgradeModalOpen(true)}
              className="text-[11px] text-gray-400 hover:text-gray-600"
            >
              Have a Pro license?
            </button>
          </div>
        )}
      </form>

      <UpgradeModal
        isOpen={isUpgradeModalOpen}
        onClose={() => setIsUpgradeModalOpen(false)}
        onActivated={handleActivated}
      />
    </div>
  );
};

export default App;
