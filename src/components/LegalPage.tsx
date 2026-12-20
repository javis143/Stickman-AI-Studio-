import { ArrowLeft, Check, Copy, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { copyToClipboard } from "../utils/shortsSocialMetadata";

interface LegalPageProps {
  page: "terms" | "privacy";
  onBack: () => void;
  onSwitchPage: (page: "terms" | "privacy") => void;
}

export function LegalPage({ page, onBack, onSwitchPage }: LegalPageProps) {
  const [copiedUrl, setCopiedUrl] = useState(false);

  const origin =
    typeof window !== "undefined" ? window.location.origin : "";
  const pageUrl = `${origin}/${page === "terms" ? "terms" : "privacy"}`;

  const handleCopyUrl = async () => {
    const ok = await copyToClipboard(pageUrl);
    if (ok) {
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    }
  };

  return (
    <div className="max-w-3xl mx-auto py-4 sm:py-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4a4e57] hover:text-[#121316] bg-white border border-[#e3e4df] hover:bg-[#f1f2ef] px-3 py-1.5 rounded-lg cursor-pointer transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Back to Studio</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopyUrl}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803d] bg-[#f4fbf6] border border-[#bbf7d0] hover:bg-[#ecfdf5] px-3 py-1.5 rounded-lg cursor-pointer transition-colors"
          >
            {copiedUrl ? (
              <>
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Link Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Copy Page URL</span>
              </>
            )}
          </button>
        </div>
      </div>

      <article className="bg-white border border-[#e3e4df] rounded-2xl p-6 sm:p-9 space-y-6 shadow-xs">
        <header className="space-y-2 border-b border-[#f1f2ef] pb-5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#15803d]">
            Legal Agreement
          </p>
          <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-[#121316]">
            {page === "terms"
              ? "Terms and Conditions of Service"
              : "Privacy Policy"}
          </h1>
          <p className="text-xs sm:text-sm text-[#6e737d]">
            <strong className="text-[#121316]">2BigExplainer (Signal Studio)</strong>{" "}
            · Effective Date: December 20, 2026
          </p>
        </header>

        {page === "terms" ? (
          <div className="space-y-6 text-sm leading-relaxed text-[#33363d]">
            <div className="flex items-start gap-2.5 rounded-xl bg-[#f4fbf6] border border-[#bbf7d0] px-4 py-3 text-xs sm:text-sm text-[#166534]">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <p>
                Please read these Terms and Conditions of Service carefully before using 2BigExplainer or connecting your TikTok or Facebook accounts. By accessing or using this app, you agree to these terms.
              </p>
            </div>

            <section className="space-y-2">
              <h2 className="text-base font-display font-bold text-[#121316]">
                1. Acceptance of Terms
              </h2>
              <p>
                These Terms and Conditions of Service govern your access to and use of 2BigExplainer (Signal Studio), a web-based studio for creating, managing, downloading, and optionally publishing educational video content to third-party platforms such as TikTok and Facebook Pages.
              </p>
            </section>

            <section className="space-y-2 pt-4 border-t border-[#f1f2ef]">
              <h2 className="text-base font-display font-bold text-[#121316]">
                2. Eligibility
              </h2>
              <p>
                You must be at least 13 years old (or the minimum age required in your country to hold a TikTok, Facebook, or Google account) to use this service. If you use the service on behalf of a team, brand, or organization, you confirm that you have authority to bind that entity to these Terms.
              </p>
            </section>

            <section className="space-y-2 pt-4 border-t border-[#f1f2ef]">
              <h2 className="text-base font-display font-bold text-[#121316]">
                3. Accounts &amp; Connected Social Platforms
              </h2>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  You may optionally connect your own <strong>TikTok</strong> account and/or <strong>Facebook Pages</strong> through official sign-in flows.
                </li>
                <li>
                  You may only connect accounts and Pages that you own or have explicit permission to manage.
                </li>
                <li>
                  Each user&apos;s access tokens are stored strictly inside their own private, isolated server-side session and are never shared with other users.
                </li>
                <li>
                  You may disconnect TikTok or Facebook at any time inside the <strong>Accounts</strong> panel, which immediately removes your stored tokens for that session.
                </li>
              </ul>
            </section>

            <section className="space-y-2 pt-4 border-t border-[#f1f2ef]">
              <h2 className="text-base font-display font-bold text-[#121316]">
                4. Third-Party Platform Rules
              </h2>
              <p>
                When you choose to upload or publish a video using our integrations, your content and activity are also governed by the applicable platform rules:
              </p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong>TikTok:</strong> You agree to follow TikTok&apos;s Terms of Service, Community Guidelines, and Content Posting policies. Videos sent to TikTok are uploaded as drafts to your own TikTok inbox so you can review and publish them.
                </li>
                <li>
                  <strong>Facebook / Meta:</strong> You agree to follow Meta&apos;s Terms of Service, Community Standards, and Page Policies when posting videos to a selected Facebook Page.
                </li>
              </ul>
            </section>

            <section className="space-y-2 pt-4 border-t border-[#f1f2ef]">
              <h2 className="text-base font-display font-bold text-[#121316]">
                5. User Content &amp; Ownership
              </h2>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  You retain full ownership of all original scripts, media, audio, captions, and videos you create, upload, or export using 2BigExplainer.
                </li>
                <li>
                  You grant us only the limited technical permission needed to render, temporarily store, and transmit your video to TikTok or Facebook when you explicitly click an upload or publish button.
                </li>
                <li>
                  You are solely responsible for ensuring you have the rights and licenses to all images, voiceovers, music, trademarks, and text in your videos.
                </li>
              </ul>
            </section>

            <section className="space-y-2 pt-4 border-t border-[#f1f2ef]">
              <h2 className="text-base font-display font-bold text-[#121316]">
                6. Acceptable Use
              </h2>
              <p>You agree not to use 2BigExplainer to:</p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  Create, upload, or publish unlawful, fraudulent, defamatory, hateful, sexually explicit, or harmful content.
                </li>
                <li>
                  Infringe any copyright, trademark, privacy right, or other intellectual property right.
                </li>
                <li>
                  Bypass security controls, access another user&apos;s session or tokens, probe the server, or abuse third-party APIs (including spam posting).
                </li>
                <li>Impersonate another person, creator, or organization.</li>
              </ul>
            </section>

            <section className="space-y-2 pt-4 border-t border-[#f1f2ef]">
              <h2 className="text-base font-display font-bold text-[#121316]">
                7. Privacy
              </h2>
              <p>
                Your use of 2BigExplainer is also governed by our{" "}
                <button
                  type="button"
                  onClick={() => onSwitchPage("privacy")}
                  className="text-[#15803d] font-medium hover:underline cursor-pointer bg-transparent border-0 p-0"
                >
                  Privacy Policy
                </button>
                , which explains how account connections, tokens, and session data are handled and deleted.
              </p>
            </section>

            <section className="space-y-2 pt-4 border-t border-[#f1f2ef]">
              <h2 className="text-base font-display font-bold text-[#121316]">
                8. Service Availability &amp; Changes
              </h2>
              <p>
                We may update, suspend, or discontinue features (including integrations affected by API changes at TikTok or Meta) at any time. We do not guarantee uninterrupted availability or specific views, reach, or monetization outcomes on any platform.
              </p>
            </section>

            <section className="space-y-2 pt-4 border-t border-[#f1f2ef]">
              <h2 className="text-base font-display font-bold text-[#121316]">
                9. Disclaimers &amp; Limitation of Liability
              </h2>
              <p>
                2BigExplainer is provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo; basis without warranties of any kind. To the fullest extent permitted by law, 2BigExplainer and its operator are not liable for any indirect, incidental, consequential, or punitive damages, or for account restrictions or platform penalties resulting from content you choose to publish.
              </p>
            </section>

            <section className="space-y-2 pt-4 border-t border-[#f1f2ef]">
              <h2 className="text-base font-display font-bold text-[#121316]">
                10. Termination &amp; Disconnection
              </h2>
              <p>
                You may stop using 2BigExplainer and disconnect all linked social accounts at any time through the <strong>Accounts</strong> panel. We may restrict access if these Terms or platform policies are violated.
              </p>
            </section>

            <section className="space-y-2 pt-4 border-t border-[#f1f2ef]">
              <h2 className="text-base font-display font-bold text-[#121316]">
                11. Updates to These Terms
              </h2>
              <p>
                We may revise these Terms from time to time by updating this page and the effective date above. Continued use after an update means you accept the revised Terms.
              </p>
            </section>

            <section className="space-y-2 pt-4 border-t border-[#f1f2ef]">
              <h2 className="text-base font-display font-bold text-[#121316]">
                12. Contact
              </h2>
              <p>
                Questions about these Terms or requests to remove session data can be sent to{" "}
                <a
                  href="mailto:chimangwejavis1@gmail.com"
                  className="text-[#15803d] font-medium hover:underline"
                >
                  chimangwejavis1@gmail.com
                </a>
                .
              </p>
            </section>
          </div>
        ) : (
          <div className="space-y-6 text-sm leading-relaxed text-[#33363d]">
            <section className="space-y-2">
              <h2 className="text-base font-display font-bold text-[#121316]">
                1. Information We Access
              </h2>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong>TikTok:</strong> Basic profile details (display name, username, avatar) and permission to upload videos you explicitly select as drafts to your own TikTok account.
                </li>
                <li>
                  <strong>Facebook Pages:</strong> Basic profile details, the list of Facebook Pages you manage, and permission to publish videos you explicitly select to your chosen Page.
                </li>
              </ul>
            </section>

            <section className="space-y-2 pt-4 border-t border-[#f1f2ef]">
              <h2 className="text-base font-display font-bold text-[#121316]">
                2. How Data Is Stored &amp; Protected
              </h2>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  OAuth access tokens are stored strictly on the server inside an isolated, private session linked only to your browser cookie.
                </li>
                <li>
                  Tokens are never exposed to other users, never sold, and never shared with third parties.
                </li>
                <li>
                  Clicking <strong>Disconnect</strong> inside the <strong>Accounts</strong> panel immediately deletes your stored tokens for that session.
                </li>
              </ul>
            </section>

            <section className="space-y-2 pt-4 border-t border-[#f1f2ef]">
              <h2 className="text-base font-display font-bold text-[#121316]">
                3. Data Deletion Requests
              </h2>
              <p>
                To request removal of any session or account data, contact{" "}
                <a
                  href="mailto:chimangwejavis1@gmail.com"
                  className="text-[#15803d] font-medium hover:underline"
                >
                  chimangwejavis1@gmail.com
                </a>
                .
              </p>
            </section>
          </div>
        )}

        <footer className="pt-5 border-t border-[#e3e4df] flex flex-wrap items-center justify-between gap-3 text-xs">
          <button
            type="button"
            onClick={onBack}
            className="text-[#15803d] font-semibold hover:underline cursor-pointer bg-transparent border-0 p-0"
          >
            ← Back to 2BigExplainer
          </button>
          <button
            type="button"
            onClick={() => onSwitchPage(page === "terms" ? "privacy" : "terms")}
            className="text-[#4a4e57] hover:text-[#15803d] font-medium hover:underline cursor-pointer bg-transparent border-0 p-0"
          >
            {page === "terms" ? "View Privacy Policy" : "View Terms & Conditions"}
          </button>
        </footer>
      </article>
    </div>
  );
}
