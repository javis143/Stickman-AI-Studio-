import {
  ChevronLeft,
  ChevronRight,
  Download,
  Play,
  RotateCcw,
  ShieldCheck,
  X,
} from "lucide-react";
import { useEffect } from "react";
import type { ShortsScheduleConfig, ShortsVideoJob } from "../types/studio";
import { formatBytes } from "./ShortsDetailPanel";
import { ShortsPreviewPlayer } from "./ShortsPreviewPlayer";
import { ShortsSocialMetadataCard } from "./ShortsSocialMetadataCard";
import { ShortsStatusIndicator, StudioButton } from "./ui/StudioPrimitives";

interface ShortsPreviewModalProps {
  open: boolean;
  jobs: ShortsVideoJob[];
  currentVideoNumber: number;
  onlyRendered: boolean;
  schedule: ShortsScheduleConfig;
  activeJobNumber: number | null;
  mutating: boolean;
  downloadingKey: string | null;
  onSelectVideo: (videoNumber: number) => void;
  onToggleOnlyRendered: (next: boolean) => void;
  onRequestGenerate: (job: ShortsVideoJob) => void;
  onApprove: (videoNumber: number, enableSchedule: boolean) => void;
  onDownloadMp4: (job: ShortsVideoJob) => void;
  onRestoreMp4?: (videoNumber: number) => void;
  readyDownload?: {
    filename: string;
    blobUrl: string;
    directUrl: string | null;
  } | null;
  onClose: () => void;
}

