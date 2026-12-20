import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Film,
  Play,
  RotateCcw,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { ShortsScheduleConfig, ShortsVideoJob } from "../types/studio";
import { ShortsPreviewPlayer } from "./ShortsPreviewPlayer";
import {
  ShortsStatusIndicator,
  StudioButton,
  WorkflowStepper,
} from "./ui/StudioPrimitives";
import { ShortsSocialMetadataCard } from "./ShortsSocialMetadataCard";

type DetailTab = "metadata" | "scenes" | "qa" | "specs";

interface ShortsDetailPanelProps {
  job: ShortsVideoJob;
  schedule: ShortsScheduleConfig;
  activeJobNumber: number | null;
  mutating: boolean;
  downloadingKey: string | null;
  onRequestGenerate: (job: ShortsVideoJob) => void;
  onApprove: (videoNumber: number, enableSchedule: boolean) => void;
  onDownloadMp4: (job: ShortsVideoJob) => void;
  onRestoreMp4?: (videoNumber: number) => void;
  onChangeTargetDuration?: (
    videoNumber: number,
    targetDurationSec: number | "auto"
  ) => void;
  onExpandToLongVideo?: (job: ShortsVideoJob) => void;
  onOpenTheater?: (videoNumber: number, onlyRendered?: boolean) => void;
  onCloseMobile?: () => void;
}

