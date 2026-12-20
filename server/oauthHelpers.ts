import crypto from "node:crypto";

export type SocialProvider = "tiktok" | "facebook";

export interface FacebookPageToken {
  id: string;
  name: string;
  category: string;
  accessToken: string;
}

export interface TikTokConnection {
  provider: "tiktok";
  accessToken: string;
  refreshToken?: string;
  expiresAtMs?: number;
  openId: string;
  displayName: string;
  username?: string;
  avatarUrl?: string;
  connectedAt: string;
}

export interface FacebookConnection {
  provider: "facebook";
  accessToken: string;
  expiresAtMs?: number;
  userId: string;
  displayName: string;
  avatarUrl?: string;
  pages: FacebookPageToken[];
  selectedPageId: string | null;
  connectedAt: string;
}

export interface SocialSessionEntry {
  tiktok?: TikTokConnection;
  facebook?: FacebookConnection;
  expiresAt: number;
}

export interface PublicSocialStatus {
  tiktok: {
    configured: boolean;
    connected: boolean;
    displayName: string | null;
    username: string | null;
    avatarUrl: string | null;
    connectedAt: string | null;
  };
  facebook: {
    configured: boolean;
    connected: boolean;
    displayName: string | null;
    avatarUrl: string | null;
    pages: Array<{ id: string; name: string; category: string }>;
    selectedPageId: string | null;
    connectedAt: string | null;
  };
}

interface PendingStateEntry {
  provider: SocialProvider;
  nonceHash: string;
  codeVerifier?: string;
  expiresAt: number;
}

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_SESSIONS = 5000;

export const STATE_COOKIE_NAME = "oauth_state_nonce";
export const SOCIAL_SESSION_COOKIE_NAME = "social_oauth_session";

const globalStore = globalThis as typeof globalThis & {
  __socialOAuthPendingStates?: Map<string, PendingStateEntry>;
  __socialOAuthSessions?: Map<string, SocialSessionEntry>;
};

const pendingStates = (globalStore.__socialOAuthPendingStates ??= new Map());
const sessions = (globalStore.__socialOAuthSessions ??= new Map());

export function getAppUrl(): string {
  const raw = process.env["APP_URL"] || "http://localhost:3000";
  return raw.replace(/\/+$/, "");
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  return Boolean(originHeader && originHeader === getExpectedOrigin());
}

export function getCallbackPath(provider: SocialProvider): string {
  return `/auth/callback/${provider}`;
}

export function getRedirectUri(provider: SocialProvider): string {
  return `${getAppUrl()}${getCallbackPath(provider)}`;
}

export function getTikTokCredentials(): { clientKey: string; clientSecret: string } {
  return {
    clientKey: (process.env["TIKTOK_CLIENT_KEY"] || "").trim(),
    clientSecret: (process.env["TIKTOK_CLIENT_SECRET"] || "").trim(),
  };
}

export function getFacebookCredentials(): { appId: string; appSecret: string } {
  return {
    appId: (process.env["FACEBOOK_APP_ID"] || "").trim(),
    appSecret: (process.env["FACEBOOK_APP_SECRET"] || "").trim(),
  };
}

function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

export function generatePkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = crypto
    .createHash("sha256")
    .update(codeVerifier, "ascii")
    .digest("base64url");
  return { codeVerifier, codeChallenge };
}

export function createOAuthState(
  provider: SocialProvider,
  codeVerifier?: string
): { state: string; nonce: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }

  const state = crypto.randomBytes(32).toString("hex");
  const nonce = crypto.randomBytes(32).toString("hex");
  pendingStates.set(state, {
    provider,
    nonceHash: sha256Hex(nonce),
    codeVerifier,
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeOAuthState(
  expectedProvider: SocialProvider,
  incomingState: string | undefined,
  cookieNonce: string | undefined
): { valid: true; codeVerifier?: string } | { valid: false } {
  if (!incomingState || !cookieNonce) return { valid: false };
  const entry = pendingStates.get(incomingState);
  if (!entry) return { valid: false };
  pendingStates.delete(incomingState); // Single-use CSRF protection

  if (entry.expiresAt <= Date.now()) return { valid: false };
  if (entry.provider !== expectedProvider) return { valid: false };

  const expectedBuf = Buffer.from(entry.nonceHash, "utf8");
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), "utf8");
  if (
    expectedBuf.length !== actualBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, actualBuf)
  ) {
    return { valid: false };
  }

  return { valid: true, codeVerifier: entry.codeVerifier };
}