export function ShortsPreviewModal({
  open,
  jobs,
  currentVideoNumber,
  onlyRendered,
  schedule,
  activeJobNumber,
  mutating,
  downloadingKey,
  onSelectVideo,
  onToggleOnlyRendered,
  onRequestGenerate,
  onApprove,
  onDownloadMp4,
  onRestoreMp4,
  readyDownload,
  onClose,
}: ShortsPreviewModalProps) {
  const renderedJobs = jobs.filter((j) => Boolean(j.mp4Url));
  const pool =
    onlyRendered && renderedJobs.length > 0 ? renderedJobs : jobs;
  const currentIdx = Math.max(
    0,
    pool.findIndex((j) => j.videoNumber === currentVideoNumber)
  );
  const currentJob = pool[currentIdx] || jobs[0];

  useEffect(() => {
    if (!open || !currentJob) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "ArrowLeft") {
        if (currentIdx > 0) {
          onSelectVideo(pool[currentIdx - 1].videoNumber);
        }
      } else if (e.key === "ArrowRight") {
        if (currentIdx < pool.length - 1) {
          onSelectVideo(pool[currentIdx + 1].videoNumber);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, currentIdx, pool, onSelectVideo, onClose, currentJob]);

  if (!open || !currentJob) return null;

  const isActiveNow = activeJobNumber === currentJob.videoNumber;
  const isBusy = activeJobNumber !== null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-2 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`Preview Video #${currentJob.videoNumber}: ${currentJob.topic}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[95vh] bg-[#f7f7f5] rounded-2xl border border-[#e3e4df] shadow-2xl flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header Bar */}
        <div className="p-3.5 sm:p-4 border-b border-[#e3e4df] bg-white flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0 flex items-center gap-3">
            <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-[#f1f2ef] text-[#121316]">
              #{String(currentJob.videoNumber).padStart(2, "0")} / 60
            </span>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-display font-semibold text-[#121316] truncate">
                {currentJob.topic}
              </h2>
              <div className="text-[11px] text-[#6e737d] font-mono tabular-nums flex items-center gap-2">
                <span>Day {currentJob.day} · Slot {currentJob.slotOfDay}</span>
                <span aria-hidden="true">·</span>
                <ShortsStatusIndicator
                  status={currentJob.status}
                  isActiveNow={isActiveNow}
                  compact
                />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {renderedJobs.length > 0 && (
              <div className="hidden sm:inline-flex items-center gap-1 mr-2 p-0.5 rounded-lg bg-[#f1f2ef] text-xs font-medium text-[#6e737d]">
                <button
                  type="button"
                  onClick={() => onToggleOnlyRendered(true)}
                  className={`px-2 py-1 rounded-md transition-colors cursor-pointer ${
                    onlyRendered
                      ? "bg-white text-[#121316] shadow-xs"
                      : "hover:text-[#121316]"
                  }`}
                >
                  Rendered ({renderedJobs.length})
                </button>
                <button
                  type="button"
                  onClick={() => onToggleOnlyRendered(false)}
                  className={`px-2 py-1 rounded-md transition-colors cursor-pointer ${
                    !onlyRendered
                      ? "bg-white text-[#121316] shadow-xs"
                      : "hover:text-[#121316]"
                  }`}
                >
                  All 60
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg hover:bg-[#f1f2ef] text-[#6e737d] hover:text-[#121316] cursor-pointer"
              aria-label="Close Preview"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Carousel Prev / Next Controls */}
        <div className="px-4 py-2 border-b border-[#e3e4df] bg-[#fafaf8] flex items-center justify-between gap-2 text-xs font-mono text-[#6e737d] shrink-0">
          <span>
            {currentIdx + 1} of {pool.length} ({onlyRendered ? "Rendered MP4s" : "All 60 Shorts"})
          </span>
          <div className="inline-flex items-center gap-1.5">
            <StudioButton
              variant="secondary"
              size="sm"
              disabled={currentIdx === 0}
              icon={<ChevronLeft className="w-4 h-4" aria-hidden="true" />}
              onClick={() =>
                currentIdx > 0 &&
                onSelectVideo(pool[currentIdx - 1].videoNumber)
              }
            >
              Prev
            </StudioButton>
            <StudioButton
              variant="secondary"
              size="sm"
              disabled={currentIdx >= pool.length - 1}
              onClick={() =>
                currentIdx < pool.length - 1 &&
                onSelectVideo(pool[currentIdx + 1].videoNumber)
              }
            >
              <span>Next</span>
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </StudioButton>
          </div>
        </div>

        {/* Center Preview Viewport + Social Metadata (Side-by-side on desktop, stacked on mobile) */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1">
          <div className="max-w-4xl mx-auto grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
            {/* Left: 9:16 Preview Player */}
            <div className="md:col-span-5 flex flex-col items-center justify-start gap-3">
              <div className="w-full max-w-[280px] sm:max-w-[320px]">
                <ShortsPreviewPlayer
                  job={currentJob}
                  maxWidthClass="max-w-full"
                  autoPlayDraft
                />
              </div>

              {currentJob.mp4Url && (
                <div className="w-full text-center space-y-1 pt-1">
                  <button
                    type="button"
                    disabled={downloadingKey === currentJob.outputFilename}
                    onClick={() => onDownloadMp4(currentJob)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#15803d] hover:underline cursor-pointer bg-transparent border-0"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Download this video file alone (.mp4)</span>
                  </button>
                  <p className="text-[11px] text-[#6e737d]">
                    Single MP4 file · No ZIP archive
                  </p>
                </div>
              )}
            </div>

            {/* Right: Social & Publishing Copy Card (Title, Description, Hashtags) */}
            <div className="md:col-span-7 space-y-4">
              <ShortsSocialMetadataCard
                job={currentJob}
                onDownloadMp4={onDownloadMp4}
                downloadingKey={downloadingKey}
              />
            </div>
          </div>
        </div>

        {/* Bottom Review & Download Action Bar */}
        <div className="px-4 py-3 border-t border-[#e3e4df] bg-white flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          {currentJob.mp4Url ? (
            <>
              <div className="text-xs font-mono tabular-nums text-[#6e737d]">
                {currentJob.outputFilename} · {currentJob.durationSec?.toFixed(1)}s ·{" "}
                {currentJob.width || 1080}×{currentJob.height || 1920} ·{" "}
                {formatBytes(currentJob.fileSizeBytes)}
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
                {currentJob.status === "ready_to_download" && (
                  <StudioButton
                    variant="secondary"
                    size="md"
                    disabled={mutating}
                    icon={
                      <ShieldCheck
                        className="w-4 h-4 text-[#15803d]"
                        aria-hidden="true"
                      />
                    }
                    onClick={() =>
                      onApprove(
                        currentJob.videoNumber,
                        currentJob.videoNumber === 1 && !schedule.prototypeApproved
                      )
                    }
                  >
                    Approve
                  </StudioButton>
                )}

                <StudioButton
                  variant="accent"
                  size="md"
                  className="flex-1 sm:flex-none"
                  loading={downloadingKey === currentJob.outputFilename}
                  icon={<Download className="w-4 h-4" aria-hidden="true" />}
                  onClick={() => onDownloadMp4(currentJob)}
                >
                  Download Video Alone (MP4)
                </StudioButton>

                {readyDownload &&
                  readyDownload.filename === currentJob.outputFilename && (
                    <>
                      <a
                        href={readyDownload.blobUrl}
                        download={readyDownload.filename}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#ecfdf5] border border-[#15803d] text-[#15803d] text-xs font-semibold hover:bg-[#dcfce7]"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Save MP4 Now</span>
                      </a>
                      {readyDownload.directUrl && (
                        <a
                          href={readyDownload.directUrl}
                          download={readyDownload.filename}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-[#e3e4df] bg-white text-[#121316] text-xs font-medium hover:bg-[#f1f2ef]"
                        >
                          Direct Link
                        </a>
                      )}
                    </>
                  )}
              </div>
            </>
          ) : currentJob.status === "ready_to_download" ||
            currentJob.status === "approved" ? (
            <>
              <div className="text-xs text-[#15803d] font-medium">
                Saved in Cloud Library ({currentJob.status === "approved" ? "Approved & Locked" : "Generated"}).
              </div>
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
                {onRestoreMp4 && currentJob.scenes.length >= 3 && (
                  <StudioButton
                    variant="primary"
                    size="md"
                    disabled={mutating || isBusy}
                    loading={isActiveNow}
                    icon={<RotateCcw className="w-4 h-4" aria-hidden="true" />}
                    onClick={() => onRestoreMp4(currentJob.videoNumber)}
                  >
                    Restore MP4 from Saved Script
                  </StudioButton>
                )}
                {currentJob.status !== "approved" && (
                  <StudioButton
                    variant="secondary"
                    size="md"
                    disabled={mutating || isBusy}
                    loading={isActiveNow}
                    icon={<RotateCcw className="w-4 h-4" aria-hidden="true" />}
                    onClick={() => onRequestGenerate(currentJob)}
                  >
                    Regenerate New MP4
                  </StudioButton>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="text-xs text-[#6e737d]">
                Previewing live animated draft. Render this Short to create the downloadable MP4 with voiceover.
              </div>
              <StudioButton
                variant="primary"
                size="md"
                className="w-full sm:w-auto"
                disabled={mutating || isBusy}
                loading={isActiveNow}
                icon={
                  currentJob.status === "failed" ? (
                    <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Play className="w-4 h-4" aria-hidden="true" />
                  )
                }
                onClick={() => onRequestGenerate(currentJob)}
              >
                {currentJob.status === "failed"
                  ? `Retry Video #${String(currentJob.videoNumber).padStart(2, "0")}`
                  : `Generate Video #${String(currentJob.videoNumber).padStart(2, "0")} MP4`}
              </StudioButton>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
