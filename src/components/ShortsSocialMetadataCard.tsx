import {
  AlertCircle,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileVideo,
  Hash,
  Link2,
  Loader2,
  MessageSquareText,
  RefreshCw,
  Send,
  Share2,
  Tag,
  TrendingUp,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSocialAccounts, type SocialProvider } from "../contexts/SocialAccountsContext";
import { SERIES_CONNECTIONS } from "../data/channelPlaybook";
import type { ShortsVideoJob } from "../types/studio";
import { downloadVideoOrAsset } from "../utils/download";
import {
  copyToClipboard,
  generateVideoSocialMetadata,
  type FirstCommentOption,
  type VidIqLiveSeoData,
} from "../utils/shortsSocialMetadata";
import { formatBytes } from "./ShortsDetailPanel";
import { StudioButton } from "./ui/StudioPrimitives";

interface ShortsSocialMetadataCardProps {
  job: ShortsVideoJob;
  compact?: boolean;
  onDownloadMp4?: (job: ShortsVideoJob) => void;
  downloadingKey?: string | null;
}

const VIDIQ_LOCAL_STORAGE_KEY = "javi_vidiq_seo_v1";
const VIDIQ_CLIENT_TTL_MS = 24 * 60 * 60 * 1000;
const vidIqMemoryCache = new Map<number, VidIqLiveSeoData>();

