import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { isTrustedOAuthOrigin } from "../lib/oauthOrigin";

export type SocialProvider = "tiktok" | "facebook";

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

const DEFAULT_STATUS: PublicSocialStatus = {
  tiktok: {
    configured: false,
    connected: false,
    displayName: null,
    username: null,
    avatarUrl: null,
    connectedAt: null,
  },
  facebook: {
    configured: false,
    connected: false,
    displayName: null,
    avatarUrl: null,
    pages: [],
    selectedPageId: null,
    connectedAt: null,
  },
};

interface SocialAccountsContextValue {
  status: PublicSocialStatus;
  loading: boolean;
  connectingProvider: SocialProvider | null;
  error: string | null;
  notice: string | null;
  modalOpen: boolean;
  openModal: () => void;
  closeModal: () => void;
  clearMessages: () => void;
  refreshStatus: () => Promise<void>;
  connectProvider: (provider: SocialProvider) => Promise<void>;
  disconnectProvider: (provider: SocialProvider) => Promise<void>;
  selectFacebookPage: (pageId: string) => Promise<void>;
  connectedCount: number;
}

const SocialAccountsContext = createContext<SocialAccountsContextValue | null>(
  null
);

export function SocialAccountsProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<PublicSocialStatus>(DEFAULT_STATUS);
  const [loading, setLoading] = useState(true);
  const [connectingProvider, setConnectingProvider] =
    useState<SocialProvider | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const refreshStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/social/status", {
        credentials: "include",
        cache: "no-store",
      });
      if (res.ok) {
        const json = (await res.json()) as PublicSocialStatus;
        setStatus(json);
      }
    } catch {
      // Keep last known status on transient fetch error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      const data = event.data as {
        type?: string;
        provider?: SocialProvider;
        error?: string;
      };
      if (data?.type === "OAUTH_AUTH_SUCCESS") {
        stopPolling();
        popupRef.current = null;
        setConnectingProvider(null);
        setError(null);
        const label = data.provider === "tiktok" ? "TikTok" : "Facebook";
        setNotice(`${label} account connected to your browser session.`);
        void refreshStatus();
      } else if (data?.type === "OAUTH_AUTH_ERROR") {
        stopPolling();
        popupRef.current = null;
        setConnectingProvider(null);
        setError(data.error || "Could not connect your social account.");
      }
    };

    window.addEventListener("message", handleMessage);
    return () => {
      window.removeEventListener("message", handleMessage);
      stopPolling();
    };
  }, [refreshStatus, stopPolling]);

  const connectProvider = useCallback(
    async (provider: SocialProvider) => {
      setError(null);
      setNotice(null);
      setConnectingProvider(provider);

      try {
        const res = await fetch(`/api/auth/${provider}/url`, {
          credentials: "include",
        });
        const json = (await res.json()) as { url?: string; error?: string };
        if (!res.ok || !json.url) {
          throw new Error(
            json.error || `Failed to start ${provider} sign-in.`
          );
        }

        // Open provider's authorization URL directly (never an internal container route)
        const popup = window.open(
          json.url,
          `oauth_${provider}_popup`,
          "width=600,height=720"
        );
        if (!popup) {
          setConnectingProvider(null);
          setError(
            "Please allow popups for this site so you can sign in to your account."
          );
          return;
        }

        popupRef.current = popup;
        stopPolling();
        pollTimerRef.current = window.setInterval(async () => {
          if (!popup.closed) return;
          stopPolling();
          popupRef.current = null;
          setConnectingProvider(null);
          // Re-check status in case a strict COOP header severed window.opener
          await refreshStatus();
        }, 500);
      } catch (err) {
        setConnectingProvider(null);
        setError(
          err instanceof Error ? err.message : "Could not open sign-in window."
        );
      }
    },
    [refreshStatus, stopPolling]
  );

  const disconnectProvider = useCallback(async (provider: SocialProvider) => {
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/auth/social/disconnect", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider }),
      });
      const json = (await res.json()) as PublicSocialStatus & { error?: string };
      if (!res.ok) {
        throw new Error(json.error || `Failed to disconnect ${provider}.`);
      }
      setStatus(json);
      setNotice(
        `${provider === "tiktok" ? "TikTok" : "Facebook"} account disconnected.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to disconnect account."
      );
    }
  }, []);

  const selectFacebookPage = useCallback(async (pageId: string) => {
    setError(null);
    try {
      const res = await fetch("/api/auth/social/facebook/page", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pageId }),
      });
      const json = (await res.json()) as PublicSocialStatus & { error?: string };
      if (!res.ok) {
        throw new Error(json.error || "Could not update Facebook Page.");
      }
      setStatus(json);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not update Facebook Page."
      );
    }
  }, []);

  const connectedCount =
    (status.tiktok.connected ? 1 : 0) + (status.facebook.connected ? 1 : 0);

  return (
    <SocialAccountsContext.Provider
      value={{
        status,
        loading,
        connectingProvider,
        error,
        notice,
        modalOpen,
        openModal: () => {
          setError(null);
          setNotice(null);
          setModalOpen(true);
          void refreshStatus();
        },
        closeModal: () => setModalOpen(false),
        clearMessages: () => {
          setError(null);
          setNotice(null);
        },
        refreshStatus,
        connectProvider,
        disconnectProvider,
        selectFacebookPage,
        connectedCount,
      }}
    >
      {children}
    </SocialAccountsContext.Provider>
  );
}

export function useSocialAccounts() {
  const ctx = useContext(SocialAccountsContext);
  if (!ctx) {
    throw new Error(
      "useSocialAccounts must be used within SocialAccountsProvider"
    );
  }
  return ctx;
}