export function formatBytes(bytes: number | null): string {
  if (!bytes || bytes <= 0) return "—";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ShortsDetailPanel({
  job,
  schedule,
  activeJobNumber,
  mutating,
  downloadingKey,
  onRequestGenerate,
  onApprove,
  onDownloadMp4,
  onRestoreMp4,
  onChangeTargetDuration,
  onExpandToLongVideo,
  onOpenTheater,
  onCloseMobile,
}: ShortsDetailPanelProps) {
  const [detailTab, setDetailTab] = useState<DetailTab>("metadata");
  const isActiveNow = activeJobNumber === job.videoNumber;
  const isBusy = activeJobNumber !== null;
  const slotTime = job.slotOfDay === 1 ? schedule.slot1Time : schedule.slot2Time;
  const qaPassCount = job.qaChecks.filter((q) => q.passed).length;

  const companionName =
    job.companionName || (job.videoNumber % 2 === 0 ? "Maya" : "Alex");
  const companionVoice =
    job.companionId === "char-maya" || companionName === "Maya"
      ? "Kore"
      : "Fenrir";
  const targetDuration = job.targetDurationSec || 45;
  const [customSecInput, setCustomSecInput] = useState<string>(String(targetDuration));

  useEffect(() => {
    setCustomSecInput(String(job.targetDurationSec || 45));
  }, [job.videoNumber, job.targetDurationSec]);

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="px-4 sm:px-5 py-4 border-b border-[#e3e4df] flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono tabular-nums text-[#6e737d]">
            <span className="font-semibold text-[#121316]">
              #{String(job.videoNumber).padStart(2, "0")}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Day {job.day} Slot {job.slotOfDay} ({slotTime})
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-[#121316]">
              Javi (Puck) + {companionName} ({companionVoice})
            </span>
            <span aria-hidden="true">·</span>
            <span>{targetDuration}s target</span>
          </div>
          <h2 className="text-base sm:text-lg font-display font-bold text-[#121316] leading-snug">
            {job.topic}
          </h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <ShortsStatusIndicator status={job.status} isActiveNow={isActiveNow} />
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close video details"
              className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg border border-[#e3e4df] bg-white hover:bg-[#f1f2ef] text-[#4a4e57] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="p-4 sm:p-5 space-y-5 overflow-y-auto studio-scroll flex-1">
        {/* 6-Stage Production Pipeline */}
        <WorkflowStepper
          status={job.status}
          isActiveNow={isActiveNow}
          hasScenes={job.scenes.length > 0}
          hasMp4={Boolean(job.mp4Url)}
          qaPassed={job.qaPassed}
        />

        {/* Top Video Length Selector (30s–10m) + Custom Input + Long Video Launcher */}
        {(onChangeTargetDuration || onExpandToLongVideo) && (
          <div className="rounded-lg border border-[#e3e4df] bg-[#fafaf8] p-2.5 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {onChangeTargetDuration && job.status !== "approved" ? (
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 text-[#4a4e57]">
                    <span className="font-semibold text-[#121316]">Video Length:</span>
                    <select
                      value={targetDuration}
                      disabled={mutating || isBusy}
                      onChange={(e) => {
                        const val = e.target.value;
                        onChangeTargetDuration(
                          job.videoNumber,
                          val === "auto" ? "auto" : Number(val)
                        );
                      }}
                      title="Choose target video length (30s up to 10 min)"
                      className="min-h-[32px] px-2 py-1 text-xs font-mono font-semibold text-[#121316] bg-white border border-[#e3e4df] rounded-md cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#15803d]"
                    >
                      {![30, 45, 60, 90, 120, 180, 300, 480, 600].includes(
                        targetDuration
                      ) && (
                        <option value={targetDuration}>
                          {targetDuration}s (Custom)
                        </option>
                      )}
                      <option value="auto">Auto (32–46s)</option>
                      <option value={30}>30s (Quick Short)</option>
                      <option value={45}>45s (Standard Short)</option>
                      <option value={60}>60s (1 min Short)</option>
                      <option value={90}>90s (1.5 min Extended)</option>
                      <option value={120}>120s (2 min Deep Short)</option>
                      <option value={180}>180s (3 min Reel / Short)</option>
                      <option value={300}>300s (5 min Explainer)</option>
                      <option value={480}>480s (8 min Deep-Dive)</option>
                      <option value={600}>600s (10 min Full Guide)</option>
                    </select>
                  </label>

                  <form
                    className="inline-flex items-center gap-1"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const num = Math.max(
                        30,
                        Math.min(600, Math.round(Number(customSecInput) || 45))
                      );
                      setCustomSecInput(String(num));
                      onChangeTargetDuration(job.videoNumber, num);
                    }}
                  >
                    <input
                      type="number"
                      min={30}
                      max={600}
                      step={5}
                      disabled={mutating || isBusy}
                      value={customSecInput}
                      onChange={(e) => setCustomSecInput(e.target.value)}
                      aria-label="Custom duration in seconds (30 to 600)"
                      title="Enter any exact duration in seconds (30–600s)"
                      className="w-16 min-h-[32px] px-2 py-1 text-xs font-mono font-semibold text-[#121316] bg-white border border-[#e3e4df] rounded-md focus:outline-none focus:ring-2 focus:ring-[#15803d]"
                    />
                    <span className="text-[11px] font-mono text-[#6e737d]">s</span>
                    <button
                      type="submit"
                      disabled={mutating || isBusy}
                      className="min-h-[32px] px-2 py-1 text-xs font-semibold text-[#121316] bg-white hover:bg-[#f1f2ef] disabled:text-[#9ca0a8] border border-[#e3e4df] rounded-md cursor-pointer"
                    >
                      Set
                    </button>
                  </form>
                </div>
              ) : (
                <span className="text-xs font-mono text-[#6e737d]">
                  Target Length: <strong className="text-[#121316]">{targetDuration}s</strong>{" "}
                  (Approved &amp; Locked)
                </span>
              )}

              {onExpandToLongVideo && (
                <StudioButton
                  variant="secondary"
                  size="sm"
                  icon={<Film className="w-3.5 h-3.5 text-[#15803d]" aria-hidden="true" />}
                  onClick={() => onExpandToLongVideo(job)}
                  title="Turn this topic into a 5–30 minute chaptered horizontal/vertical YouTube project"
                >
                  Make 5–30m Long Video
                </StudioButton>
              )}
            </div>
          </div>
        )}

        {/* Error Alert if Failed */}
        {job.lastError && (
          <div
            role="alert"
            className="rounded-lg border border-[#fecaca] bg-[#fef2f2] p-3 text-xs text-[#991b1b] space-y-2"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span className="leading-relaxed">{job.lastError}</span>
            </div>
            <div className="flex justify-end">
              <StudioButton
                variant="danger"
                size="sm"
                disabled={mutating || isBusy}
                loading={isActiveNow}
                icon={<RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={() => onRequestGenerate(job)}
              >
                Retry Without Duplicating
              </StudioButton>
            </div>
          </div>
        )}

        {/* Unified 9:16 Video Preview (MP4 when rendered, Live Canvas Storyboard before render) */}
        <div className="space-y-3">
          <ShortsPreviewPlayer
            job={job}
            maxWidthClass="max-w-[240px] sm:max-w-[260px]"
            onExpandPreview={
              onOpenTheater
                ? () => onOpenTheater(job.videoNumber, Boolean(job.mp4Url))
                : undefined
            }
          />

          {job.mp4Url ? (
            <>
              {/* Compact Spec Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-[#e3e4df] border border-[#e3e4df] rounded-lg overflow-hidden text-xs font-mono tabular-nums">
                <div className="bg-white px-2.5 py-2">
                  <div className="text-[11px] font-sans text-[#6e737d]">Resolution</div>
                  <div className="font-semibold text-[#121316]">
                    {job.width || 1080}×{job.height || 1920}
                  </div>
                </div>
                <div className="bg-white px-2.5 py-2">
                  <div className="text-[11px] font-sans text-[#6e737d]">Duration</div>
                  <div className="font-semibold text-[#121316]">
                    {job.durationSec ? `${job.durationSec.toFixed(1)}s` : "—"}
                  </div>
                </div>
                <div className="bg-white px-2.5 py-2">
                  <div className="text-[11px] font-sans text-[#6e737d]">Codecs</div>
                  <div className="font-semibold text-[#121316]">
                    {job.videoCodec?.toUpperCase() || "H264"}/
                    {job.audioCodec?.toUpperCase() || "AAC"}
                  </div>
                </div>
                <div className="bg-white px-2.5 py-2">
                  <div className="text-[11px] font-sans text-[#6e737d]">File Size</div>
                  <div className="font-semibold text-[#121316]">
                    {formatBytes(job.fileSizeBytes)}
                  </div>
                </div>
              </div>

              {/* Primary Download & Approval Controls Adjacent to Video */}
              <div className="space-y-2">
                <div className="flex flex-col sm:flex-row gap-2">
                  <StudioButton
                    variant="accent"
                    size="lg"
                    className="flex-1"
                    loading={downloadingKey === job.outputFilename}
                    icon={<Download className="w-4 h-4" aria-hidden="true" />}
                    onClick={() => onDownloadMp4(job)}
                  >
                    Download MP4
                  </StudioButton>

                  {job.status === "ready_to_download" && (
                    <StudioButton
                      variant="secondary"
                      size="lg"
                      disabled={mutating}
                      icon={
                        <ShieldCheck
                          className="w-4 h-4 text-[#15803d]"
                          aria-hidden="true"
                        />
                      }
                      onClick={() =>
                        onApprove(
                          job.videoNumber,
                          job.videoNumber === 1 && !schedule.prototypeApproved
                        )
                      }
                    >
                      {job.videoNumber === 1 && !schedule.prototypeApproved
                        ? "Approve & Start Schedule"
                        : "Approve"}
                    </StudioButton>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6e737d] pt-0.5">
                  <div className="flex items-center gap-2 truncate">
                    <span className="font-mono text-[#121316] font-semibold truncate">
                      {job.outputFilename}
                    </span>
                    <span aria-hidden="true">·</span>
                    {job.mp4Url.startsWith("blob:") ? (
                      <a
                        href={job.mp4Url}
                        download={job.outputFilename}
                        className="font-medium text-[#15803d] hover:underline"
                      >
                        Save .mp4 file
                      </a>
                    ) : (
                      <button
                        type="button"
                        disabled={downloadingKey === job.outputFilename}
                        onClick={() => onDownloadMp4(job)}
                        className="font-medium text-[#15803d] hover:underline cursor-pointer bg-transparent border-0 p-0"
                      >
                        Save .mp4 file
                      </button>
                    )}
                  </div>
                  {job.status === "approved" ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-[#15803d]">
                      <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Approved &amp; Saved (Locked)</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={mutating || isBusy}
                      onClick={() => onRequestGenerate(job)}
                      className="font-semibold text-[#4a4e57] hover:text-[#121316] disabled:text-[#9ca0a8] cursor-pointer"
                    >
                      {isActiveNow ? "Rendering..." : "Regenerate video"}
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-[#6e737d] leading-relaxed">
                  {job.vaultSaved
                    ? "Saved in this browser's Video Vault for instant offline replay & single-file MP4 download across sessions."
                    : `Direct single video download: saves ${job.outputFilename} alone directly into your phone's Downloads folder. No ZIP archive.`}
                </p>
              </div>
            </>
          ) : job.status === "ready_to_download" || job.status === "approved" ? (
            <div className="border border-[#bbf7d0] rounded-xl p-3.5 bg-[#f0fdf4] space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#15803d]">
                <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {job.status === "approved"
                    ? "Already Generated & Approved in Cloud"
                    : "Already Generated & Saved in Cloud"}
                </span>
              </div>
              <p className="text-xs text-[#166534] leading-relaxed">
                Your script, scenes, publishing copy, and quality audit are preserved in the cloud so this video won&apos;t be regenerated automatically. The MP4 binary is stored on the browser where it was rendered; if you need the MP4 file on this browser, you can explicitly re-render it.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {onOpenTheater && (
                  <StudioButton
                    variant="secondary"
                    size="md"
                    icon={<Eye className="w-4 h-4" aria-hidden="true" />}
                    onClick={() => onOpenTheater(job.videoNumber, false)}
                  >
                    Theater View
                  </StudioButton>
                )}
                {onRestoreMp4 && job.scenes.length >= 3 && (
                  <StudioButton
                    variant="primary"
                    size="md"
                    disabled={mutating || isBusy}
                    loading={isActiveNow}
                    icon={<RotateCcw className="w-4 h-4" aria-hidden="true" />}
                    onClick={() => onRestoreMp4(job.videoNumber)}
                  >
                    Restore MP4 from Saved Script
                  </StudioButton>
                )}
                {job.status !== "approved" && (
                  <StudioButton
                    variant="secondary"
                    size="md"
                    disabled={mutating || isBusy}
                    loading={isActiveNow}
                    icon={<RotateCcw className="w-4 h-4" aria-hidden="true" />}
                    onClick={() => onRequestGenerate(job)}
                  >
                    Regenerate New Script &amp; MP4
                  </StudioButton>
                )}
              </div>
            </div>
          ) : (
            <div className="border border-[#e3e4df] rounded-xl p-3.5 bg-[#fafaf8] space-y-2.5">
              <p className="text-xs text-[#4a4e57] leading-relaxed">
                {job.description}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <StudioButton
                  variant="primary"
                  size="md"
                  className="flex-1"
                  disabled={mutating || isBusy}
                  loading={isActiveNow}
                  icon={
                    job.status === "failed" ? (
                      <RotateCcw className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Play className="w-4 h-4" aria-hidden="true" />
                    )
                  }
                  onClick={() => onRequestGenerate(job)}
                >
                  {isActiveNow
                    ? "Producing 9:16 MP4..."
                    : job.status === "failed"
                    ? `Retry Video #${String(job.videoNumber).padStart(2, "0")}`
                    : `Generate Video #${String(job.videoNumber).padStart(2, "0")} MP4`}
                </StudioButton>

                {onOpenTheater && (
                  <StudioButton
                    variant="secondary"
                    size="md"
                    icon={<Eye className="w-4 h-4" aria-hidden="true" />}
                    onClick={() => onOpenTheater(job.videoNumber, false)}
                  >
                    Theater View
                  </StudioButton>
                )}
              </div>
              <p className="text-[11px] text-[#6e737d]">
                Generate the final 1080×1920 MP4 to synthesize voiceover narration, run the 10-point quality audit, and unlock downloading.
              </p>
            </div>
          )}

        </div>

        {/* Segmented Sub-Inspector Tabs */}
        <div className="space-y-3 pt-1">
          <div
            role="tablist"
            aria-label="Video inspection sections"
            className="grid grid-cols-4 gap-1 p-1 bg-[#f1f2ef] rounded-lg"
          >
            <button
              type="button"
              role="tab"
              aria-selected={detailTab === "metadata"}
              onClick={() => setDetailTab("metadata")}
              className={`min-h-[36px] px-2 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                detailTab === "metadata"
                  ? "bg-white text-[#121316] shadow-xs"
                  : "text-[#6e737d] hover:text-[#121316]"
              }`}
            >
              Publishing Copy
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={detailTab === "scenes"}
              onClick={() => setDetailTab("scenes")}
              className={`min-h-[36px] px-2 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                detailTab === "scenes"
                  ? "bg-white text-[#121316] shadow-xs"
                  : "text-[#6e737d] hover:text-[#121316]"
              }`}
            >
              Script ({job.scenes.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={detailTab === "qa"}
              onClick={() => setDetailTab("qa")}
              className={`min-h-[36px] px-2 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                detailTab === "qa"
                  ? "bg-white text-[#121316] shadow-xs"
                  : "text-[#6e737d] hover:text-[#121316]"
              }`}
            >
              QA ({job.qaChecks.length ? `${qaPassCount}/${job.qaChecks.length}` : "—"})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={detailTab === "specs"}
              onClick={() => setDetailTab("specs")}
              className={`min-h-[36px] px-2 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                detailTab === "specs"
                  ? "bg-white text-[#121316] shadow-xs"
                  : "text-[#6e737d] hover:text-[#121316]"
              }`}
            >
              Details
            </button>
          </div>

          {detailTab === "metadata" && (
            <ShortsSocialMetadataCard
              job={job}
              onDownloadMp4={onDownloadMp4}
              downloadingKey={downloadingKey}
            />
          )}

          {detailTab === "scenes" && (
            <div className="border border-[#e3e4df] rounded-lg divide-y divide-[#e3e4df] bg-white">
              {job.scenes.length === 0 ? (
                <div className="p-4 text-xs text-[#6e737d] flex items-center gap-2">
                  <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    Script and timestamped visual scenes appear here once generation begins.
                  </span>
                </div>
              ) : (
                job.scenes.map((sc) => {
                  const scSpeaker =
                    sc.speakerName ||
                    (sc.speaker === "companion" ? companionName : "Javi");
                  return (
                    <div key={sc.id} className="p-3.5 text-xs space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#121316]">
                          Scene {sc.order} · {sc.title} ·{" "}
                          <span className="text-[#15803d]">{scSpeaker}</span>
                        </span>
                        <span className="font-mono tabular-nums text-[#6e737d] shrink-0">
                          {sc.startSec.toFixed(1)}s–{sc.endSec.toFixed(1)}s
                        </span>
                      </div>
                      <p className="text-[#121316] leading-relaxed">
                        <span className="font-semibold text-[#4a4e57]">
                          {scSpeaker}:
                        </span>{" "}
                        &ldquo;{sc.narration}&rdquo;
                      </p>
                      <div className="text-[11px] text-[#6e737d] flex flex-wrap gap-x-2 gap-y-0.5">
                        <span>Visual: {sc.visualType.replace(/_/g, " ")}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          Javi: {sc.characterAction.replace(/_/g, " ")}
                        </span>
                        {sc.companionAction && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              {companionName}:{" "}
                              {sc.companionAction.replace(/_/g, " ")}
                            </span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>Headline: {sc.headline}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {detailTab === "qa" && (
            <div className="border border-[#e3e4df] rounded-lg divide-y divide-[#e3e4df] bg-white">
              {job.qaChecks.length === 0 ? (
                <div className="p-4 text-xs text-[#6e737d] flex items-center gap-2">
                  <Film className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    The 10-point quality audit (duration, 9:16 ratio, audio levels, black-frame check, and H.264 verification) runs automatically after rendering.
                  </span>
                </div>
              ) : (
                job.qaChecks.map((qc) => (
                  <div
                    key={qc.id}
                    className="px-3.5 py-2.5 text-xs flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[#121316]">{qc.label}</div>
                      <div className="text-[#6e737d] mt-0.5">{qc.detail}</div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 font-semibold shrink-0 ${
                        qc.passed ? "text-[#15803d]" : "text-[#b91c1c]"
                      }`}
                    >
                      {qc.passed ? (
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{qc.passed ? "Pass" : "Fail"}</span>
                    </span>
                  </div>
                ))
              )}
            </div>
          )}

          {detailTab === "specs" && (
            <div className="border border-[#e3e4df] rounded-lg divide-y divide-[#e3e4df] bg-white text-xs">
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span className="text-[#6e737d]">Output filename</span>
                <span className="font-mono font-medium text-[#121316] truncate">
                  {job.outputFilename}
                </span>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span className="text-[#6e737d]">Schedule slot</span>
                <span className="font-mono tabular-nums text-[#121316]">
                  Day {job.day} · Slot {job.slotOfDay} ({slotTime} {schedule.timezone})
                </span>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span className="text-[#6e737d]">Attempts</span>
                <span className="font-mono tabular-nums text-[#121316]">
                  {job.attempts}
                </span>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span className="text-[#6e737d]">Target format</span>
                <span className="font-mono tabular-nums text-[#121316]">
                  {schedule.targetWidth}×{schedule.targetHeight} · H.264 / AAC
                </span>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span className="text-[#6e737d]">Publishing status</span>
                <span className="font-medium text-[#121316]">
                  {job.status === "approved"
                    ? "Approved (private for manual upload)"
                    : "Private draft"}
                </span>
              </div>
              {job.researchSummary && (
                <div className="p-3.5 space-y-1">
                  <div className="font-semibold text-[#121316]">
                    Technical Accuracy Brief
                  </div>
                  <p className="text-[#4a4e57] leading-relaxed whitespace-pre-line">
                    {job.researchSummary}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
