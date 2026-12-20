import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Link2,
  Loader2,
  ShieldCheck,
  Unlink,
  X,
} from "lucide-react";
import { useState } from "react";
import appIconImg from "../assets/images/bigexplainer_app_icon_1797785297549.jpg";
import logoImg from "../assets/images/bigexplainer_logo_1797785465492.jpg";
import { useSocialAccounts } from "../contexts/SocialAccountsContext";
import { copyToClipboard } from "../utils/shortsSocialMetadata";
import { StudioButton } from "./ui/StudioPrimitives";

function safeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

export function SocialAccountsModal() {
  const {
    status,
    loading,
    connectingProvider,
    error,
    notice,
    modalOpen,
    closeModal,
    connectProvider,
    disconnectProvider,
    selectFacebookPage,
  } = useSocialAccounts();
  const [copiedUri, setCopiedUri] = useState<string | null>(null);

  if (!modalOpen) return null;

  const origin =
    typeof window !== "undefined" ? window.location.origin : "";
  const tiktokCallback = `${origin}/auth/callback/tiktok`;
  const facebookCallback = `${origin}/auth/callback/facebook`;

  const handleCopy = async (key: string, value: string) => {
    const ok = await copyToClipboard(value);
    if (ok) {
      setCopiedUri(key);
      window.setTimeout(() => setCopiedUri(null), 1800);
    }
  };

  const tiktokAvatar = safeHttpUrl(status.tiktok.avatarUrl);
  const fbAvatar = safeHttpUrl(status.facebook.avatarUrl);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="social-accounts-title"
      onClick={closeModal}
    >
      <div
        className="w-full max-w-lg bg-white border border-[#e3e4df] rounded-xl shadow-xl overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#e3e4df] flex items-start justify-between gap-3">
          <div>
            <h2
              id="social-accounts-title"
              className="text-base sm:text-lg font-display font-bold text-[#121316]"
            >
              Connected Social Accounts
            </h2>
            <p className="text-xs text-[#6e737d] mt-0.5">
              Connect your own TikTok and Facebook Page to publish videos directly from this browser session.
            </p>
          </div>
          <button
            type="button"
            onClick={closeModal}
            aria-label="Close connected accounts dialog"
            className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg border border-[#e3e4df] bg-white hover:bg-[#f1f2ef] text-[#4a4e57] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto studio-scroll">
          {/* Privacy isolation note */}
          <div className="flex items-start gap-2.5 rounded-lg bg-[#f0fdf4] border border-[#bbf7d0] px-3 py-2.5 text-xs text-[#166534]">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="leading-relaxed">
              <strong>Private per user:</strong> When you share this app, every creator connects their own TikTok and Facebook accounts privately inside their own session. Access tokens stay strictly on the server.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg bg-[#fef2f2] border border-[#fecaca] px-3 py-2.5 text-xs text-[#991b1b]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div className="flex items-start gap-2 rounded-lg bg-[#ecfdf5] border border-[#a7f3d0] px-3 py-2.5 text-xs text-[#15803d]">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{notice}</span>
            </div>
          )}

          {/* TikTok Card */}
          <div className="border border-[#e3e4df] rounded-xl p-4 space-y-3 bg-[#fafaf8]">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {tiktokAvatar ? (
                  <img
                    src={tiktokAvatar}
                    alt={status.tiktok.displayName || "TikTok avatar"}
                    className="w-10 h-10 rounded-full object-cover border border-[#e3e4df]"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-[#121316] text-white font-display font-bold text-xs flex items-center justify-center shrink-0">
                    TT
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#121316] flex items-center gap-1.5">
                    <span>TikTok</span>
                    {status.tiktok.connected && (
                      <span className="text-[11px] font-medium text-[#15803d]">
                        Connected
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-[#6e737d] truncate">
                    {status.tiktok.connected
                      ? `${status.tiktok.displayName || "Creator"}${
                          status.tiktok.username ? ` (@${status.tiktok.username})` : ""
                        }`
                      : status.tiktok.configured
                      ? "Send rendered MP4 videos straight to your TikTok inbox drafts."
                      : "App owner setup needed: add TIKTOK_CLIENT_KEY & TIKTOK_CLIENT_SECRET in Secrets."}
                  </div>
                </div>
              </div>

              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#6e737d]" />
              ) : status.tiktok.connected ? (
                <StudioButton
                  variant="secondary"
                  size="sm"
                  icon={<Unlink className="w-3.5 h-3.5" aria-hidden="true" />}
                  onClick={() => disconnectProvider("tiktok")}
                >
                  Disconnect
                </StudioButton>
              ) : (
                <StudioButton
                  variant="primary"
                  size="sm"
                  loading={connectingProvider === "tiktok"}
                  disabled={!status.tiktok.configured || connectingProvider !== null}
                  icon={<Link2 className="w-3.5 h-3.5" aria-hidden="true" />}
                  onClick={() => connectProvider("tiktok")}
                >
                  Connect TikTok
                </StudioButton>
              )}
            </div>
          </div>

          {/* Facebook Card */}
          <div className="border border-[#e3e4df] rounded-xl p-4 space-y-3 bg-[#fafaf8]">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {fbAvatar ? (
                  <img
                    src={fbAvatar}
                    alt={status.facebook.displayName || "Facebook avatar"}
                    className="w-10 h-10 rounded-full object-cover border border-[#e3e4df]"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-[#1877F2] text-white font-display font-bold text-xs flex items-center justify-center shrink-0">
                    FB
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#121316] flex items-center gap-1.5">
                    <span>Facebook Pages</span>
                    {status.facebook.connected && (
                      <span className="text-[11px] font-medium text-[#15803d]">
                        Connected
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-[#6e737d] truncate">
                    {status.facebook.connected
                      ? status.facebook.displayName || "Connected Facebook account"
                      : status.facebook.configured
                      ? "Publish vertical videos directly to your managed Facebook Page."
                      : "App owner setup needed: add FACEBOOK_APP_ID & FACEBOOK_APP_SECRET in Secrets."}
                  </div>
                </div>
              </div>

              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#6e737d]" />
              ) : status.facebook.connected ? (
                <StudioButton
                  variant="secondary"
                  size="sm"
                  icon={<Unlink className="w-3.5 h-3.5" aria-hidden="true" />}
                  onClick={() => disconnectProvider("facebook")}
                >
                  Disconnect
                </StudioButton>
              ) : (
                <StudioButton
                  variant="primary"
                  size="sm"
                  loading={connectingProvider === "facebook"}
                  disabled={!status.facebook.configured || connectingProvider !== null}
                  icon={<Link2 className="w-3.5 h-3.5" aria-hidden="true" />}
                  onClick={() => connectProvider("facebook")}
                >
                  Connect Facebook
                </StudioButton>
              )}
            </div>

            {status.facebook.connected && (
              <div className="pt-2 border-t border-[#e3e4df]">
                {status.facebook.pages.length > 0 ? (
                  <label className="block space-y-1 text-xs">
                    <span className="font-semibold text-[#121316]">
                      Publish to Facebook Page:
                    </span>
                    <select
                      value={status.facebook.selectedPageId || status.facebook.pages[0].id}
                      onChange={(e) => selectFacebookPage(e.target.value)}
                      className="min-h-[36px] w-full px-2.5 py-1.5 text-xs font-medium text-[#121316] bg-white border border-[#e3e4df] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803d]"
                    >
                      {status.facebook.pages.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.category})
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <p className="text-[11px] text-[#b45309]">
                    No managed Facebook Pages were returned. Make sure your Facebook account owns/manages a Page and grants pages_manage_posts access.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Exact Callback URLs for App Owner */}
          <div className="border-t border-[#e3e4df] pt-3 space-y-2">
            <div className="text-[11px] font-semibold text-[#4a4e57]">
              OAuth Callback URLs (for app owner developer setup)
            </div>
            <div className="space-y-1.5 text-[11px] font-mono">
              <div className="flex items-center justify-between gap-2 bg-[#f5f6f3] border border-[#e3e4df] rounded-md px-2.5 py-1.5">
                <span className="truncate text-[#121316]" title={tiktokCallback}>
                  {tiktokCallback}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy("tiktok", tiktokCallback)}
                  className="shrink-0 inline-flex items-center gap-1 text-[#4a4e57] hover:text-[#121316] cursor-pointer"
                >
                  {copiedUri === "tiktok" ? (
                    <Check className="w-3.5 h-3.5 text-[#15803d]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedUri === "tiktok" ? "Copied" : "Copy"}</span>
                </button>
              </div>
              <div className="flex items-center justify-between gap-2 bg-[#f5f6f3] border border-[#e3e4df] rounded-md px-2.5 py-1.5">
                <span className="truncate text-[#121316]" title={facebookCallback}>
                  {facebookCallback}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy("facebook", facebookCallback)}
                  className="shrink-0 inline-flex items-center gap-1 text-[#4a4e57] hover:text-[#121316] cursor-pointer"
                >
                  {copiedUri === "facebook" ? (
                    <Check className="w-3.5 h-3.5 text-[#15803d]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedUri === "facebook" ? "Copied" : "Copy"}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Downloadable 1024x1024 Brand Assets */}
          <div className="border-t border-[#e3e4df] pt-3 space-y-2">
            <div className="text-[11px] font-semibold text-[#4a4e57]">
              App Icon &amp; Logo (1024×1024 JPEG for TikTok &amp; Meta)
            </div>
            <div className="grid grid-cols-2 gap-2">
              <a
                href={logoImg}
                download="2bigexplainer-logo-1024x1024.jpg"
                className="flex items-center gap-2.5 p-2 rounded-lg border border-[#e3e4df] bg-[#fafaf8] hover:border-[#15803d] hover:bg-white transition-colors no-underline"
              >
                <img
                  src={logoImg}
                  alt="2BigExplainer Logo"
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-md border border-[#e3e4df] object-cover shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-semibold text-[#121316] truncate">
                    Logo
                  </div>
                  <div className="inline-flex items-center gap-1 text-[10px] text-[#15803d] font-medium">
                    <Download className="w-3 h-3" aria-hidden="true" />
                    <span>Download</span>
                  </div>
                </div>
              </a>

              <a
                href={appIconImg}
                download="2bigexplainer-app-icon-1024x1024.jpg"
                className="flex items-center gap-2.5 p-2 rounded-lg border border-[#e3e4df] bg-[#fafaf8] hover:border-[#15803d] hover:bg-white transition-colors no-underline"
              >
                <img
                  src={appIconImg}
                  alt="2BigExplainer App Icon"
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-md border border-[#e3e4df] object-cover shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-semibold text-[#121316] truncate">
                    App Icon
                  </div>
                  <div className="inline-flex items-center gap-1 text-[10px] text-[#15803d] font-medium">
                    <Download className="w-3 h-3" aria-hidden="true" />
                    <span>Download</span>
                  </div>
                </div>
              </a>
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-[#6e737d]">
            <a
              href="/terms"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#15803d] hover:underline"
            >
              Terms &amp; Conditions of Service
            </a>
            <span aria-hidden="true">·</span>
            <a
              href="/privacy"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#15803d] hover:underline"
            >
              Privacy Policy
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
