import React, { useState } from "react";
import { ensureAuthSession, supabase } from "../../utils/supabase";
import { trackEvent } from "../../utils/analytics";

type UpgradeModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onActivated: (expiresAt?: string | null) => void | Promise<void>;
};

export const UpgradeModal: React.FC<UpgradeModalProps> = ({
  isOpen,
  onClose,
  onActivated
}) => {
  const [licenseKey, setLicenseKey] = useState("");
  const [isVerifying, setIsVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  if (!isOpen) return null;

  const handleOpenGumroad = () => {
    trackEvent("upgrade_open_gumroad");
    window.open(
      "https://mikhailstorm5.gumroad.com/l/czfeom",
      "_blank",
      "noopener,noreferrer"
    );
  };

  const handleActivate = async () => {
    const trimmed = licenseKey.trim();
    if (!trimmed) {
      setError("Please paste your license key.");
      return;
    }

    setIsVerifying(true);
    setError(null);
    setSuccess(false);

    try {
      const session = await ensureAuthSession();
      if (!session) {
        throw new Error("Could not authenticate. Please reload the extension.");
      }

      const { data, error } = await supabase.functions.invoke("verify-license", {
        body: { licenseKey: trimmed },
        headers: {
          Authorization: `Bearer ${session.access_token}`
        }
      });

      if (error) {
        const status =
          (error as { status?: number })?.status ??
          (error as { context?: { status?: number } })?.context?.status;
        const msg =
          (error as { message?: string })?.message ??
          (error as { name?: string })?.name ??
          "Activation failed";
        throw new Error(status ? `${msg} (status ${status})` : msg);
      }

      if (!data || !data.ok) {
        const serverMsg =
          (data as { error?: string; message?: string })?.error ??
          (data as { message?: string })?.message;
        throw new Error(serverMsg ?? "Activation failed");
      }

      setSuccess(true);
      trackEvent("license_activated");
      await onActivated((data as { expiresAt?: string | null })?.expiresAt);
    } catch (e: any) {
      console.error("Activation error", e);
      setError(e?.message ?? "Activation failed");
      trackEvent("license_activation_error", { message: e?.message });
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30">
      <div className="bg-white rounded-2xl shadow-xl p-6 w-full max-w-md text-sm">
        <h2 className="text-lg font-semibold mb-2">Upgrade to Socratic Coach Pro</h2>

        <ol className="list-decimal list-inside text-gray-700 mb-4 space-y-1">
          <li>Click “Buy Pro on Gumroad” to purchase the Pro plan.</li>
          <li>Copy the license key from your Gumroad receipt.</li>
          <li>Paste the license key below and activate.</li>
        </ol>

        <button
          type="button"
          onClick={handleOpenGumroad}
          className="w-full mb-4 px-4 py-2 rounded-lg bg-black text-white hover:bg-gray-900 text-sm"
        >
          Buy Pro on Gumroad
        </button>

        <label className="block text-xs font-medium text-gray-600 mb-1">
          License key
        </label>
        <input
          type="text"
          value={licenseKey}
          onChange={(e) => setLicenseKey(e.target.value)}
          placeholder="XXXX-XXXX-XXXX-XXXX"
          className="w-full mb-2 px-3 py-2 border border-gray-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        {error && <p className="text-xs text-red-600 mb-1">{error}</p>}
        {success && <p className="text-xs text-green-600 mb-1">Pro activated!</p>}

        <div className="flex justify-end gap-2 mt-3 text-xs">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-2 rounded-lg border border-gray-300 hover:bg-gray-50"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleActivate}
            disabled={isVerifying}
            className="px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {isVerifying ? "Activating…" : "Activate license"}
          </button>
        </div>
      </div>
    </div>
  );
};
