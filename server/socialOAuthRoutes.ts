import type { Express, Request, Response } from "express";
import fs from "node:fs";
import path from "node:path";
import {
  SOCIAL_SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  buildPublicSocialStatus,
  consumeOAuthState,
  createOAuthState,
  disconnectSocialProvider,
  ensureSocialSession,
  generatePkcePair,
  getFacebookCredentials,
  getRedirectUri,
  getSocialSession,
  getTikTokCredentials,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  type FacebookPageToken,
  type SocialProvider,
} from "./oauthHelpers.ts";
import { STORAGE_ROOT } from "./storage.ts";

const TIKTOK_AUTHORIZE_URL = "https://www.tiktok.com/v2/auth/authorize/";
const TIKTOK_TOKEN_URL = "https://open.tiktokapis.com/v2/oauth/token/";
const TIKTOK_USER_INFO_URL =
  "https://open.tiktokapis.com/v2/user/info/?fields=open_id,avatar_url,display_name,username";
const TIKTOK_SCOPES = "user.info.basic,video.upload,video.publish";

const FACEBOOK_AUTHORIZE_URL = "https://www.facebook.com/v21.0/dialog/oauth";
const FACEBOOK_TOKEN_URL = "https://graph.facebook.com/v21.0/oauth/access_token";
const FACEBOOK_ME_URL = "https://graph.facebook.com/v21.0/me";
const FACEBOOK_SCOPES =
  "public_profile,pages_show_list,pages_read_engagement,pages_manage_posts";

const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: "none" as const,
  path: "/",
};

const STATE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: "none" as const,
  path: "/auth/callback",
};

const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function resolveSafeMp4Path(storageUrl: string): string | null {
  if (!storageUrl || !storageUrl.startsWith("/storage/")) return null;
  const rel = storageUrl.replace(/^\/storage\//, "");
  const resolvedRoot = path.resolve(STORAGE_ROOT);
  const fullPath = path.resolve(resolvedRoot, rel);
  if (!fullPath.startsWith(resolvedRoot + path.sep)) return null;
  if (!fullPath.toLowerCase().endsWith(".mp4")) return null;
  if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) return null;
  return fullPath;
}

function getCookie(req: Request, name: string): string | undefined {
  const cookies = (req as Request & { cookies?: Record<string, unknown> }).cookies;
  const val = cookies?.[name];
  return typeof val === "string" ? val : undefined;
}

function requireAllowedOrigin(req: Request, res: Response): boolean {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({
      error: "Request origin is not authorized for this session.",
    });
    return false;
  }
  return true;
}

