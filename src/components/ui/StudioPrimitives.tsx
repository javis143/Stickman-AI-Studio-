import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  FileText,
  Film,
  Info,
  Loader2,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import type { ShortsJobStatus } from "../../types/studio";

export type ButtonVariant = "primary" | "accent" | "secondary" | "danger" | "ghost";
export type ButtonSize = "sm" | "md" | "lg";

interface StudioButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-[#121316] text-white hover:bg-[#26282e] border border-[#121316] disabled:bg-[#8c9099] disabled:border-[#8c9099]",
  accent:
    "bg-[#15803d] text-white hover:bg-[#166534] border border-[#15803d] disabled:bg-[#86efac] disabled:text-[#14532d] disabled:border-[#86efac]",
  secondary:
    "bg-white text-[#121316] hover:bg-[#f1f2ef] border border-[#e3e4df] hover:border-[#cdd0c8] disabled:text-[#9ca0a8] disabled:bg-[#f7f7f5]",
  danger:
    "bg-[#b91c1c] text-white hover:bg-[#991b1b] border border-[#b91c1c] disabled:bg-[#fca5a5] disabled:border-[#fca5a5]",
  ghost:
    "bg-transparent text-[#4a4e57] hover:text-[#121316] hover:bg-[#f1f2ef] border border-transparent disabled:text-[#9ca0a8]",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "min-h-[38px] sm:min-h-[34px] px-3 py-1.5 text-xs gap-1.5",
  md: "min-h-[44px] sm:min-h-[38px] px-4 py-2 text-xs sm:text-sm gap-2",
  lg: "min-h-[46px] px-5 py-2.5 text-sm gap-2",
};

export function StudioButton({
  variant = "secondary",
  size = "md",
  loading = false,
  icon,
  disabled,
  className = "",
  children,
  type = "button",
  ...rest
}: StudioButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center font-semibold rounded-lg transition-[background-color,border-color,color,transform] duration-150 ease-[cubic-bezier(0.2,0.8,0.2,1)] whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#15803d] focus-visible:ring-offset-2 hover:-translate-y-px active:translate-y-px active:scale-[0.985] disabled:transform-none ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {loading ? (
        <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
      ) : (
        icon
      )}
      <span>{children}</span>
    </button>
  );
}

export function getShortsStatusMeta(
  status: ShortsJobStatus,
  isActiveNow = false
): {
  label: string;
  shortLabel: string;
  toneClass: string;
  stepIndex: number;
  icon: "clock" | "script" | "scenes" | "render" | "qa" | "ready" | "approved" | "failed";
} {
  if (isActiveNow && status === "queued") {
    return {
      label: "Generating script",
      shortLabel: "Scripting",
      toneClass: "text-[#121316]",
      stepIndex: 1,
      icon: "render",
    };
  }
  switch (status) {
    case "queued":
      return {
        label: "Queued",
        shortLabel: "Queued",
        toneClass: "text-[#6e737d]",
        stepIndex: 0,
        icon: "clock",
      };
    case "script_generated":
      return {
        label: "Script ready",
        shortLabel: "Script",
        toneClass: "text-[#1d4ed8]",
        stepIndex: 1,
        icon: "script",
      };
    case "scenes_generated":
      return {
        label: "Scenes & voice ready",
        shortLabel: "Scenes",
        toneClass: "text-[#1d4ed8]",
        stepIndex: 2,
        icon: "scenes",
      };
    case "rendering":
      return {
        label: "Rendering 1080p",
        shortLabel: "Rendering",
        toneClass: "text-[#b45309]",
        stepIndex: 3,
        icon: "render",
      };
    case "quality_check":
      return {
        label: "Quality check",
        shortLabel: "QA Check",
        toneClass: "text-[#b45309]",
        stepIndex: 4,
        icon: "qa",
      };
    case "ready_to_download":
      return {
        label: "Ready to download",
        shortLabel: "Ready",
        toneClass: "text-[#15803d]",
        stepIndex: 5,
        icon: "ready",
      };
    case "approved":
      return {
        label: "Approved",
        shortLabel: "Approved",
        toneClass: "text-[#166534]",
        stepIndex: 5,
        icon: "approved",
      };
    case "failed":
      return {
        label: "Needs retry",
        shortLabel: "Failed",
        toneClass: "text-[#b91c1c]",
        stepIndex: -1,
        icon: "failed",
      };
    default:
      return {
        label: status,
        shortLabel: status,
        toneClass: "text-[#6e737d]",
        stepIndex: 0,
        icon: "clock",
      };
  }
}