function pruneExpiredSessions(): void {
  const now = Date.now();
  for (const [key, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }
}

export function getSocialSession(sessionId: string | undefined): SocialSessionEntry | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return entry;
}

export function ensureSocialSession(existingSessionId: string | undefined): {
  sessionId: string;
  session: SocialSessionEntry;
} {
  const existing = getSocialSession(existingSessionId);
  if (existing && existingSessionId) {
    existing.expiresAt = Date.now() + SESSION_TTL_MS;
    return { sessionId: existingSessionId, session: existing };
  }
  pruneExpiredSessions();
  const sessionId = crypto.randomBytes(32).toString("hex");
  const session: SocialSessionEntry = {
    expiresAt: Date.now() + SESSION_TTL_MS,
  };
  sessions.set(sessionId, session);
  return { sessionId, session };
}

export function disconnectSocialProvider(
  sessionId: string | undefined,
  provider: SocialProvider
): void {
  const session = getSocialSession(sessionId);
  if (!session) return;
  if (provider === "tiktok") {
    delete session.tiktok;
  } else {
    delete session.facebook;
  }
  if (!session.tiktok && !session.facebook && sessionId) {
    sessions.delete(sessionId);
  }
}

export function buildPublicSocialStatus(
  sessionId: string | undefined
): PublicSocialStatus {
  const session = getSocialSession(sessionId);
  const tiktokCreds = getTikTokCredentials();
  const fbCreds = getFacebookCredentials();

  return {
    tiktok: {
      configured: Boolean(tiktokCreds.clientKey && tiktokCreds.clientSecret),
      connected: Boolean(session?.tiktok?.accessToken),
      displayName: session?.tiktok?.displayName ?? null,
      username: session?.tiktok?.username ?? null,
      avatarUrl: session?.tiktok?.avatarUrl ?? null,
      connectedAt: session?.tiktok?.connectedAt ?? null,
    },
    facebook: {
      configured: Boolean(fbCreds.appId && fbCreds.appSecret),
      connected: Boolean(session?.facebook?.accessToken),
      displayName: session?.facebook?.displayName ?? null,
      avatarUrl: session?.facebook?.avatarUrl ?? null,
      pages: (session?.facebook?.pages ?? []).map((p) => ({
        id: p.id,
        name: p.name,
        category: p.category,
      })),
      selectedPageId: session?.facebook?.selectedPageId ?? null,
      connectedAt: session?.facebook?.connectedAt ?? null,
    },
  };
}

export function renderOAuthCallbackHtml(
  provider: SocialProvider,
  success: boolean,
  errorMessage?: string
): string {
  const payload = success
    ? { type: "OAUTH_AUTH_SUCCESS", provider }
    : {
        type: "OAUTH_AUTH_ERROR",
        provider,
        error: errorMessage || "Authentication failed",
      };
  const safeJson = JSON.stringify(payload).replace(/</g, "\\u003c");
  const label = provider === "tiktok" ? "TikTok" : "Facebook";
  const statusText = success
    ? `${label} account connected! This window will close automatically.`
    : `${label} connection could not finish. You can close this window and try again.`;

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>${label} Connection</title></head>
  <body style="font-family:system-ui,-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center;background:#fafaf8;color:#121316;">
    <div>
      <p style="font-size:15px;font-weight:600;margin:0 0 8px;">${statusText}</p>
      <p style="font-size:12px;color:#6e737d;margin:0;">Safe to close if it stays open.</p>
    </div>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
  </body>
</html>`;
}
