import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  Film,
  Play,
  RotateCcw,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import type { ShortsScheduleConfig, ShortsVideoJob } from "../types/studio";
import { getDownloadUrl } from "../utils/download";
import {
  EmptyState,
  ShortsStatusIndicator,
  StudioButton,
  WorkflowStepper,
} from "./ui/StudioPrimitives";

type DetailTab = "scenes" | "qa" | "specs";

interface ShortsDetailPanelProps {
  job: ShortsVideoJob;
  schedule: ShortsScheduleConfig;
  activeJobNumber: number | null;
  mutating: boolean;
  downloadingKey: string | null;
  onRequestGenerate: (job: ShortsVideoJob) => void;
  onApprove: (videoNumber: number, enableSchedule: boolean) => void;
  onDownloadMp4: (job: ShortsVideoJob) => void;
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
  onCloseMobile,
}: ShortsDetailPanelProps) {
  const [detailTab, setDetailTab] = useState<DetailTab>("scenes");
  const isActiveNow = activeJobNumber === job.videoNumber;
  const isBusy = activeJobNumber !== null;
  const slotTime = job.slotOfDay === 1 ? schedule.slot1Time : schedule.slot2Time;
  const qaPassCount = job.qaChecks.filter((q) => q.passed).length;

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
      <div className="p-4 sm:p-5 space-y-5 overflow-y-auto flex-1">
        {/* 6-Stage Production Pipeline */}
        <WorkflowStepper
          status={job.status}
          isActiveNow={isActiveNow}
          hasScenes={job.scenes.length > 0}
          hasMp4={Boolean(job.mp4Url)}
          qaPassed={job.qaPassed}
        />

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

        {/* Video Preview + Immediate Download Block */}
        {job.mp4Url ? (
          <div className="space-y-3">
            <div className="bg-[#f1f2ef] border border-[#e3e4df] rounded-xl p-3 flex justify-center">
              <div className="w-full max-w-[240px] sm:max-w-[260px] rounded-lg overflow-hidden bg-black border border-[#cdd0c8]">
                <video
                  key={job.mp4Url + job.updatedAt}
                  src={job.mp4Url}
                  poster={job.thumbnailUrl || undefined}
                  controls
                  playsInline
                  preload="metadata"
                  className="w-full aspect-[9/16] block"
                />
              </div>
            </div>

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
                  {job.videoCodec?.toUpperCase() || "H264"}/{job.audioCodec?.toUpperCase() || "AAC"}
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
                  Download MP4 ({formatBytes(job.fileSizeBytes)})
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
                <a
                  href={getDownloadUrl(job.mp4Url, job.outputFilename)}
                  download={job.outputFilename}
                  className="font-mono text-[#15803d] hover:underline truncate max-w-full"
                >
                  {job.outputFilename}
                </a>
                <button
                  type="button"
                  disabled={mutating || isBusy}
                  onClick={() => onRequestGenerate(job)}
                  className="font-semibold text-[#4a4e57] hover:text-[#121316] disabled:text-[#9ca0a8] cursor-pointer"
                >
                  {isActiveNow ? "Rendering..." : "Regenerate video"}
                </button>
              </div>
              <p className="text-[11px] text-[#6e737d] leading-relaxed">
                Android browser download: video is saved privately on the studio server until you tap Download MP4. Check your Downloads folder once browser transfer completes.
              </p>
            </div>
          </div>
        ) : (
          <EmptyState
            title={`Video #${String(job.videoNumber).padStart(2, "0")} has not been rendered yet`}
            description={job.description}
            action={
              <StudioButton
                variant="primary"
                size="md"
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
                  ? "Producing 9:16 Video..."
                  : job.status === "failed"
                  ? `Retry Video #${String(job.videoNumber).padStart(2, "0")}`
                  : `Generate Video #${String(job.videoNumber).padStart(2, "0")} Now`}
              </StudioButton>
            }
          />
        )}

        {/* Segmented Sub-Inspector Tabs */}
        <div className="space-y-3 pt-1">
          <div
            role="tablist"
            aria-label="Video inspection sections"
            className="grid grid-cols-3 gap-1 p-1 bg-[#f1f2ef] rounded-lg"
          >
            <button
              type="button"
              role="tab"
              aria-selected={detailTab === "scenes"}
              onClick={() => setDetailTab("scenes")}
              className={`min-h-[36px] px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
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
              className={`min-h-[36px] px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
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
              className={`min-h-[36px] px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                detailTab === "specs"
                  ? "bg-white text-[#121316] shadow-xs"
                  : "text-[#6e737d] hover:text-[#121316]"
              }`}
            >
              Details
            </button>
          </div>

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
                job.scenes.map((sc) => (
                  <div key={sc.id} className="p-3.5 text-xs space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#121316]">
                        Scene {sc.order} · {sc.title}
                      </span>
                      <span className="font-mono tabular-nums text-[#6e737d] shrink-0">
                        {sc.startSec.toFixed(1)}s–{sc.endSec.toFixed(1)}s
                      </span>
                    </div>
                    <p className="text-[#121316] leading-relaxed">
                      &ldquo;{sc.narration}&rdquo;
                    </p>
                    <div className="text-[11px] text-[#6e737d] flex flex-wrap gap-x-2 gap-y-0.5">
                      <span>Visual: {sc.visualType.replace(/_/g, " ")}</span>
                      <span aria-hidden="true">·</span>
                      <span>Action: {sc.characterAction.replace(/_/g, " ")}</span>
                      <span aria-hidden="true">·</span>
                      <span>Headline: {sc.headline}</span>
                    </div>
                  </div>
                ))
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