export function ShortsStatusIndicator({
  status,
  isActiveNow = false,
  compact = false,
}: {
  status: ShortsJobStatus;
  isActiveNow?: boolean;
  compact?: boolean;
}) {
  const meta = getShortsStatusMeta(status, isActiveNow);

  const renderIcon = () => {
    if (isActiveNow || meta.icon === "render" || meta.icon === "qa") {
      return (
        <Loader2
          className={`w-3.5 h-3.5 shrink-0 ${
            isActiveNow || status === "rendering" || status === "quality_check"
              ? "animate-spin"
              : ""
          }`}
          aria-hidden="true"
        />
      );
    }
    switch (meta.icon) {
      case "ready":
        return <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
      case "approved":
        return <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
      case "failed":
        return <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
      case "script":
        return <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
      case "scenes":
        return <Film className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
      default:
        return <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
    }
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${meta.toneClass}`}
    >
      {renderIcon()}
      <span>{compact ? meta.shortLabel : meta.label}</span>
    </span>
  );
}

const PIPELINE_STAGES = [
  { key: "queue", label: "Queue" },
  { key: "script", label: "Script" },
  { key: "scenes", label: "Scenes" },
  { key: "render", label: "Render" },
  { key: "qa", label: "QA" },
  { key: "ready", label: "Ready" },
] as const;

export function WorkflowStepper({
  status,
  isActiveNow = false,
  hasScenes = false,
  hasMp4 = false,
  qaPassed = false,
  compact = false,
}: {
  status: ShortsJobStatus;
  isActiveNow?: boolean;
  hasScenes?: boolean;
  hasMp4?: boolean;
  qaPassed?: boolean;
  compact?: boolean;
}) {
  const meta = getShortsStatusMeta(status, isActiveNow);
  // Infer how far a failed job got from actual persisted artifacts
  const effectiveIndex =
    status === "failed"
      ? qaPassed
        ? 5
        : hasMp4
        ? 4
        : hasScenes
        ? 2
        : 0
      : meta.stepIndex;

  return (
    <div
      aria-label="Production workflow progress"
      className={`grid grid-cols-6 gap-1 ${compact ? "" : "pt-1"}`}
    >
      {PIPELINE_STAGES.map((stage, idx) => {
        const isDone =
          status === "ready_to_download" || status === "approved"
            ? true
            : idx < effectiveIndex ||
              (status !== "failed" && idx === effectiveIndex && !isActiveNow && idx > 0);
        const isCurrent =
          status !== "ready_to_download" &&
          status !== "approved" &&
          idx === effectiveIndex;
        const isFailedStep = status === "failed" && idx === effectiveIndex;

        const barClass = isFailedStep
          ? "bg-[#b91c1c]"
          : isDone
          ? "bg-[#15803d]"
          : isCurrent
          ? "bg-[#121316]"
          : "bg-[#e3e4df]";

        const textClass = isFailedStep
          ? "text-[#b91c1c] font-semibold"
          : isDone
          ? "text-[#15803d] font-medium"
          : isCurrent
          ? "text-[#121316] font-semibold"
          : "text-[#6e737d]";

        return (
          <div key={stage.key} className="min-w-0">
            <div className={`h-1.5 rounded-sm transition-colors ${barClass}`} />
            {!compact && (
              <div className={`mt-1.5 flex items-center gap-1 text-[11px] truncate ${textClass}`}>
                {isDone && !isFailedStep && (
                  <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
                )}
                <span className="truncate">{stage.label}</span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function ToastBanner({
  tone,
  message,
  onDismiss,
}: {
  tone: "error" | "success" | "info";
  message: string;
  onDismiss: () => void;
}) {
  const styles =
    tone === "error"
      ? "bg-[#fef2f2] border-[#fecaca] text-[#991b1b]"
      : tone === "success"
      ? "bg-[#ecfdf5] border-[#bbf7d0] text-[#14532d]"
      : "bg-white border-[#e3e4df] text-[#121316]";

  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      aria-live="polite"
      className={`rounded-lg border px-3.5 py-2.5 text-xs sm:text-sm flex items-start justify-between gap-3 ${styles}`}
    >
      <div className="flex items-start gap-2 min-w-0">
        {tone === "error" ? (
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
        ) : tone === "success" ? (
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
        ) : (
          <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
        )}
        <span className="leading-snug">{message}</span>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss message"
        className="min-w-[32px] min-h-[32px] -my-1 -mr-1 inline-flex items-center justify-center rounded-md opacity-70 hover:opacity-100 cursor-pointer shrink-0"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  confirmVariant = "primary",
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  confirmVariant?: "primary" | "danger" | "accent";
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      onClick={onCancel}
    >
      <div
        className="w-full sm:max-w-md bg-white border-t sm:border border-[#e3e4df] rounded-t-2xl sm:rounded-xl p-5 sm:p-6 shadow-lg space-y-4 pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="space-y-1.5">
          <h3
            id="confirm-dialog-title"
            className="text-base font-display font-bold text-[#121316]"
          >
            {title}
          </h3>
          <p className="text-sm text-[#4a4e57] leading-relaxed">{description}</p>
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
          <StudioButton variant="secondary" onClick={onCancel} disabled={busy}>
            Cancel
          </StudioButton>
          <StudioButton
            variant={confirmVariant}
            onClick={onConfirm}
            loading={busy}
          >
            {confirmLabel}
          </StudioButton>
        </div>
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="border border-dashed border-[#cdd0c8] rounded-xl bg-[#fafaf8] px-6 py-10 text-center space-y-3">
      <h3 className="text-sm font-display font-semibold text-[#121316]">
        {title}
      </h3>
      <p className="text-xs sm:text-sm text-[#6e737d] max-w-md mx-auto leading-relaxed">
        {description}
      </p>
      {action && <div className="pt-1 flex justify-center">{action}</div>}
    </div>
  );
}

export function ShortsQueueSkeleton() {
  return (
    <div className="space-y-5 animate-pulse" aria-label="Loading JAVI Shorts Studio">
      <div className="bg-white border border-[#e3e4df] rounded-xl p-6 space-y-4">
        <div className="h-6 w-64 bg-[#f1f2ef] rounded" />
        <div className="h-4 w-96 max-w-full bg-[#f1f2ef] rounded" />
        <div className="h-2.5 w-full bg-[#f1f2ef] rounded" />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-[#e3e4df] border border-[#e3e4df] rounded-xl overflow-hidden">
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className="bg-white p-5 space-y-2">
            <div className="h-3 w-20 bg-[#f1f2ef] rounded" />
            <div className="h-7 w-16 bg-[#f1f2ef] rounded" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-[#e3e4df] rounded-xl p-5 space-y-3">
          {[0, 1, 2, 3, 4, 5].map((row) => (
            <div key={row} className="h-12 bg-[#f7f7f5] rounded-lg" />
          ))}
        </div>
        <div className="lg:col-span-5 bg-white border border-[#e3e4df] rounded-xl p-5 space-y-4">
          <div className="h-6 w-48 bg-[#f1f2ef] rounded" />
          <div className="aspect-[9/16] max-w-[240px] mx-auto bg-[#f1f2ef] rounded-xl" />
        </div>
      </div>
    </div>
  );
}