function readCachedVidIqSeo(videoNumber: number): VidIqLiveSeoData | null {
  const inMem = vidIqMemoryCache.get(videoNumber);
  if (inMem) {
    const age = Date.now() - new Date(inMem.fetchedAt).getTime();
    if (Number.isFinite(age) && age >= 0 && age < VIDIQ_CLIENT_TTL_MS) {
      return inMem;
    }
    vidIqMemoryCache.delete(videoNumber);
  }

  try {
    const raw = localStorage.getItem(VIDIQ_LOCAL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, VidIqLiveSeoData>;
    const entry = parsed[String(videoNumber)];
    if (!entry) return null;
    const age = Date.now() - new Date(entry.fetchedAt).getTime();
    if (!Number.isFinite(age) || age < 0 || age >= VIDIQ_CLIENT_TTL_MS) {
      return null;
    }
    vidIqMemoryCache.set(videoNumber, entry);
    return entry;
  } catch {
    return null;
  }
}

function writeCachedVidIqSeo(data: VidIqLiveSeoData): void {
  vidIqMemoryCache.set(data.videoNumber, data);
  try {
    const raw = localStorage.getItem(VIDIQ_LOCAL_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, VidIqLiveSeoData>) : {};
    parsed[String(data.videoNumber)] = data;
    localStorage.setItem(VIDIQ_LOCAL_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore quota errors on localStorage
  }
}

export function ShortsSocialMetadataCard({
  job,
  compact = false,
  onDownloadMp4,
  downloadingKey,
}: ShortsSocialMetadataCardProps) {
  const { status: socialStatus, openModal: openSocialModal } = useSocialAccounts();
  const [liveVidIq, setLiveVidIq] = useState<VidIqLiveSeoData | null>(() =>
    readCachedVidIqSeo(job.videoNumber)
  );
  const [fetchingTrends, setFetchingTrends] = useState(false);
  const [trendError, setTrendError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [selectedCommentId, setSelectedCommentId] =
    useState<FirstCommentOption["id"]>("question");
  const [publishingProvider, setPublishingProvider] =
    useState<SocialProvider | null>(null);
  const [publishMessage, setPublishMessage] = useState<string | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);

  const activeRequestVideoRef = useRef<number>(job.videoNumber);
  const abortControllerRef = useRef<AbortController | null>(null);

  const fetchVidIqTrends = useCallback(
    async (forceRefresh = false) => {
      if (!forceRefresh) {
        const cached = readCachedVidIqSeo(job.videoNumber);
        if (cached) {
          setLiveVidIq(cached);
          setTrendError(null);
          return;
        }
      }

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;
      activeRequestVideoRef.current = job.videoNumber;

      setFetchingTrends(true);
      setTrendError(null);

      try {
        const res = await fetch("/api/shorts/vidiq-seo", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            videoNumber: job.videoNumber,
            topic: job.topic,
            description: job.description,
            hookSummary: job.hookSummary,
            forceRefresh,
          }),
        });

        const payload = (await res.json()) as VidIqLiveSeoData & { error?: string };
        if (!res.ok) {
          throw new Error(payload?.error || "Could not fetch live VidIQ trends.");
        }

        if (activeRequestVideoRef.current === job.videoNumber) {
          writeCachedVidIqSeo(payload);
          setLiveVidIq(payload);
          setTrendError(null);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        if (activeRequestVideoRef.current === job.videoNumber) {
          setTrendError(
            err instanceof Error
              ? err.message
              : "Could not load live VidIQ trends."
          );
        }
      } finally {
        if (activeRequestVideoRef.current === job.videoNumber) {
          setFetchingTrends(false);
        }
      }
    },
    [job.videoNumber, job.topic, job.description, job.hookSummary]
  );

  useEffect(() => {
    activeRequestVideoRef.current = job.videoNumber;
    const cached = readCachedVidIqSeo(job.videoNumber);
    setLiveVidIq(cached);
    setTrendError(null);
    setPublishMessage(null);
    setPublishError(null);

    if (!cached) {
      fetchVidIqTrends(false);
    }

    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [job.videoNumber, fetchVidIqTrends]);

  const metadata = useMemo(
    () => generateVideoSocialMetadata(job, liveVidIq),
    [job, liveVidIq]
  );

  const activeFirstComment =
    metadata.firstComments.find((c) => c.id === selectedCommentId) ||
    metadata.firstComments[0];

  const handleCopy = async (key: string, text: string) => {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 2200);
    }
  };

  const isDownloading = downloadingKey === job.outputFilename;

  const handleTriggerDownload = () => {
    if (onDownloadMp4) {
      onDownloadMp4(job);
    } else if (job.mp4Url) {
      downloadVideoOrAsset(job.mp4Url, job.outputFilename).catch(() => {});
    }
  };

  const isLocalBlobVideo = Boolean(job.mp4Url?.startsWith("blob:"));
  const selectedFacebookPage = socialStatus.facebook.pages.find(
    (p) => p.id === socialStatus.facebook.selectedPageId
  );

  const handlePublish = async (provider: SocialProvider) => {
    if (!job.mp4Url) return;
    const isConnected =
      provider === "tiktok"
        ? socialStatus.tiktok.connected
        : socialStatus.facebook.connected;
    if (!isConnected) {
      openSocialModal();
      return;
    }
    if (isLocalBlobVideo) {
      setPublishMessage(null);
      setPublishError(
        "This video is stored in your browser Vault only. Download the MP4 to upload manually, or re-render it on the server for direct publishing."
      );
      return;
    }

    setPublishingProvider(provider);
    setPublishMessage(null);
    setPublishError(null);

    try {
      const endpoint =
        provider === "tiktok"
          ? "/api/social/publish/tiktok"
          : "/api/social/publish/facebook";
      const body =
        provider === "tiktok"
          ? {
              mp4Url: job.mp4Url,
              caption: metadata.description,
            }
          : {
              mp4Url: job.mp4Url,
              title: metadata.title,
              description: metadata.description,
              pageId: socialStatus.facebook.selectedPageId || undefined,
            };

      const res = await fetch(endpoint, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(
          json.error ||
            `Could not publish to ${provider === "tiktok" ? "TikTok" : "Facebook"}.`
        );
      }
      setPublishMessage(
        json.message ||
          (provider === "tiktok"
            ? "Sent to your TikTok inbox as a draft."
            : "Published to your Facebook Page.")
      );
    } catch (err) {
      setPublishError(
        err instanceof Error ? err.message : "Direct publish failed."
      );
    } finally {
      setPublishingProvider(null);
    }
  };

  return (
    <div className="border border-[#e3e4df] rounded-xl bg-white overflow-hidden divide-y divide-[#e3e4df]">
      {/* Header with Title, Live VidIQ Refresh & All-in-One Copy Action */}
      <div className="p-3.5 sm:p-4 bg-[#fafaf8] flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <Share2 className="w-4 h-4 text-[#15803d] shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xs sm:text-sm font-display font-semibold text-[#121316] leading-none">
                Publishing Info &amp; VidIQ Hashtags
              </h3>
              {fetchingTrends ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#15803d]">
                  <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                  <span>Fetching VidIQ trends...</span>
                </span>
              ) : metadata.isLiveVidIq ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#15803d]">
                  <TrendingUp className="w-3 h-3" aria-hidden="true" />
                  <span>VidIQ Trends Inserted</span>
                </span>
              ) : null}
            </div>
            <p className="text-[11px] text-[#6e737d] mt-0.5">
              High-search-volume titles, descriptions, VidIQ trending keywords, and hashtags for YouTube Shorts, TikTok &amp; Reels.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => fetchVidIqTrends(true)}
            disabled={fetchingTrends}
            title="Fetch latest VidIQ trending hashtags and search-optimized description"
            aria-label="Refresh live VidIQ trends"
            className="min-h-[34px] px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#e3e4df] bg-white hover:border-[#15803d] hover:bg-[#fafaf8] text-[#4a4e57] hover:text-[#121316] transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${fetchingTrends ? "animate-spin text-[#15803d]" : ""}`}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">Refresh Trends</span>
          </button>

          <button
            type="button"
            onClick={() => handleCopy("all", metadata.formattedUploadPack)}
            title="Copy optimized title, description, hashtags, and pinned comment together"
            className={`min-h-[34px] px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
              copiedKey === "all"
                ? "bg-[#ecfdf5] border-[#a7f3d0] text-[#15803d]"
                : "bg-white border-[#e3e4df] hover:border-[#15803d] text-[#121316] hover:bg-[#fafaf8]"
            }`}
          >
            {copiedKey === "all" ? (
              <>
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Copied All</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-[#15803d]" aria-hidden="true" />
                <span>Copy All for Upload</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Live Fetch Notice / Error */}
      {trendError && (
        <div
          role="status"
          className="px-3.5 py-2 bg-[#fffbeb] text-[11px] text-[#92400e] flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">
              Live VidIQ sync unavailable ({trendError}) — using curated SEO.
            </span>
          </div>
          <button
            type="button"
            onClick={() => fetchVidIqTrends(true)}
            className="text-[11px] font-semibold underline hover:text-[#78350f] shrink-0 cursor-pointer bg-transparent border-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Search Trend Insight Strip when available */}
      {metadata.searchInsight && (
        <div className="px-3.5 py-2 bg-[#f4fbf6] text-[11px] text-[#166534] flex items-center gap-2">
          <TrendingUp className="w-3.5 h-3.5 shrink-0 text-[#15803d]" aria-hidden="true" />
          <span className="leading-snug">{metadata.searchInsight}</span>
        </div>
      )}

      {/* Video Title Row */}
      <div className="p-3 sm:p-4 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#4a4e57]">
            Short Title ({metadata.title.length} chars)
          </span>
          <button
            type="button"
            onClick={() => handleCopy("title", metadata.title)}
            title="Copy high-CTR Shorts title"
            className={`min-h-[28px] px-2 py-0.5 text-xs font-medium rounded border transition-colors inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
              copiedKey === "title"
                ? "bg-[#ecfdf5] border-[#a7f3d0] text-[#15803d]"
                : "bg-white border-[#e3e4df] hover:bg-[#f1f2ef] text-[#4a4e57]"
            }`}
            aria-label="Copy Short Title"
          >
            {copiedKey === "title" ? (
              <>
                <Check className="w-3 h-3" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" aria-hidden="true" />
                <span>Copy Title</span>
              </>
            )}
          </button>
        </div>
        <div className="p-2.5 rounded-lg bg-[#fafaf8] border border-[#e3e4df] text-xs sm:text-sm font-semibold text-[#121316] select-all leading-snug">
          {metadata.title}
        </div>
      </div>

      {/* Description Block */}
      <div className="p-3 sm:p-4 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#4a4e57]">
            Search-Indexed Description
          </span>
          <button
            type="button"
            onClick={() => handleCopy("desc", metadata.description)}
            title="Copy keyword-rich description with hashtags"
            className={`min-h-[28px] px-2 py-0.5 text-xs font-medium rounded border transition-colors inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
              copiedKey === "desc"
                ? "bg-[#ecfdf5] border-[#a7f3d0] text-[#15803d]"
                : "bg-white border-[#e3e4df] hover:bg-[#f1f2ef] text-[#4a4e57]"
            }`}
            aria-label="Copy Description"
          >
            {copiedKey === "desc" ? (
              <>
                <Check className="w-3 h-3" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" aria-hidden="true" />
                <span>Copy Description</span>
              </>
            )}
          </button>
        </div>
        <div
          className={`p-2.5 rounded-lg bg-[#fafaf8] border border-[#e3e4df] text-xs text-[#33363d] select-all whitespace-pre-line leading-relaxed font-sans ${
            compact ? "max-h-28 overflow-y-auto" : "max-h-48 overflow-y-auto"
          }`}
        >
          {metadata.description}
        </div>
      </div>

      {/* First Comment Block (Pin After Publishing) */}
      {activeFirstComment && (
        <div className="p-3 sm:p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#4a4e57]">
              <MessageSquareText className="w-3.5 h-3.5 text-[#15803d]" aria-hidden="true" />
              <span>First Comment (Pin After Publishing)</span>
            </div>
            <button
              type="button"
              onClick={() => handleCopy("comment", activeFirstComment.text)}
              title="Copy pinned first comment to boost engagement"
              className={`min-h-[28px] px-2 py-0.5 text-xs font-medium rounded border transition-colors inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                copiedKey === "comment"
                  ? "bg-[#ecfdf5] border-[#a7f3d0] text-[#15803d]"
                  : "bg-white border-[#e3e4df] hover:bg-[#f1f2ef] text-[#4a4e57]"
              }`}
              aria-label="Copy First Comment"
            >
              {copiedKey === "comment" ? (
                <>
                  <Check className="w-3 h-3" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" aria-hidden="true" />
                  <span>Copy Comment</span>
                </>
              )}
            </button>
          </div>

          <div
            role="tablist"
            aria-label="First comment styles"
            className="grid grid-cols-3 gap-1 p-1 bg-[#f1f2ef] rounded-lg border border-[#e3e4df]"
          >
            {metadata.firstComments.map((opt) => {
              const active = opt.id === activeFirstComment.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedCommentId(opt.id)}
                  className={`min-h-[30px] px-2 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer truncate ${
                    active
                      ? "bg-white text-[#121316] shadow-xs"
                      : "text-[#6e737d] hover:text-[#121316]"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="p-2.5 rounded-lg bg-[#fafaf8] border border-[#e3e4df] text-xs text-[#33363d] select-all whitespace-pre-line leading-relaxed font-sans">
            {activeFirstComment.text}
          </div>
          {SERIES_CONNECTIONS[job.videoNumber] && (
            <p className="text-[11px] text-[#6e737d]">
              {SERIES_CONNECTIONS[job.videoNumber].seriesLabel} · Next linked Short:{" "}
              <span className="font-medium text-[#121316]">
                {SERIES_CONNECTIONS[job.videoNumber].nextTitle}
              </span>
            </p>
          )}
        </div>
      )}

      {/* Hashtags Strip */}
      <div className="p-3 sm:p-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#4a4e57]">
            <Hash className="w-3.5 h-3.5 text-[#15803d]" aria-hidden="true" />
            <span>Hashtags ({metadata.hashtags.length})</span>
          </div>
          <button
            type="button"
            onClick={() => handleCopy("tags", metadata.hashtagsString)}
            title="Copy top-searched hashtags for this Short"
            className={`min-h-[28px] px-2 py-0.5 text-xs font-medium rounded border transition-colors inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
              copiedKey === "tags"
                ? "bg-[#ecfdf5] border-[#a7f3d0] text-[#15803d]"
                : "bg-white border-[#e3e4df] hover:bg-[#f1f2ef] text-[#4a4e57]"
            }`}
            aria-label="Copy Hashtags"
          >
            {copiedKey === "tags" ? (
              <>
                <Check className="w-3 h-3" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" aria-hidden="true" />
                <span>Copy Hashtags</span>
              </>
            )}
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {metadata.hashtags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => handleCopy(`tag_${tag}`, tag)}
              className="text-xs px-2 py-1 rounded bg-[#fafaf8] hover:bg-[#f1f2ef] border border-[#e3e4df] text-[#121316] font-mono cursor-pointer transition-colors"
              title={`Click to copy ${tag}`}
            >
              {copiedKey === `tag_${tag}` ? `${tag} ✓` : tag}
            </button>
          ))}
        </div>
      </div>

      {/* VidIQ Trending Search Keywords */}
      {metadata.trendingKeywords.length > 0 && (
        <div className="p-3 sm:p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#4a4e57]">
              <Tag className="w-3.5 h-3.5 text-[#15803d]" aria-hidden="true" />
              <span>VidIQ Search Keywords ({metadata.trendingKeywords.length})</span>
            </div>
            <button
              type="button"
              onClick={() =>
                handleCopy("keywords", metadata.trendingKeywords.join(", "))
              }
              title="Copy comma-separated VidIQ keywords for YouTube & TikTok tags"
              className={`min-h-[28px] px-2 py-0.5 text-xs font-medium rounded border transition-colors inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                copiedKey === "keywords"
                  ? "bg-[#ecfdf5] border-[#a7f3d0] text-[#15803d]"
                  : "bg-white border-[#e3e4df] hover:bg-[#f1f2ef] text-[#4a4e57]"
              }`}
              aria-label="Copy VidIQ Keywords"
            >
              {copiedKey === "keywords" ? (
                <>
                  <Check className="w-3 h-3" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" aria-hidden="true" />
                  <span>Copy Keywords</span>
                </>
              )}
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {metadata.trendingKeywords.map((kw) => (
              <button
                key={kw}
                type="button"
                onClick={() => handleCopy(`kw_${kw}`, kw)}
                className="text-[11px] px-2 py-1 rounded bg-[#fafaf8] hover:bg-[#f1f2ef] border border-[#e3e4df] text-[#33363d] cursor-pointer transition-colors"
                title={`Click to copy keyword "${kw}"`}
              >
                {copiedKey === `kw_${kw}` ? `${kw} ✓` : kw}
              </button>
            ))}
          </div>

          {metadata.sources.length > 0 && (
            <div className="pt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#6e737d]">
              <span className="font-medium text-[#4a4e57]">Trend sources:</span>
              {metadata.sources.map((src) => (
                <a
                  key={src.url}
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#15803d] hover:underline max-w-[200px] truncate"
                  title={src.title}
                >
                  <span className="truncate">{src.title}</span>
                  <ExternalLink className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                </a>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Direct Video Download Alone Callout & Connected Account Publishing */}
      {job.mp4Url && (
        <>
          <div className="p-3.5 sm:p-4 bg-[#f8faf7] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#15803d]">
                <FileVideo className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Download Video Alone (Single MP4 File)</span>
              </div>
              <p className="text-[11px] text-[#6e737d] font-mono truncate">
                {job.outputFilename} · {formatBytes(job.fileSizeBytes)} · No ZIP packaging
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <StudioButton
                variant="accent"
                size="sm"
                loading={isDownloading}
                icon={<Download className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={handleTriggerDownload}
              >
                Download MP4 Alone
              </StudioButton>

              {job.mp4Url.startsWith("blob:") ? (
                <a
                  href={job.mp4Url}
                  download={job.outputFilename}
                  className="text-xs font-medium text-[#4a4e57] hover:text-[#121316] underline px-1 py-1"
                  title="Save file directly to your phone downloads folder"
                >
                  Save to Phone
                </a>
              ) : (
                <button
                  type="button"
                  onClick={handleTriggerDownload}
                  className="text-xs font-medium text-[#4a4e57] hover:text-[#121316] underline px-1 py-1 cursor-pointer bg-transparent border-0"
                  title="Save file directly to your phone downloads folder"
                >
                  Save to Phone
                </button>
              )}
            </div>
          </div>

          <div className="p-3.5 sm:p-4 bg-white space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#121316]">
                  <Send className="w-3.5 h-3.5 text-[#15803d]" aria-hidden="true" />
                  <span>Publish to Connected Accounts</span>
                </div>
                <p className="text-[11px] text-[#6e737d]">
                  Uses only the TikTok and Facebook accounts connected in your own browser session.
                </p>
              </div>
              <button
                type="button"
                onClick={openSocialModal}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#15803d] hover:underline cursor-pointer bg-transparent border-0"
              >
                <Link2 className="w-3 h-3" aria-hidden="true" />
                <span>Manage Accounts</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <StudioButton
                variant={socialStatus.tiktok.connected ? "primary" : "secondary"}
                size="sm"
                loading={publishingProvider === "tiktok"}
                disabled={publishingProvider !== null || (socialStatus.tiktok.connected && isLocalBlobVideo)}
                icon={<Send className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={() => handlePublish("tiktok")}
              >
                {socialStatus.tiktok.connected
                  ? "Send to TikTok Draft"
                  : "Connect TikTok"}
              </StudioButton>

              <StudioButton
                variant={socialStatus.facebook.connected ? "primary" : "secondary"}
                size="sm"
                loading={publishingProvider === "facebook"}
                disabled={publishingProvider !== null || (socialStatus.facebook.connected && isLocalBlobVideo)}
                icon={<Send className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={() => handlePublish("facebook")}
              >
                {socialStatus.facebook.connected
                  ? selectedFacebookPage
                    ? `Post to ${selectedFacebookPage.name}`
                    : "Post to Facebook Page"
                  : "Connect Facebook"}
              </StudioButton>
            </div>

            {isLocalBlobVideo && (socialStatus.tiktok.connected || socialStatus.facebook.connected) && (
              <p className="text-[11px] text-[#92400e] bg-[#fffbeb] border border-[#fde68a] rounded-lg px-2.5 py-1.5">
                This video is saved in your browser Vault only. Download the MP4 to upload manually, or re-render it on the server for direct posting.
              </p>
            )}

            {publishMessage && (
              <div
                role="status"
                className="flex items-start gap-1.5 text-[11px] text-[#166534] bg-[#f4fbf6] border border-[#bbf7d0] rounded-lg px-2.5 py-2"
              >
                <Check className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{publishMessage}</span>
              </div>
            )}

            {publishError && (
              <div
                role="alert"
                className="flex items-start gap-1.5 text-[11px] text-[#991b1b] bg-[#fef2f2] border border-[#fecaca] rounded-lg px-2.5 py-2"
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{publishError}</span>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}