export function registerSocialOAuthRoutes(app: Express): void {
  // Status endpoint — returns ONLY safe non-secret profile/page metadata for THIS browser session
  app.get("/api/auth/social/status", (req, res) => {
    const sid = getCookie(req, SOCIAL_SESSION_COOKIE_NAME);
    res.setHeader("Cache-Control", "no-store");
    res.json(buildPublicSocialStatus(sid));
  });

  // 1. Start TikTok OAuth 2.0 (PKCE S256)
  app.get("/api/auth/tiktok/url", (_req, res) => {
    const { clientKey, clientSecret } = getTikTokCredentials();
    if (!clientKey || !clientSecret) {
      res.status(400).json({
        error:
          "TikTok connection is not configured yet. Add TIKTOK_CLIENT_KEY and TIKTOK_CLIENT_SECRET in Settings > Secrets.",
      });
      return;
    }

    const { codeVerifier, codeChallenge } = generatePkcePair();
    const { state, nonce } = createOAuthState("tiktok", codeVerifier);
    res.cookie(STATE_COOKIE_NAME, nonce, {
      ...STATE_COOKIE_OPTIONS,
      maxAge: 10 * 60 * 1000,
    });

    const params = new URLSearchParams({
      client_key: clientKey,
      response_type: "code",
      scope: TIKTOK_SCOPES,
      redirect_uri: getRedirectUri("tiktok"),
      state,
      code_challenge: codeChallenge,
      code_challenge_method: "S256",
    });
    res.json({ url: `${TIKTOK_AUTHORIZE_URL}?${params.toString()}` });
  });

  // 2. Start Facebook OAuth 2.0 (Meta Graph API v21.0)
  app.get("/api/auth/facebook/url", (_req, res) => {
    const { appId, appSecret } = getFacebookCredentials();
    if (!appId || !appSecret) {
      res.status(400).json({
        error:
          "Facebook connection is not configured yet. Add FACEBOOK_APP_ID and FACEBOOK_APP_SECRET in Settings > Secrets.",
      });
      return;
    }

    const { state, nonce } = createOAuthState("facebook");
    res.cookie(STATE_COOKIE_NAME, nonce, {
      ...STATE_COOKIE_OPTIONS,
      maxAge: 10 * 60 * 1000,
    });

    const params = new URLSearchParams({
      client_id: appId,
      redirect_uri: getRedirectUri("facebook"),
      response_type: "code",
      scope: FACEBOOK_SCOPES,
      state,
    });
    res.json({ url: `${FACEBOOK_AUTHORIZE_URL}?${params.toString()}` });
  });

  // 3. TikTok Callback (both with and without trailing slash)
  app.get(["/auth/callback/tiktok", "/auth/callback/tiktok/"], async (req, res) => {
    const error = typeof req.query["error"] === "string" ? req.query["error"] : undefined;
    const errorDesc =
      typeof req.query["error_description"] === "string"
        ? req.query["error_description"]
        : undefined;
    const code = typeof req.query["code"] === "string" ? req.query["code"] : undefined;
    const state = typeof req.query["state"] === "string" ? req.query["state"] : undefined;
    const stateNonce = getCookie(req, STATE_COOKIE_NAME);

    res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_OPTIONS);

    const consumed = consumeOAuthState("tiktok", state, stateNonce);
    if (error || !code || !consumed.valid) {
      res
        .status(400)
        .type("html")
        .send(
          renderOAuthCallbackHtml(
            "tiktok",
            false,
            errorDesc || error || "Invalid or expired TikTok sign-in session."
          )
        );
      return;
    }

    try {
      const { clientKey, clientSecret } = getTikTokCredentials();
      const bodyParams = new URLSearchParams({
        client_key: clientKey,
        client_secret: clientSecret,
        code,
        grant_type: "authorization_code",
        redirect_uri: getRedirectUri("tiktok"),
      });
      if (consumed.codeVerifier) {
        bodyParams.set("code_verifier", consumed.codeVerifier);
      }

      const tokenResp = await fetch(TIKTOK_TOKEN_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
        },
        body: bodyParams,
        signal: AbortSignal.timeout(15000),
      });

      const tokenData = (await tokenResp.json()) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
        open_id?: string;
        error?: string;
        error_description?: string;
      };

      if (!tokenResp.ok || !tokenData.access_token) {
        throw new Error(
          tokenData.error_description || tokenData.error || "TikTok token exchange failed."
        );
      }

      let displayName = "TikTok Creator";
      let username: string | undefined;
      let avatarUrl: string | undefined;
      let openId = tokenData.open_id || "";

      try {
        const profileResp = await fetch(TIKTOK_USER_INFO_URL, {
          headers: {
            Authorization: `Bearer ${tokenData.access_token}`,
          },
          signal: AbortSignal.timeout(10000),
        });
        if (profileResp.ok) {
          const profileJson = (await profileResp.json()) as {
            data?: {
              user?: {
                open_id?: string;
                display_name?: string;
                username?: string;
                avatar_url?: string;
              };
            };
          };
          const user = profileJson.data?.user;
          if (user) {
            openId = user.open_id || openId;
            displayName = user.display_name || user.username || displayName;
            username = user.username || undefined;
            avatarUrl = user.avatar_url || undefined;
          }
        }
      } catch {
        // Proceed with basic connection even if optional profile lookup fails
      }

      const existingSid = getCookie(req, SOCIAL_SESSION_COOKIE_NAME);
      const { sessionId, session } = ensureSocialSession(existingSid);
      session.tiktok = {
        provider: "tiktok",
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token,
        expiresAtMs:
          typeof tokenData.expires_in === "number"
            ? Date.now() + tokenData.expires_in * 1000
            : undefined,
        openId,
        displayName,
        username,
        avatarUrl,
        connectedAt: new Date().toISOString(),
      };

      res.cookie(SOCIAL_SESSION_COOKIE_NAME, sessionId, {
        ...SESSION_COOKIE_OPTIONS,
        maxAge: SESSION_MAX_AGE_MS,
      });
      res.type("html").send(renderOAuthCallbackHtml("tiktok", true));
    } catch (err) {
      console.error("TikTok OAuth callback error:", err);
      res
        .status(500)
        .type("html")
        .send(
          renderOAuthCallbackHtml(
            "tiktok",
            false,
            err instanceof Error ? err.message : "TikTok token exchange failed."
          )
        );
    }
  });

  // 4. Facebook Callback (both with and without trailing slash)
  app.get(["/auth/callback/facebook", "/auth/callback/facebook/"], async (req, res) => {
    const error = typeof req.query["error"] === "string" ? req.query["error"] : undefined;
    const errorDesc =
      typeof req.query["error_description"] === "string"
        ? req.query["error_description"]
        : undefined;
    const code = typeof req.query["code"] === "string" ? req.query["code"] : undefined;
    const state = typeof req.query["state"] === "string" ? req.query["state"] : undefined;
    const stateNonce = getCookie(req, STATE_COOKIE_NAME);

    res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_OPTIONS);

    const consumed = consumeOAuthState("facebook", state, stateNonce);
    if (error || !code || !consumed.valid) {
      res
        .status(400)
        .type("html")
        .send(
          renderOAuthCallbackHtml(
            "facebook",
            false,
            errorDesc || error || "Invalid or expired Facebook sign-in session."
          )
        );
      return;
    }

    try {
      const { appId, appSecret } = getFacebookCredentials();
      const tokenParams = new URLSearchParams({
        client_id: appId,
        client_secret: appSecret,
        redirect_uri: getRedirectUri("facebook"),
        code,
      });

      const tokenResp = await fetch(`${FACEBOOK_TOKEN_URL}?${tokenParams.toString()}`, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(15000),
      });
      const tokenData = (await tokenResp.json()) as {
        access_token?: string;
        expires_in?: number;
        error?: { message?: string };
      };

      if (!tokenResp.ok || !tokenData.access_token) {
        throw new Error(
          tokenData.error?.message || "Facebook token exchange failed."
        );
      }

      let userId = "";
      let displayName = "Facebook User";
      let avatarUrl: string | undefined;
      const pages: FacebookPageToken[] = [];

      const [meRes, pagesRes] = await Promise.allSettled([
        fetch(
          `${FACEBOOK_ME_URL}?fields=id,name,picture.type(small)&access_token=${encodeURIComponent(
            tokenData.access_token
          )}`,
          { signal: AbortSignal.timeout(10000) }
        ),
        fetch(
          `${FACEBOOK_ME_URL}/accounts?fields=id,name,category,access_token&access_token=${encodeURIComponent(
            tokenData.access_token
          )}`,
          { signal: AbortSignal.timeout(10000) }
        ),
      ]);

      if (meRes.status === "fulfilled" && meRes.value.ok) {
        const meJson = (await meRes.value.json()) as {
          id?: string;
          name?: string;
          picture?: { data?: { url?: string } };
        };
        userId = meJson.id || "";
        displayName = meJson.name || displayName;
        avatarUrl = meJson.picture?.data?.url || undefined;
      }

      if (pagesRes.status === "fulfilled" && pagesRes.value.ok) {
        const pagesJson = (await pagesRes.value.json()) as {
          data?: Array<{
            id?: string;
            name?: string;
            category?: string;
            access_token?: string;
          }>;
        };
        for (const p of pagesJson.data || []) {
          if (p.id && p.name && p.access_token) {
            pages.push({
              id: p.id,
              name: p.name,
              category: p.category || "Page",
              accessToken: p.access_token,
            });
          }
        }
      }

      const existingSid = getCookie(req, SOCIAL_SESSION_COOKIE_NAME);
      const { sessionId, session } = ensureSocialSession(existingSid);
      session.facebook = {
        provider: "facebook",
        accessToken: tokenData.access_token,
        expiresAtMs:
          typeof tokenData.expires_in === "number"
            ? Date.now() + tokenData.expires_in * 1000
            : undefined,
        userId,
        displayName,
        avatarUrl,
        pages,
        selectedPageId: pages[0]?.id ?? null,
        connectedAt: new Date().toISOString(),
      };

      res.cookie(SOCIAL_SESSION_COOKIE_NAME, sessionId, {
        ...SESSION_COOKIE_OPTIONS,
        maxAge: SESSION_MAX_AGE_MS,
      });
      res.type("html").send(renderOAuthCallbackHtml("facebook", true));
    } catch (err) {
      console.error("Facebook OAuth callback error:", err);
      res
        .status(500)
        .type("html")
        .send(
          renderOAuthCallbackHtml(
            "facebook",
            false,
            err instanceof Error ? err.message : "Facebook token exchange failed."
          )
        );
    }
  });

  // 5. Select active Facebook Page (cookie mutation — enforce exact Origin)
  app.post("/api/auth/social/facebook/page", (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const sid = getCookie(req, SOCIAL_SESSION_COOKIE_NAME);
    const session = getSocialSession(sid);
    if (!session?.facebook) {
      res.status(401).json({ error: "Connect your Facebook account first." });
      return;
    }
    const pageId =
      typeof req.body?.pageId === "string" ? req.body.pageId.trim() : "";
    const match = session.facebook.pages.find((p) => p.id === pageId);
    if (!match) {
      res.status(404).json({ error: "Selected Facebook Page not found." });
      return;
    }
    session.facebook.selectedPageId = match.id;
    res.json(buildPublicSocialStatus(sid));
  });

  // 6. Disconnect TikTok or Facebook (cookie mutation — enforce exact Origin)
  app.post("/api/auth/social/disconnect", (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const provider = req.body?.provider as SocialProvider | undefined;
    if (provider !== "tiktok" && provider !== "facebook") {
      res.status(400).json({ error: "Provider must be 'tiktok' or 'facebook'." });
      return;
    }
    const sid = getCookie(req, SOCIAL_SESSION_COOKIE_NAME);
    disconnectSocialProvider(sid, provider);
    const remaining = getSocialSession(sid);
    if (!remaining) {
      res.clearCookie(SOCIAL_SESSION_COOKIE_NAME, SESSION_COOKIE_OPTIONS);
    }
    res.json(buildPublicSocialStatus(remaining ? sid : undefined));
  });

  // 7. Publish MP4 to connected user's TikTok Inbox/Draft (cookie mutation — enforce exact Origin)
  app.post("/api/social/publish/tiktok", async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const sid = getCookie(req, SOCIAL_SESSION_COOKIE_NAME);
    const session = getSocialSession(sid);
    const tiktok = session?.tiktok;
    if (!tiktok?.accessToken) {
      res.status(401).json({ error: "Connect your TikTok account first." });
      return;
    }

    const mp4Url = typeof req.body?.mp4Url === "string" ? req.body.mp4Url : "";
    const caption =
      typeof req.body?.caption === "string"
        ? req.body.caption.trim().slice(0, 2000)
        : "";
    const diskPath = resolveSafeMp4Path(mp4Url);
    if (!diskPath) {
      res.status(400).json({
        error: "MP4 file not found on the server. Generate or restore the video first.",
      });
      return;
    }

    try {
      const stat = fs.statSync(diskPath);
      const videoSize = stat.size;
      const chunkSize = Math.min(videoSize, 64 * 1024 * 1024);
      const totalChunkCount = Math.ceil(videoSize / chunkSize);

      const initResp = await fetch(
        "https://open.tiktokapis.com/v2/post/publish/inbox/video/init/",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${tiktok.accessToken}`,
            "Content-Type": "application/json; charset=UTF-8",
          },
          body: JSON.stringify({
            source_info: {
              source: "FILE_UPLOAD",
              video_size: videoSize,
              chunk_size: chunkSize,
              total_chunk_count: totalChunkCount,
            },
          }),
          signal: AbortSignal.timeout(20000),
        }
      );

      const initJson = (await initResp.json()) as {
        data?: { publish_id?: string; upload_url?: string };
        error?: { code?: string; message?: string };
      };
      if (!initResp.ok || !initJson.data?.upload_url) {
        throw new Error(
          initJson.error?.message ||
            "TikTok rejected the video upload initialization. Ensure video.upload permission is enabled."
        );
      }

      const fileBuf = fs.readFileSync(diskPath);
      const uploadUrl = initJson.data.upload_url;
      let offset = 0;
      while (offset < videoSize) {
        const end = Math.min(offset + chunkSize, videoSize);
        const chunk = fileBuf.subarray(offset, end);
        const putResp = await fetch(uploadUrl, {
          method: "PUT",
          headers: {
            "Content-Type": "video/mp4",
            "Content-Length": String(chunk.length),
            "Content-Range": `bytes ${offset}-${end - 1}/${videoSize}`,
          },
          body: chunk,
          signal: AbortSignal.timeout(120000),
        });
        if (!putResp.ok) {
          throw new Error(`TikTok media upload failed (HTTP ${putResp.status}).`);
        }
        offset = end;
      }

      res.json({
        ok: true,
        provider: "tiktok",
        publishId: initJson.data.publish_id || null,
        message: caption
          ? "Sent to your TikTok inbox as a draft! Open TikTok notifications to paste the caption and post."
          : "Sent to your TikTok inbox as a draft! Open TikTok notifications to review and post.",
      });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : "Failed to upload video to TikTok.",
      });
    }
  });

  // 8. Publish MP4 to connected user's selected Facebook Page (cookie mutation — enforce exact Origin)
  app.post("/api/social/publish/facebook", async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const sid = getCookie(req, SOCIAL_SESSION_COOKIE_NAME);
    const session = getSocialSession(sid);
    const fb = session?.facebook;
    if (!fb?.accessToken) {
      res.status(401).json({ error: "Connect your Facebook account first." });
      return;
    }

    const pageId =
      (typeof req.body?.pageId === "string" && req.body.pageId.trim()) ||
      fb.selectedPageId ||
      fb.pages[0]?.id;
    const page = fb.pages.find((p) => p.id === pageId);
    if (!page) {
      res.status(400).json({
        error:
          "No Facebook Page found on your account. Make sure you manage at least one Facebook Page and granted pages_manage_posts permission.",
      });
      return;
    }

    const mp4Url = typeof req.body?.mp4Url === "string" ? req.body.mp4Url : "";
    const title =
      typeof req.body?.title === "string"
        ? req.body.title.trim().slice(0, 200)
        : "";
    const description =
      typeof req.body?.description === "string"
        ? req.body.description.trim().slice(0, 5000)
        : "";
    const diskPath = resolveSafeMp4Path(mp4Url);
    if (!diskPath) {
      res.status(400).json({
        error: "MP4 file not found on the server. Generate or restore the video first.",
      });
      return;
    }

    try {
      const fileBuf = fs.readFileSync(diskPath);
      const form = new FormData();
      form.append(
        "source",
        new Blob([fileBuf], { type: "video/mp4" }),
        path.basename(diskPath)
      );
      if (title) form.append("title", title);
      if (description) form.append("description", description);
      form.append("access_token", page.accessToken);

      const uploadResp = await fetch(
        `https://graph-video.facebook.com/v21.0/${encodeURIComponent(page.id)}/videos`,
        {
          method: "POST",
          body: form,
          signal: AbortSignal.timeout(120000),
        }
      );

      const uploadJson = (await uploadResp.json()) as {
        id?: string;
        error?: { message?: string };
      };
      if (!uploadResp.ok || !uploadJson.id) {
        throw new Error(
          uploadJson.error?.message || "Facebook Page video upload failed."
        );
      }

      res.json({
        ok: true,
        provider: "facebook",
        videoId: uploadJson.id,
        pageName: page.name,
        message: `Published to your Facebook Page "${page.name}"!`,
      });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : "Failed to publish video to Facebook Page.",
      });
    }
  });
}
