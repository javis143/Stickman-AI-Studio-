import {
  Check,
  Copy,
  Download,
  FileVideo,
  Hash,
  MessageSquareText,
  Share2,
  Sparkles,
} from "lucide-react";
import { useMemo, useState } from "react";
import type { ShortsVideoJob } from "../types/studio";
import { downloadVideoOrAsset, getDownloadUrl } from "../utils/download";
import {
  copyToClipboard,
  generateVideoSocialMetadata,
  type FirstCommentOption,
} from "../utils/shortsSocialMetadata";
import { formatBytes } from "./ShortsDetailPanel";
import { StudioButton } from "./ui/StudioPrimitives";

interface ShortsSocialMetadataCardProps {
  job: ShortsVideoJob;
  compact?: boolean;
  onDownloadMp4?: (job: ShortsVideoJob) => void;
  downloadingKey?: string | null;
}

export function ShortsSocialMetadataCard({
  job,
  compact = false,
  onDownloadMp4,
  downloadingKey,
}: ShortsSocialMetadataCardProps) {
  const metadata = useMemo(() => generateVideoSocialMetadata(job), [job]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [selectedCommentId, setSelectedCommentId] =
    useState<FirstCommentOption["id"]>("question");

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

  return (
    <div className="border border-[#e3e4df] rounded-xl bg-white overflow-hidden divide-y divide-[#e3e4df]">
      {/* Header with Title & All-in-One Copy Action */}
      <div className="p-3.5 sm:p-4 bg-[#fafaf8] flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <Share2 className="w-4 h-4 text-[#15803d] shrink-0" aria-hidden="true" />
          <div>
            <h3 className="text-xs sm:text-sm font-display font-semibold text-[#121316] leading-none">
              Publishing Info &amp; Hashtags
            </h3>
            <p className="text-[11px] text-[#6e737d] mt-0.5">
              Copy-ready title, description, first comments, and hashtags for YouTube Shorts, TikTok &amp; Reels.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => handleCopy("all", metadata.formattedUploadPack)}
          className={`min-h-[34px] px-3 py-1.5 text-xs font-semibold rounded-lg border transition-all cursor-pointer inline-flex items-center gap-1.5 shrink-0 ${
            copiedKey === "all"
              ? "bg-[#ecfdf5] border-[#a7f3d0] text-[#15803d]"
              : "bg-white border-[#e3e4df] hover:border-[#15803d] text-[#121316] hover:bg-[#fafaf8]"
          }`}
        >
          {copiedKey === "all" ? (
            <>
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Copied All!</span>
            </>
          ) : (
            <>
              <Sparkles className="w-3.5 h-3.5 text-[#15803d]" aria-hidden="true" />
              <span>Copy All for Upload</span>
            </>
          )}
        </button>
      </div>

      {/* Video Title Row */}
      <div className="p-3 sm:p-4 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-[#6e737d] uppercase tracking-wider">
            Short Title
          </span>
          <button
            type="button"
            onClick={() => handleCopy("title", metadata.title)}
            className={`min-h-[28px] px-2 py-0.5 text-xs font-medium rounded border transition-colors inline-flex items-center gap-1 cursor-pointer ${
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
          <span className="text-[11px] font-semibold text-[#6e737d] uppercase tracking-wider">
            Description
          </span>
          <button
            type="button"
            onClick={() => handleCopy("desc", metadata.description)}
            className={`min-h-[28px] px-2 py-0.5 text-xs font-medium rounded border transition-colors inline-flex items-center gap-1 cursor-pointer ${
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
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#6e737d] uppercase tracking-wider">
              <MessageSquareText className="w-3.5 h-3.5 text-[#15803d]" aria-hidden="true" />
              <span>First Comment (Pin After Publishing)</span>
            </div>
            <button
              type="button"
              onClick={() => handleCopy("comment", activeFirstComment.text)}
              className={`min-h-[28px] px-2 py-0.5 text-xs font-medium rounded border transition-colors inline-flex items-center gap-1 cursor-pointer ${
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
        </div>
      )}

      {/* Hashtags Strip */}
      <div className="p-3 sm:p-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#6e737d] uppercase tracking-wider">
            <Hash className="w-3 h-3 text-[#15803d]" aria-hidden="true" />
            <span>Hashtags ({metadata.hashtags.length})</span>
          </div>
          <button
            type="button"
            onClick={() => handleCopy("tags", metadata.hashtagsString)}
            className={`min-h-[28px] px-2 py-0.5 text-xs font-medium rounded border transition-colors inline-flex items-center gap-1 cursor-pointer ${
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
              {tag}
            </button>
          ))}
        </div>
      </div>

      {/* Direct Video Download Alone Callout */}
      {job.mp4Url && (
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

            {job.mp4Url.startsWith("/storage/") ? (
              <a
                href={getDownloadUrl(job.mp4Url, job.outputFilename)}
                download={job.outputFilename}
                target="_blank"
                rel="noopener noreferrer"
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
      )}
    </div>
  );
}

