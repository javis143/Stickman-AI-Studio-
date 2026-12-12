import {
  Archive,
  CalendarClock,
  ChevronRight,
  Cloud,
  Download,
  Eye,
  HardDrive,
  LogIn,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useFirebaseAuth } from "../contexts/FirebaseContext";
import { isFirestoreOfflineError } from "../lib/firebase";
import {
  isPersistableStatus,
  loadUserShortsLibrary,
  saveScheduleConfigToFirestore,
  saveShortToFirestore,
} from "../services/shortsFirestore";
import type {
  ShortsDashboardState,
  ShortsVideoJob,
} from "../types/studio";
import { downloadShortMp4WithVault, downloadVideoOrAsset } from "../utils/download";
import {
  fetchAndCacheMp4InVault,
  listAllVaultVideos,
  listVaultSummaries,
} from "../utils/videoVault";
import { ShortsDetailPanel, formatBytes } from "./ShortsDetailPanel";
import { ShortsPreviewModal } from "./ShortsPreviewModal";
import {
  ConfirmDialog,
  EmptyState,
  ShortsQueueSkeleton,
  ShortsStatusIndicator,
  StudioButton,
  ToastBanner,
  WorkflowStepper,
} from "./ui/StudioPrimitives";

type QueueFilter = "all" | "ready" | "pending" | "failed";

const DOWNLOADED_SHORTS_STORAGE_KEY = "javi_shorts_downloaded_v1";

interface PersistedDownloadedEntry {
  key: string;
  fileSizeBytes: number;
  downloadedAt: string;
}

function getDownloadedRenderKey(
  job: Pick<ShortsVideoJob, "completedAt" | "fileSizeBytes" | "outputFilename">,
  overrideFileSizeBytes?: number | null
): string {
  const size = overrideFileSizeBytes ?? job.fileSizeBytes ?? 0;
  return `${job.completedAt || ""}|${size}|${job.outputFilename}`;
}

function readDownloadedShortsMap(): Record<string, PersistedDownloadedEntry> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(DOWNLOADED_SHORTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, PersistedDownloadedEntry>)
      : {};
  } catch {
    return {};
  }
}

function writeDownloadedShortsMap(
  map: Record<string, PersistedDownloadedEntry>
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      DOWNLOADED_SHORTS_STORAGE_KEY,
      JSON.stringify(map)
    );
  } catch {
    // ignore storage quota errors
  }
}

function hasDownloadedShortRender(
  job: Pick<
    ShortsVideoJob,
    "videoNumber" | "completedAt" | "fileSizeBytes" | "outputFilename"
  >
): boolean {
  const map = readDownloadedShortsMap();
  const entry = map[String(job.videoNumber)];
  if (!entry) return false;
  if (entry.key === getDownloadedRenderKey(job)) return true;
  if (
    typeof job.fileSizeBytes === "number" &&
    job.fileSizeBytes > 0 &&
    entry.fileSizeBytes === job.fileSizeBytes
  ) {
    return true;
  }
  return false;
}

function markShortRenderDownloaded(
  job: Pick<
    ShortsVideoJob,
    "videoNumber" | "completedAt" | "fileSizeBytes" | "outputFilename"
  >,
  overrideFileSizeBytes?: number | null
): void {
  const map = readDownloadedShortsMap();
  const fileSizeBytes = overrideFileSizeBytes ?? job.fileSizeBytes ?? 0;
  map[String(job.videoNumber)] = {
    key: getDownloadedRenderKey(job, fileSizeBytes),
    fileSizeBytes,
    downloadedAt: new Date().toISOString(),
  };
  writeDownloadedShortsMap(map);
}

function clearPersistedDownloadedShort(videoNumber: number): void {
  const map = readDownloadedShortsMap();
  if (String(videoNumber) in map) {
    delete map[String(videoNumber)];
    writeDownloadedShortsMap(map);
  }
}

function computeNextScheduleSummary(data: ShortsDashboardState): {
  headline: string;
  detail: string;
} {
  const { schedule, doualaClock, jobs } = data;
  const remaining = jobs.filter(
    (j) => j.status !== "ready_to_download" && j.status !== "approved"
  );
  if (remaining.length === 0) {
    return {
      headline: "60 / 60 Complete",
      detail: "All 30 days generated",
    };
  }
  if (!schedule.prototypeApproved) {
    return {
      headline: "Prototype Gate",
      detail: "Approve #01 to enable 2/day schedule",
    };
  }
  if (!schedule.enabled || schedule.paused) {
    return {
      headline: "Paused",
      detail: `${schedule.slot1Time} & ${schedule.slot2Time} ${schedule.timezone}`,
    };
  }

  const parseMin = (hhmm: string) => {
    const [h, m] = hhmm.split(":").map(Number);
    return (Number.isFinite(h) ? h : 10) * 60 + (Number.isFinite(m) ? m : 0);
  };
  const s1Min = parseMin(schedule.slot1Time);
  const s2Min = parseMin(schedule.slot2Time);
  const nowMin = doualaClock.minutesOfDay;
  const slot1Key = `${doualaClock.dateStr}_slot1`;
  const slot2Key = `${doualaClock.dateStr}_slot2`;

  if (
    schedule.lastRunSlotKey !== slot1Key &&
    schedule.lastRunSlotKey !== slot2Key
  ) {
    return {
      headline: nowMin >= s1Min ? "Due Now" : `Today ${schedule.slot1Time}`,
      detail: `${schedule.timezone} · Video #${String(remaining[0].videoNumber).padStart(2, "0")}`,
    };
  }
  if (schedule.lastRunSlotKey !== slot2Key) {
    return {
      headline: nowMin >= s2Min ? "Due Now" : `Today ${schedule.slot2Time}`,
      detail: `${schedule.timezone} · Video #${String(remaining[0].videoNumber).padStart(2, "0")}`,
    };
  }
  return {
    headline: `Tomorrow ${schedule.slot1Time}`,
    detail: `${schedule.timezone} · Next pair queued`,
  };
}

export function ShortsStudio() {
  const [data, setData] = useState<ShortsDashboardState | null>(null);
  const [loading, setLoading] = useState(true);
  const [mutating, setMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [filter, setFilter] = useState<QueueFilter>("all");
  const [search, setSearch] = useState("");
  const [selectedVideoNum, setSelectedVideoNum] = useState<number>(1);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [schedulePanelOpen, setSchedulePanelOpen] = useState(false);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [previewModalOnlyRendered, setPreviewModalOnlyRendered] =
    useState(false);

  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [timezoneDraft, setTimezoneDraft] = useState("Africa/Douala");
  const [slot1Draft, setSlot1Draft] = useState("10:00");
  const [slot2Draft, setSlot2Draft] = useState("18:00");
  const [avatarFailed, setAvatarFailed] = useState(false);

  const [confirmRegenJob, setConfirmRegenJob] = useState<ShortsVideoJob | null>(
    null
  );
  const [pendingCharFile, setPendingCharFile] = useState<File | null>(null);
  const [vaultSavedCount, setVaultSavedCount] = useState(0);
  const [cloudSavedCount, setCloudSavedCount] = useState(0);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [readyDownload, setReadyDownload] = useState<{
    filename: string;
    blobUrl: string;
    directUrl: string | null;
  } | null>(null);

  const charUploadRef = useRef<HTMLInputElement | null>(null);
  const vaultUrlsRef = useRef<
    Map<
      number,
      { mp4Url: string; thumbUrl: string | null; fileSizeBytes: number; savedAt: string }
    >
  >(new Map());
  const cachingSetRef = useRef<Set<number>>(new Set());
  const syncedFingerprintRef = useRef<Map<number, string>>(new Map());
  const didInitialHydrateRef = useRef<string | null>(null);
  const hydratedCloudUidRef = useRef<string | null>(null);
  const cloudOfflineUntilRef = useRef<number>(0);

  const { user, authReady, authBusy, authError, signIn, clearAuthError } =
    useFirebaseAuth();

  // Revoke object URLs on unmount
  useEffect(() => {
    const map = vaultUrlsRef.current;
    return () => {
      for (const entry of map.values()) {
        URL.revokeObjectURL(entry.mp4Url);
        if (entry.thumbUrl) URL.revokeObjectURL(entry.thumbUrl);
      }
      map.clear();
    };
  }, []);

  const enrichStateWithVault = useCallback(
    async (raw: ShortsDashboardState): Promise<ShortsDashboardState> => {
      const vaultEntries = await listAllVaultVideos();
      const byNum = new Map(vaultEntries.map((v) => [v.videoNumber, v]));
      setVaultSavedCount(vaultEntries.length);

      const enrichedJobs = raw.jobs.map((job) => {
        const entry = byNum.get(job.videoNumber);
        if (entry) {
          let cached = vaultUrlsRef.current.get(job.videoNumber);
          if (!cached || cached.savedAt !== entry.savedAt) {
            if (cached) {
              URL.revokeObjectURL(cached.mp4Url);
              if (cached.thumbUrl) URL.revokeObjectURL(cached.thumbUrl);
            }
            cached = {
              mp4Url: URL.createObjectURL(entry.mp4Blob),
              thumbUrl: entry.thumbBlob
                ? URL.createObjectURL(entry.thumbBlob)
                : null,
              fileSizeBytes: entry.fileSizeBytes,
              savedAt: entry.savedAt,
            };
            vaultUrlsRef.current.set(job.videoNumber, cached);
          }

          return {
            ...job,
            mp4Url: job.mp4Url || cached.mp4Url,
            thumbnailUrl: job.thumbnailUrl || cached.thumbUrl,
            fileSizeBytes: job.fileSizeBytes || cached.fileSizeBytes,
            durationSec: job.durationSec || entry.durationSec || null,
            width: job.width || entry.width || null,
            height: job.height || entry.height || null,
            vaultSaved: true,
            vaultSavedAt: entry.savedAt,
          };
        }
        return {
          ...job,
          vaultSaved: false,
          vaultSavedAt: null,
        };
      });

      // Auto-cache newly rendered server MP4s into IndexedDB Video Vault in the background
      for (const job of enrichedJobs) {
        if (
          job.mp4Url &&
          !job.mp4Url.startsWith("blob:") &&
          !byNum.has(job.videoNumber) &&
          !cachingSetRef.current.has(job.videoNumber)
        ) {
          cachingSetRef.current.add(job.videoNumber);
          void fetchAndCacheMp4InVault(job)
            .then((saved) => {
              if (saved) {
                const prevCached = vaultUrlsRef.current.get(job.videoNumber);
                if (prevCached) {
                  URL.revokeObjectURL(prevCached.mp4Url);
                  if (prevCached.thumbUrl) URL.revokeObjectURL(prevCached.thumbUrl);
                }
                vaultUrlsRef.current.set(job.videoNumber, {
                  mp4Url: URL.createObjectURL(saved.mp4Blob),
                  thumbUrl: saved.thumbBlob
                    ? URL.createObjectURL(saved.thumbBlob)
                    : null,
                  fileSizeBytes: saved.fileSizeBytes,
                  savedAt: saved.savedAt,
                });
                setVaultSavedCount((prev) => prev + 1);
                setData((curr) =>
                  curr
                    ? {
                        ...curr,
                        jobs: curr.jobs.map((j) =>
                          j.videoNumber === job.videoNumber
                            ? { ...j, vaultSaved: true, vaultSavedAt: saved.savedAt }
                            : j
                        ),
                      }
                    : curr
                );
              }
            })
            .catch(() => {})
            .finally(() => {
              cachingSetRef.current.delete(job.videoNumber);
            });
        }
      }

      return { ...raw, jobs: enrichedJobs };
    },
    []
  );

  const getJobSyncFingerprint = (job: {
    status: string;
    attempts: number;
    qaPassed: boolean;
    scenes?: unknown[];
    fileSizeBytes?: number | null;
  }) =>
    `${job.status}|${job.attempts}|${job.qaPassed}|${
      Array.isArray(job.scenes) ? job.scenes.length : 0
    }|${job.fileSizeBytes ?? 0}`;

  const syncCompletedJobsToFirestore = useCallback(
    async (dashboardState: ShortsDashboardState, forceRetry = false) => {
      if (!user || !user.emailVerified) return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      if (!forceRetry && Date.now() < cloudOfflineUntilRef.current) return;

      let syncedAny = false;
      for (const job of dashboardState.jobs) {
        if (!isPersistableStatus(job.status)) continue;
        const fp = getJobSyncFingerprint(job);
        if (syncedFingerprintRef.current.get(job.videoNumber) === fp) continue;
        try {
          await saveShortToFirestore(user, job);
          cloudOfflineUntilRef.current = 0;
          syncedFingerprintRef.current.set(job.videoNumber, fp);
          syncedAny = true;
        } catch (err) {
          if (isFirestoreOfflineError(err)) {
            cloudOfflineUntilRef.current = Date.now() + 60_000;
            console.warn(
              "Cloud Firestore is currently unreachable; pausing automatic Shorts sync for 60s."
            );
            break;
          }
          console.error(
            `Cloud sync error for Video #${job.videoNumber}:`,
            err
          );
        }
      }
      if (syncedAny || syncedFingerprintRef.current.size > 0) {
        setCloudSavedCount(syncedFingerprintRef.current.size);
      }
    },
    [user]
  );

  const prevJobsMap = useRef<Map<number, string>>(new Map());
  const prevActiveJobRef = useRef<number | null>(null);
  const sessionTriggeredJobsRef = useRef<Set<number>>(new Set());
  const autoDownloadedRef = useRef<Set<number>>(new Set());
  const handleDownloadMp4Ref = useRef<
    ((job: ShortsVideoJob, isAuto?: boolean) => Promise<void>) | null
  >(null);

  const syncPrevJobsSnapshot = useCallback(
    (dashboardState: ShortsDashboardState) => {
      for (const job of dashboardState.jobs) {
        prevJobsMap.current.set(job.videoNumber, job.status);
      }
      prevActiveJobRef.current = dashboardState.activeJobNumber;
    },
    []
  );

  const fetchState = useCallback(
    async (quiet = false) => {
      if (!quiet) setLoading(true);
      try {
        const res = await fetch("/api/shorts/state", { cache: "no-store" });
        if (!res.ok) throw new Error("Failed to load JAVI Shorts schedule.");
        const json = (await res.json()) as ShortsDashboardState;
        const enriched = await enrichStateWithVault(json);

        // Only auto-download jobs that actually transitioned from live production into ready_to_download
        const activeRenderStatuses = new Set(["rendering", "quality_check"]);
        const inProgressStatuses = new Set([
          "queued",
          "script_generated",
          "scenes_generated",
          "rendering",
          "quality_check",
        ]);
        const newlyReadyJobs: ShortsVideoJob[] = [];
        for (const job of enriched.jobs) {
          const prevStatus = prevJobsMap.current.get(job.videoNumber);
          const wasActivelyProducing =
            (prevStatus && activeRenderStatuses.has(prevStatus)) ||
            (prevStatus &&
              inProgressStatuses.has(prevStatus) &&
              (prevActiveJobRef.current === job.videoNumber ||
                sessionTriggeredJobsRef.current.has(job.videoNumber)));

          if (
            wasActivelyProducing &&
            job.status === "ready_to_download" &&
            job.mp4Url &&
            !autoDownloadedRef.current.has(job.videoNumber) &&
            !hasDownloadedShortRender(job)
          ) {
            autoDownloadedRef.current.add(job.videoNumber);
            sessionTriggeredJobsRef.current.delete(job.videoNumber);
            markShortRenderDownloaded(job);
            newlyReadyJobs.push(job);
          } else if (
            job.status === "ready_to_download" ||
            job.status === "approved" ||
            job.status === "failed"
          ) {
            sessionTriggeredJobsRef.current.delete(job.videoNumber);
          }
          prevJobsMap.current.set(job.videoNumber, job.status);
        }
        prevActiveJobRef.current = enriched.activeJobNumber;

        setData(enriched);
        if (!quiet) {
          setTimezoneDraft(enriched.schedule.timezone);
          setSlot1Draft(enriched.schedule.slot1Time);
          setSlot2Draft(enriched.schedule.slot2Time);
        }
        if (
          user &&
          user.emailVerified &&
          hydratedCloudUidRef.current === user.uid
        ) {
          void syncCompletedJobsToFirestore(enriched);
        }

        for (const readyJob of newlyReadyJobs) {
          void handleDownloadMp4Ref.current?.(readyJob, true);
        }
      } catch (err) {
        if (!quiet) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not load JAVI Shorts Studio state."
          );
        }
      } finally {
        if (!quiet) setLoading(false);
      }
    },
    [enrichStateWithVault, syncCompletedJobsToFirestore, user]
  );

  useEffect(() => {
    fetchState(false);
  }, [fetchState]);

  const runCloudHydrationAndSync = useCallback(
    async (showNotice = false) => {
      if (!authReady) return;
      if (showNotice) {
        cloudOfflineUntilRef.current = 0;
      }
      setCloudSyncing(Boolean(user));
      let cloudReachable = true;
      try {
        const vaultSummaries = await listVaultSummaries();
        let cloudShorts: unknown[] = [];
        let cloudSchedule: unknown = null;

        if (
          user &&
          user.emailVerified &&
          (typeof navigator === "undefined" || navigator.onLine !== false)
        ) {
          try {
            const lib = await loadUserShortsLibrary(user.uid);
            cloudShorts = lib.shorts;
            cloudSchedule = lib.schedule;
            cloudOfflineUntilRef.current = 0;
            hydratedCloudUidRef.current = user.uid;
            for (const sc of lib.shorts) {
              syncedFingerprintRef.current.set(
                sc.videoNumber,
                getJobSyncFingerprint(sc)
              );
            }
            setCloudSavedCount(lib.shorts.length);
          } catch (cloudErr) {
            if (isFirestoreOfflineError(cloudErr)) {
              cloudReachable = false;
              cloudOfflineUntilRef.current = Date.now() + 60_000;
              console.warn(
                "Cloud Firestore unreachable during initial hydration; using server storage & Video Vault."
              );
            } else {
              throw cloudErr;
            }
          }
        } else {
          hydratedCloudUidRef.current = null;
          syncedFingerprintRef.current.clear();
          setCloudSavedCount(0);
        }

        let latestState: ShortsDashboardState | null = null;
        if (
          cloudShorts.length > 0 ||
          cloudSchedule ||
          vaultSummaries.length > 0
        ) {
          const syncRes = await fetch("/api/shorts/sync-saved", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              shorts: cloudShorts,
              schedule: cloudSchedule,
              vaultSummaries,
            }),
          });
          if (syncRes.ok) {
            latestState = (await syncRes.json()) as ShortsDashboardState;
          }
        }

        if (!latestState) {
          const res = await fetch("/api/shorts/state", { cache: "no-store" });
          if (res.ok) {
            latestState = (await res.json()) as ShortsDashboardState;
          }
        }

        if (latestState) {
          const enriched = await enrichStateWithVault(latestState);
          syncPrevJobsSnapshot(enriched);
          setData(enriched);
          setTimezoneDraft(enriched.schedule.timezone);
          setSlot1Draft(enriched.schedule.slot1Time);
          setSlot2Draft(enriched.schedule.slot2Time);
          if (user && user.emailVerified && cloudReachable) {
            await syncCompletedJobsToFirestore(enriched, showNotice);
            if (!cloudSchedule && Date.now() >= cloudOfflineUntilRef.current) {
              try {
                await saveScheduleConfigToFirestore(user, enriched.schedule);
              } catch (cfgErr) {
                if (isFirestoreOfflineError(cfgErr)) {
                  cloudReachable = false;
                  cloudOfflineUntilRef.current = Date.now() + 60_000;
                } else {
                  throw cfgErr;
                }
              }
            }
          }
        }

        if (showNotice && user && user.emailVerified) {
          if (cloudReachable) {
            setNotice(
              `Synced ${syncedFingerprintRef.current.size} generated Shorts to Firestore.`
            );
          } else {
            setError(
              "Cloud Firestore could not be reached from your current network. Generated videos remain safely saved on the server and in your local Video Vault."
            );
          }
        }
      } catch (err) {
        if (isFirestoreOfflineError(err)) {
          cloudOfflineUntilRef.current = Date.now() + 60_000;
          console.warn(
            "Cloud Firestore unreachable; keeping server storage & Video Vault active."
          );
          if (showNotice) {
            setError(
              "Cloud Firestore could not be reached from your current network. Generated videos remain safely saved on the server and in your local Video Vault."
            );
          }
        } else {
          console.error("Failed to hydrate saved Shorts library:", err);
          if (showNotice) {
            setError(
              err instanceof Error
                ? err.message
                : "Failed to sync generated videos to Firestore."
            );
          }
        }
      } finally {
        setCloudSyncing(false);
      }
    },
    [
      authReady,
      user,
      enrichStateWithVault,
      syncCompletedJobsToFirestore,
      syncPrevJobsSnapshot,
    ]
  );

  // Rehydrate server & local state from Firestore + IndexedDB Video Vault on boot / Google Sign-In
  useEffect(() => {
    if (!authReady) return;
    const syncKey = user?.uid || "local_vault_only";
    if (didInitialHydrateRef.current === syncKey) return;
    didInitialHydrateRef.current = syncKey;
    void runCloudHydrationAndSync(false);
  }, [authReady, user, runCloudHydrationAndSync]);

  useEffect(() => {
    const isRunning = Boolean(data?.activeJobNumber);
    const intervalMs = isRunning ? 2500 : 12000;
    const id = window.setInterval(() => {
      fetchState(true);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [data?.activeJobNumber, fetchState]);

  const executeGenerateVideo = async (videoNumber: number, force = false) => {
    setError(null);
    setNotice(null);
    autoDownloadedRef.current.delete(videoNumber);
    clearPersistedDownloadedShort(videoNumber);
    sessionTriggeredJobsRef.current.add(videoNumber);
    setSelectedVideoNum(videoNumber);
    setMutating(true);
    try {
      const res = await fetch(`/api/shorts/generate/${videoNumber}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force }),
      });
      const json = (await res.json()) as ShortsDashboardState & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(json.error || `Failed to start Video #${videoNumber}.`);
      }
      const enriched = await enrichStateWithVault(json);
      syncPrevJobsSnapshot(enriched);
      setData(enriched);
      setNotice(
        `Started automated production for Video #${String(videoNumber).padStart(
          2,
          "0"
        )}. Live progress updates automatically.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to start video job."
      );
    } finally {
      setMutating(false);
    }
  };

  const handleRequestGenerate = (job: ShortsVideoJob) => {
    if (job.status === "approved") {
      setNotice(
        `Video #${String(job.videoNumber).padStart(
          2,
          "0"
        )} is already approved and locked in your saved library so it won't be regenerated accidentally.`
      );
      return;
    }
    if (
      job.status === "ready_to_download" ||
      Boolean(job.mp4Url) ||
      Boolean(job.vaultSaved)
    ) {
      setConfirmRegenJob(job);
      return;
    }
    executeGenerateVideo(job.videoNumber, false);
  };

  const handleRestoreMp4 = async (videoNumber: number) => {
    setError(null);
    setNotice(null);
    autoDownloadedRef.current.delete(videoNumber);
    clearPersistedDownloadedShort(videoNumber);
    sessionTriggeredJobsRef.current.add(videoNumber);
    setSelectedVideoNum(videoNumber);
    setMutating(true);
    try {
      const res = await fetch(`/api/shorts/restore-mp4/${videoNumber}`, {
        method: "POST",
      });
      const json = (await res.json()) as ShortsDashboardState & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(json.error || `Failed to restore Video #${videoNumber} MP4.`);
      }
      const enriched = await enrichStateWithVault(json);
      syncPrevJobsSnapshot(enriched);
      setData(enriched);
      setNotice(
        `Restoring MP4 for Video #${String(videoNumber).padStart(
          2,
          "0"
        )} using its saved Firestore script.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to restore MP4 file."
      );
    } finally {
      setMutating(false);
    }
  };

  const handleApproveVideo = async (
    videoNumber: number,
    enableSchedule = false
  ) => {
    setError(null);
    setNotice(null);
    setMutating(true);
    try {
      const res = await fetch(`/api/shorts/approve/${videoNumber}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enableSchedule }),
      });
      const json = (await res.json()) as ShortsDashboardState & {
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Approval failed.");
      const enriched = await enrichStateWithVault(json);
      syncPrevJobsSnapshot(enriched);
      setData(enriched);
      if (user && user.emailVerified && Date.now() >= cloudOfflineUntilRef.current) {
        try {
          const approvedJob = enriched.jobs.find(
            (j) => j.videoNumber === videoNumber
          );
          if (approvedJob) {
            await saveShortToFirestore(user, approvedJob);
            syncedFingerprintRef.current.set(
              approvedJob.videoNumber,
              getJobSyncFingerprint(approvedJob)
            );
          }
          await saveScheduleConfigToFirestore(user, enriched.schedule);
        } catch (cloudErr) {
          if (isFirestoreOfflineError(cloudErr)) {
            cloudOfflineUntilRef.current = Date.now() + 60_000;
            console.warn("Firestore offline; approval saved on server.");
          } else {
            throw cloudErr;
          }
        }
      }
      setNotice(
        enableSchedule
          ? "Video #01 approved and daily 2-video schedule enabled (Africa/Douala)."
          : `Video #${String(videoNumber).padStart(
              2,
              "0"
            )} marked as Approved and locked in your saved library.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Approval failed.");
    } finally {
      setMutating(false);
    }
  };

  const handleSchedulePatch = async (patch: Record<string, unknown>) => {
    setError(null);
    setNotice(null);
    setMutating(true);
    try {
      const res = await fetch("/api/shorts/schedule", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const json = (await res.json()) as ShortsDashboardState & {
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Schedule update failed.");
      const enriched = await enrichStateWithVault(json);
      syncPrevJobsSnapshot(enriched);
      setData(enriched);
      if (user && user.emailVerified && Date.now() >= cloudOfflineUntilRef.current) {
        try {
          await saveScheduleConfigToFirestore(user, enriched.schedule);
        } catch (cloudErr) {
          if (isFirestoreOfflineError(cloudErr)) {
            cloudOfflineUntilRef.current = Date.now() + 60_000;
            console.warn("Firestore offline; schedule saved on server.");
          } else {
            throw cloudErr;
          }
        }
      }
      setNotice("Daily production schedule updated.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Schedule update failed."
      );
    } finally {
      setMutating(false);
    }
  };

  const handleDownloadMp4 = async (job: ShortsVideoJob, isAuto = false) => {
    if (!job.mp4Url && !job.vaultSaved) return;
    setError(null);
    setReadyDownload(null);
    setDownloadingKey(job.outputFilename);
    try {
      const cached = vaultUrlsRef.current.get(job.videoNumber);
      const instantUrl =
        cached && (!job.fileSizeBytes || cached.fileSizeBytes === job.fileSizeBytes)
          ? cached.mp4Url
          : job.mp4Url;

      const result = await downloadShortMp4WithVault(
        job.videoNumber,
        instantUrl,
        job.outputFilename,
        {
          durationSec: job.durationSec,
          width: job.width,
          height: job.height,
          fileSizeBytes: job.fileSizeBytes,
        }
      );

      setReadyDownload({
        filename: job.outputFilename,
        blobUrl: result.readyBlobUrl,
        directUrl: null,
      });

      autoDownloadedRef.current.add(job.videoNumber);
      markShortRenderDownloaded(job, result.fileSizeBytes);

      setNotice(
        isAuto
          ? `Video #${String(job.videoNumber).padStart(2, "0")} finished & automatic download started (${job.outputFilename}). If your browser blocked the popup, tap "Save MP4 Now" above.`
          : `Downloaded ${job.outputFilename} alone (single MP4 video file, no ZIP). Also saved in this browser's Video Vault.`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Failed to download ${job.outputFilename}.`
      );
    } finally {
      setDownloadingKey(null);
    }
  };
  handleDownloadMp4Ref.current = handleDownloadMp4;

  const handleDownloadZip = async () => {
    setError(null);
    setDownloadingKey("zip_bundle");
    try {
      await downloadVideoOrAsset(
        "/api/shorts/download-all.zip",
        "JAVI_Shorts_Bundle.zip"
      );
      setNotice(
        "ZIP archive downloaded (JAVI_Shorts_Bundle.zip). Open it via the Files app on Android."
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to download ZIP bundle."
      );
    } finally {
      setDownloadingKey(null);
    }
  };

  const executeUploadCharacter = (file: File) => {
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result !== "string") return;
      setMutating(true);
      setError(null);
      try {
        const res = await fetch("/api/shorts/upload-character", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dataBase64: reader.result }),
        });
        const json = (await res.json()) as ShortsDashboardState & {
          error?: string;
        };
        if (!res.ok) throw new Error(json.error || "Upload failed.");
        setAvatarFailed(false);
        setData(json);
        setNotice("Locked JAVI character reference image updated.");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Upload failed.");
      } finally {
        setMutating(false);
        setPendingCharFile(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const stats = useMemo(() => {
    const jobs = data?.jobs || [];
    const readyCount = jobs.filter(
      (j) => j.status === "ready_to_download" || j.status === "approved"
    ).length;
    const approvedCount = jobs.filter((j) => j.status === "approved").length;
    const failedCount = jobs.filter((j) => j.status === "failed").length;
    const pendingCount = jobs.length - readyCount - failedCount;
    const totalBytes = jobs.reduce((sum, j) => sum + (j.fileSizeBytes || 0), 0);
    const nextPendingJob =
      jobs.find(
        (j) => j.status !== "ready_to_download" && j.status !== "approved"
      ) || null;
    return {
      readyCount,
      approvedCount,
      failedCount,
      pendingCount,
      totalBytes,
      nextPendingJob,
      percentComplete: jobs.length ? Math.round((readyCount / jobs.length) * 100) : 0,
    };
  }, [data]);

  const todaysPair = useMemo(() => {
    const jobs = data?.jobs || [];
    if (jobs.length === 0) return [];
    const firstPending = jobs.find(
      (j) => j.status !== "ready_to_download" && j.status !== "approved"
    );
    const activeDay = firstPending ? firstPending.day : 30;
    return jobs.filter((j) => j.day === activeDay);
  }, [data]);

  const deferredSearch = useDeferredValue(search);

  const filteredJobs = useMemo(() => {
    const jobs = data?.jobs || [];
    const q = deferredSearch.trim().toLowerCase();
    return jobs.filter((job) => {
      if (filter === "ready") {
        if (job.status !== "ready_to_download" && job.status !== "approved") {
          return false;
        }
      } else if (filter === "pending") {
        if (
          job.status === "ready_to_download" ||
          job.status === "approved" ||
          job.status === "failed"
        ) {
          return false;
        }
      } else if (filter === "failed") {
        if (job.status !== "failed") return false;
      }

      if (!q) return true;
      return (
        job.topic.toLowerCase().includes(q) ||
        job.outputFilename.toLowerCase().includes(q) ||
        String(job.videoNumber).padStart(2, "0").includes(q) ||
        `day ${job.day}`.includes(q)
      );
    });
  }, [data, filter, deferredSearch]);

  const selectedJob = useMemo(() => {
    if (!data) return null;
    return (
      data.jobs.find((j) => j.videoNumber === selectedVideoNum) || data.jobs[0]
    );
  }, [data, selectedVideoNum]);

  if (loading && !data) {
    return <ShortsQueueSkeleton />;
  }

  if (!data) {
    return (
      <EmptyState
        title="Unable to connect to JAVI Shorts Studio"
        description={error || "The 60-video queue could not be retrieved."}
        action={
          <StudioButton variant="primary" onClick={() => fetchState(false)}>
            Retry Connection
          </StudioButton>
        }
      />
    );
  }

  const video1 = data.jobs[0];
  const isBusy = data.activeJobNumber !== null;
  const activeJob = isBusy
    ? data.jobs.find((j) => j.videoNumber === data.activeJobNumber) || null
    : null;
  const nextScheduleInfo = computeNextScheduleSummary(data);

  const openVideoInspector = (videoNumber: number) => {
    setSelectedVideoNum(videoNumber);
    if (window.innerWidth < 1024) {
      setMobileDetailOpen(true);
    }
  };

  const openTheaterModal = (videoNumber: number, onlyRendered = false) => {
    setSelectedVideoNum(videoNumber);
    setPreviewModalOnlyRendered(onlyRendered);
    setPreviewModalOpen(true);
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Main Studio Header + 60-Video Progress Bar + Single Dominant Action */}
      <section className="bg-white border border-[#e3e4df] rounded-xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-3.5 sm:gap-4 min-w-0">
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-lg border border-[#e3e4df] bg-[#faf8f2] overflow-hidden shrink-0 flex items-center justify-center">
              {!avatarFailed ? (
                <img
                  src={data.schedule.characterRefUrl}
                  alt="Locked JAVI character reference"
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-xs font-display font-bold text-[#121316]">
                  JAVI
                </span>
              )}
            </div>

            <div className="min-w-0 space-y-1">
              <h1 className="text-lg sm:text-xl font-display font-bold text-[#121316] leading-tight">
                60-Video Production Plan
              </h1>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-[#6e737d] font-mono tabular-nums">
                <span>{data.doualaClock.formattedDisplay}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {data.schedule.slot1Time} &amp; {data.schedule.slot2Time}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-sans">Private until downloaded</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Primary Contextual Action */}
            {!data.schedule.prototypeApproved ? (
              video1.status !== "ready_to_download" &&
              video1.status !== "approved" ? (
                <StudioButton
                  variant="accent"
                  size="md"
                  disabled={mutating || isBusy}
                  loading={isBusy && data.activeJobNumber === 1}
                  icon={
                    video1.status === "failed" ? (
                      <RotateCcw className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Play className="w-4 h-4" aria-hidden="true" />
                    )
                  }
                  onClick={() => handleRequestGenerate(video1)}
                >
                  {video1.status === "failed"
                    ? "Retry Video #01 Prototype"
                    : "Generate Video #01 Prototype"}
                </StudioButton>
              ) : (
                <StudioButton
                  variant="accent"
                  size="md"
                  disabled={mutating}
                  icon={<ShieldCheck className="w-4 h-4" aria-hidden="true" />}
                  onClick={() => handleApproveVideo(1, true)}
                >
                  Approve #01 &amp; Start 2/Day Schedule
                </StudioButton>
              )
            ) : stats.nextPendingJob ? (
              <StudioButton
                variant="accent"
                size="md"
                disabled={mutating || isBusy}
                loading={
                  isBusy &&
                  data.activeJobNumber === stats.nextPendingJob.videoNumber
                }
                icon={<Play className="w-4 h-4" aria-hidden="true" />}
                onClick={() => handleRequestGenerate(stats.nextPendingJob!)}
              >
                Generate Video #
                {String(stats.nextPendingJob.videoNumber).padStart(2, "0")} Next
              </StudioButton>
            ) : null}

            {/* Schedule Pause/Resume (when approved) */}
            {data.schedule.prototypeApproved && (
              <StudioButton
                variant="secondary"
                size="md"
                disabled={mutating}
                icon={
                  data.schedule.paused || !data.schedule.enabled ? (
                    <Play className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Pause className="w-4 h-4" aria-hidden="true" />
                  )
                }
                onClick={() =>
                  handleSchedulePatch({
                    enabled: true,
                    paused: !data.schedule.paused,
                  })
                }
              >
                {data.schedule.paused || !data.schedule.enabled
                  ? "Resume Schedule"
                  : "Pause Schedule"}
              </StudioButton>
            )}

            {selectedJob?.mp4Url && (
              <StudioButton
                variant="secondary"
                size="md"
                loading={downloadingKey === selectedJob.outputFilename}
                icon={<Download className="w-4 h-4" aria-hidden="true" />}
                onClick={() => handleDownloadMp4(selectedJob)}
                title="Download this single MP4 file"
              >
                Download #{String(selectedJob.videoNumber).padStart(2, "0")}
              </StudioButton>
            )}

            <StudioButton
              variant="secondary"
              size="md"
              icon={<Eye className="w-4 h-4" aria-hidden="true" />}
              onClick={() => {
                const firstRendered = data.jobs.find((j) => Boolean(j.mp4Url));
                openTheaterModal(
                  firstRendered ? firstRendered.videoNumber : selectedVideoNum,
                  Boolean(firstRendered)
                );
              }}
            >
              Preview
            </StudioButton>

            <StudioButton
              variant="ghost"
              size="md"
              aria-expanded={schedulePanelOpen}
              icon={<Settings2 className="w-4 h-4" aria-hidden="true" />}
              onClick={() => setSchedulePanelOpen((v) => !v)}
            >
              Settings
            </StudioButton>
          </div>
        </div>

        {/* Overall 60-Video Progress Bar */}
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[#4a4e57]">
              {activeJob
                ? `Producing Video #${String(activeJob.videoNumber).padStart(2, "0")}: ${activeJob.topic}`
                : `Overall completion across 30 daily pairs`}
            </span>
            <span className="font-mono tabular-nums font-semibold text-[#121316]">
              {stats.readyCount} / 60 ({stats.percentComplete}%)
            </span>
          </div>
          <div className="h-2 w-full rounded-sm bg-[#f1f2ef] overflow-hidden">
            <div
              className="h-full bg-[#15803d] transition-[width] duration-300"
              style={{ width: `${Math.max(stats.readyCount > 0 ? 2 : 0, stats.percentComplete)}%` }}
            />
          </div>
        </div>

        {/* Collapsible Schedule & Character Settings Drawer */}
        {schedulePanelOpen && (
          <div className="pt-4 border-t border-[#e3e4df] flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 flex-1">
              <div className="sm:col-span-2">
                <label
                  htmlFor="shorts-tz"
                  className="block text-xs font-semibold text-[#4a4e57] mb-1"
                >
                  Schedule Time Zone
                </label>
                <select
                  id="shorts-tz"
                  value={timezoneDraft}
                  onChange={(e) => setTimezoneDraft(e.target.value)}
                  className="min-h-[42px] w-full px-3 py-2 text-sm border border-[#e3e4df] rounded-lg bg-white text-[#121316] focus:outline-none focus:ring-2 focus:ring-[#15803d]"
                >
                  <option value="Africa/Douala">Africa/Douala (Cameroon)</option>
                  <option value="UTC">UTC</option>
                  <option value="Africa/Lagos">Africa/Lagos</option>
                  <option value="Europe/London">Europe/London</option>
                  <option value="America/New_York">America/New_York</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="shorts-slot1"
                  className="block text-xs font-semibold text-[#4a4e57] mb-1"
                >
                  Slot 1 Time
                </label>
                <input
                  id="shorts-slot1"
                  type="time"
                  value={slot1Draft}
                  onChange={(e) => setSlot1Draft(e.target.value)}
                  className="min-h-[42px] w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#e3e4df] rounded-lg bg-white text-[#121316] focus:outline-none focus:ring-2 focus:ring-[#15803d]"
                />
              </div>
              <div>
                <label
                  htmlFor="shorts-slot2"
                  className="block text-xs font-semibold text-[#4a4e57] mb-1"
                >
                  Slot 2 Time
                </label>
                <input
                  id="shorts-slot2"
                  type="time"
                  value={slot2Draft}
                  onChange={(e) => setSlot2Draft(e.target.value)}
                  className="min-h-[42px] w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#e3e4df] rounded-lg bg-white text-[#121316] focus:outline-none focus:ring-2 focus:ring-[#15803d]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <StudioButton
                variant="primary"
                size="md"
                disabled={mutating}
                onClick={() =>
                  handleSchedulePatch({
                    timezone: timezoneDraft,
                    slot1Time: slot1Draft,
                    slot2Time: slot2Draft,
                  })
                }
              >
                Save Schedule
              </StudioButton>

              <StudioButton
                variant="secondary"
                size="md"
                icon={<Upload className="w-4 h-4" aria-hidden="true" />}
                onClick={() => charUploadRef.current?.click()}
              >
                Replace JAVI Image
              </StudioButton>
              <StudioButton
                variant="secondary"
                size="md"
                disabled={stats.readyCount === 0}
                loading={downloadingKey === "zip_bundle"}
                icon={<Archive className="w-4 h-4" aria-hidden="true" />}
                onClick={handleDownloadZip}
                title="Download all completed videos bundled in a single ZIP archive"
              >
                Export ZIP ({stats.readyCount})
              </StudioButton>
              <input
                ref={charUploadRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setPendingCharFile(f);
                  e.target.value = "";
                }}
              />
            </div>
          </div>
        )}

        {/* Persistent Cloud Library & Browser Video Vault Sync Bar */}
        <div className="pt-2.5 border-t border-[#e3e4df] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2.5 text-[#4a4e57]">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#121316] font-mono tabular-nums">
              <HardDrive className="w-3.5 h-3.5 text-[#15803d]" aria-hidden="true" />
              <span>Video Vault: {vaultSavedCount} local</span>
            </span>
            <span aria-hidden="true" className="text-[#cdd0c8]">
              ·
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Cloud
                className={`w-3.5 h-3.5 ${
                  user ? "text-[#15803d]" : "text-[#6e737d]"
                }`}
                aria-hidden="true"
              />
              {user ? (
                <span>
                  {cloudSyncing
                    ? "Syncing Firestore..."
                    : `Firestore synced (${user.email || user.displayName}) · ${cloudSavedCount} saved`}
                </span>
              ) : (
                <span>
                  {stats.readyCount > 0
                    ? `${stats.readyCount} ready · sign in with Google to back up to Firestore`
                    : "Sign in with Google to sync schedules and scripts to Firestore"}
                </span>
              )}
            </span>
          </div>

          {authReady &&
            (user ? (
              <StudioButton
                variant="secondary"
                size="sm"
                loading={cloudSyncing}
                icon={<RefreshCw className="w-3.5 h-3.5 text-[#15803d]" aria-hidden="true" />}
                onClick={() => void runCloudHydrationAndSync(true)}
              >
                Sync Now
              </StudioButton>
            ) : (
              <StudioButton
                variant="secondary"
                size="sm"
                loading={authBusy}
                icon={<LogIn className="w-3.5 h-3.5 text-[#15803d]" aria-hidden="true" />}
                onClick={() => signIn()}
              >
                Sign in with Google
              </StudioButton>
            ))}
        </div>

        {(error || authError) && (
          <div className="space-y-2">
            <ToastBanner
              tone="error"
              message={error || authError || ""}
              onDismiss={() => {
                setError(null);
                clearAuthError();
              }}
            />
            {(error || "").includes("cookie check") && (
              <div className="flex justify-end">
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#15803d] hover:bg-[#166534] text-white text-xs font-semibold"
                >
                  <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Open App in New Tab</span>
                </a>
              </div>
            )}
          </div>
        )}

        {readyDownload && (
          <div className="rounded-lg border border-[#bbf7d0] bg-[#f0fdf4] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[#166534] truncate">
              Ready to save: <span className="font-mono">{readyDownload.filename}</span>
            </span>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <a
                href={readyDownload.blobUrl}
                download={readyDownload.filename}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#15803d] hover:bg-[#166534] text-white font-semibold"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Save MP4 Now</span>
              </a>
              <button
                type="button"
                onClick={() => setReadyDownload(null)}
                className="text-[#166534] hover:underline px-1 cursor-pointer bg-transparent border-0"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}
        {notice && (
          <ToastBanner
            tone="success"
            message={notice}
            onDismiss={() => setNotice(null)}
          />
        )}
      </section>

      {/* 4-Column Operational Status Strip */}
      <section className="border border-[#e3e4df] rounded-xl grid grid-cols-2 lg:grid-cols-4 gap-px bg-[#e3e4df] overflow-hidden">
        <div className="bg-white p-4 sm:p-5">
          <div className="text-xs font-medium text-[#6e737d]">
            Ready to Download
          </div>
          <div className="mt-1 text-xl sm:text-2xl font-display font-bold font-mono tabular-nums text-[#15803d]">
            {stats.readyCount}
          </div>
          <div className="mt-0.5 text-xs text-[#6e737d] font-mono tabular-nums">
            {formatBytes(stats.totalBytes)} MP4s · {stats.approvedCount} approved
          </div>
        </div>

        <div className="bg-white p-4 sm:p-5">
          <div className="text-xs font-medium text-[#6e737d]">
            In Queue
          </div>
          <div className="mt-1 text-xl sm:text-2xl font-display font-bold font-mono tabular-nums text-[#121316]">
            {stats.pendingCount}
          </div>
          <div className="mt-0.5 text-xs text-[#6e737d]">
            {activeJob
              ? `Running #${String(activeJob.videoNumber).padStart(2, "0")}`
              : "Strict 1–60 sequence"}
          </div>
        </div>

        <div className="bg-white p-4 sm:p-5">
          <div className="text-xs font-medium text-[#6e737d]">
            Needs Attention
          </div>
          <div
            className={`mt-1 text-xl sm:text-2xl font-display font-bold font-mono tabular-nums ${
              stats.failedCount > 0 ? "text-[#b91c1c]" : "text-[#121316]"
            }`}
          >
            {stats.failedCount}
          </div>
          <div className="mt-0.5 text-xs text-[#6e737d]">
            {stats.failedCount > 0
              ? "Safe retry preserves order"
              : "No failed jobs"}
          </div>
        </div>

        <div className="bg-white p-4 sm:p-5">
          <div className="text-xs font-medium text-[#6e737d] flex items-center gap-1">
            <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Next Scheduled Run</span>
          </div>
          <div className="mt-1 text-base sm:text-lg font-display font-bold font-mono tabular-nums text-[#121316] truncate">
            {nextScheduleInfo.headline}
          </div>
          <div className="mt-0.5 text-xs text-[#6e737d] truncate">
            {nextScheduleInfo.detail}
          </div>
        </div>
      </section>

      {/* Today's Scheduled Pair — Unified Split Surface (No Card-in-Card Nesting) */}
      <section className="bg-white border border-[#e3e4df] rounded-xl overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-[#e3e4df] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-display font-semibold text-[#121316]">
              Today&apos;s Scheduled Pair · Day {todaysPair[0]?.day || 1} of 30
            </h2>
            <p className="text-xs text-[#6e737d]">
              Two daily 9:16 videos in numbered sequence.
            </p>
          </div>
          <StudioButton
            variant="secondary"
            size="sm"
            icon={<RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />}
            onClick={() => fetchState(false)}
          >
            Refresh
          </StudioButton>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#e3e4df]">
          {todaysPair.map((job) => {
            const slotTime =
              job.slotOfDay === 1
                ? data.schedule.slot1Time
                : data.schedule.slot2Time;
            const isActiveNow = data.activeJobNumber === job.videoNumber;

            return (
              <article
                key={job.videoNumber}
                className="p-4 sm:p-5 space-y-3 hover:bg-[#fafaf8]/60 transition-colors"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    {job.thumbnailUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          openTheaterModal(job.videoNumber, Boolean(job.mp4Url))
                        }
                        aria-label={`Preview Video #${String(job.videoNumber).padStart(2, "0")}`}
                        className="w-10 aspect-[9/16] rounded-md border border-[#e3e4df] bg-[#faf8f2] overflow-hidden shrink-0 cursor-pointer hover:border-[#15803d] transition-colors"
                      >
                        <img
                          src={job.thumbnailUrl}
                          alt={`Video ${job.videoNumber} thumbnail`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </button>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs text-[#6e737d] font-mono tabular-nums">
                        Video #{String(job.videoNumber).padStart(2, "0")} · Slot{" "}
                        {job.slotOfDay} ({slotTime})
                      </div>
                      <h3 className="mt-1 text-base font-display font-semibold text-[#121316] leading-snug">
                        {job.topic}
                      </h3>
                    </div>
                  </div>
                  <ShortsStatusIndicator
                    status={job.status}
                    isActiveNow={isActiveNow}
                    compact
                  />
                </div>

                <WorkflowStepper
                  status={job.status}
                  isActiveNow={isActiveNow}
                  hasScenes={job.scenes.length > 0}
                  hasMp4={Boolean(job.mp4Url)}
                  qaPassed={job.qaPassed}
                  compact
                />

                <p className="text-xs text-[#4a4e57] leading-relaxed">
                  {job.description}
                </p>

                <div className="text-xs text-[#6e737d] font-mono tabular-nums flex flex-wrap gap-x-2.5 gap-y-1">
                  <span>{job.outputFilename}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Javi &amp;{" "}
                    {job.companionName ||
                      (job.videoNumber % 2 === 0 ? "Maya" : "Alex")}
                  </span>
                  {job.durationSec ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{job.durationSec.toFixed(1)}s</span>
                    </>
                  ) : (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>~{job.targetDurationSec || 45}s</span>
                    </>
                  )}
                  {job.width && job.height && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {job.width}×{job.height}
                      </span>
                    </>
                  )}
                  {job.fileSizeBytes && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{formatBytes(job.fileSizeBytes)}</span>
                    </>
                  )}
                </div>

                {job.lastError && (
                  <div className="p-2.5 rounded-lg bg-[#fef2f2] border border-[#fecaca] text-xs text-[#991b1b]">
                    {job.lastError}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {job.mp4Url && (
                    <StudioButton
                      variant="accent"
                      size="sm"
                      className="flex-1 sm:flex-none"
                      loading={downloadingKey === job.outputFilename}
                      icon={<Download className="w-3.5 h-3.5" aria-hidden="true" />}
                      onClick={() => handleDownloadMp4(job)}
                    >
                      Download MP4 Alone
                    </StudioButton>
                  )}

                  {job.status !== "approved" && (
                    <StudioButton
                      variant={
                        job.status === "ready_to_download" || job.mp4Url
                          ? "secondary"
                          : "primary"
                      }
                      size="sm"
                      className={
                        job.status === "ready_to_download" || job.mp4Url
                          ? ""
                          : "flex-1 sm:flex-none"
                      }
                      disabled={mutating || isBusy}
                      loading={isActiveNow}
                      icon={
                        job.status === "failed" ? (
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <Play className="w-3.5 h-3.5" aria-hidden="true" />
                        )
                      }
                      onClick={() => handleRequestGenerate(job)}
                    >
                      {job.status === "failed"
                        ? "Retry"
                        : job.status === "ready_to_download" || job.mp4Url
                        ? "Regenerate"
                        : "Generate Now"}
                    </StudioButton>
                  )}

                  <StudioButton
                    variant="secondary"
                    size="sm"
                    icon={<Eye className="w-3.5 h-3.5" aria-hidden="true" />}
                    onClick={() => openTheaterModal(job.videoNumber, false)}
                  >
                    Preview
                  </StudioButton>

                  <StudioButton
                    variant="ghost"
                    size="sm"
                    onClick={() => openVideoInspector(job.videoNumber)}
                  >
                    Details
                  </StudioButton>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Main Production Queue + Pinned Desktop Video Detail Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Numbered 1–60 Production Queue */}
        <section className="lg:col-span-7 bg-white border border-[#e3e4df] rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-[#e3e4df] space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-display font-semibold text-[#121316]">
                  Production Queue (Videos 01–60)
                </h2>
                <p className="text-xs text-[#6e737d]">
                  Select any topic to inspect its script, 9:16 video preview, quality audit, or download.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label="Queue status filter"
                className="flex flex-wrap gap-1 p-1 bg-[#f1f2ef] rounded-lg"
              >
                {(
                  [
                    { id: "all", label: "All 60" },
                    { id: "ready", label: `Ready (${stats.readyCount})` },
                    { id: "pending", label: `Pending (${stats.pendingCount})` },
                    { id: "failed", label: `Failed (${stats.failedCount})` },
                  ] as Array<{ id: QueueFilter; label: string }>
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={filter === tab.id}
                    onClick={() => setFilter(tab.id)}
                    className={`min-h-[34px] px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      filter === tab.id
                        ? "bg-white text-[#121316] shadow-xs"
                        : "text-[#6e737d] hover:text-[#121316]"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="relative flex-1 sm:max-w-[240px]">
                <Search
                  className="w-4 h-4 text-[#6e737d] absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search #01–60 or Day…"
                  aria-label="Search videos"
                  className="min-h-[40px] sm:min-h-[36px] w-full pl-9 pr-3 py-1.5 text-xs sm:text-sm border border-[#e3e4df] rounded-lg bg-[#fafaf8] focus:bg-white text-[#121316] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#15803d]"
                />
              </div>
            </div>
          </div>

          {filteredJobs.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No videos match this filter"
                description="Clear your search query or switch back to All 60 to see the full sequence."
                action={
                  <StudioButton
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setFilter("all");
                      setSearch("");
                    }}
                  >
                    Reset Filter
                  </StudioButton>
                }
              />
            </div>
          ) : (
            <>
              {/* Desktop Compact Data Table (md+) */}
              <div className="hidden md:block max-h-[720px] overflow-y-auto studio-scroll">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 z-10 bg-[#fafaf8] border-b border-[#e3e4df] text-[11px] font-semibold text-[#6e737d]">
                    <tr>
                      <th className="py-2.5 pl-4 pr-2 w-12">#</th>
                      <th className="py-2.5 px-2 whitespace-nowrap">Schedule</th>
                      <th className="py-2.5 px-2">Topic &amp; Output</th>
                      <th className="py-2.5 px-2 whitespace-nowrap">Status</th>
                      <th className="py-2.5 px-2 text-right whitespace-nowrap">
                        Specs
                      </th>
                      <th className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap">
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e3e4df] text-xs">
                    {filteredJobs.map((job) => {
                      const isSelected = selectedVideoNum === job.videoNumber;
                      const isActiveNow = data.activeJobNumber === job.videoNumber;

                      return (
                        <tr
                          key={job.videoNumber}
                          onClick={() => openVideoInspector(job.videoNumber)}
                          className={`queue-row-auto cursor-pointer transition-colors ${
                            isSelected
                              ? "bg-[#ecfdf5]/60"
                              : "hover:bg-[#fafaf8]"
                          }`}
                        >
                          <td className="py-3 pl-4 pr-2 font-mono tabular-nums font-bold text-[#121316] align-top">
                            {String(job.videoNumber).padStart(2, "0")}
                          </td>
                          <td className="py-3 px-2 font-mono tabular-nums text-[#6e737d] whitespace-nowrap align-top">
                            D{job.day} · S{job.slotOfDay}
                          </td>
                          <td className="py-3 px-2 min-w-0 max-w-[260px] align-top">
                            <div className="font-semibold text-[#121316] truncate">
                              {job.topic}
                            </div>
                            <div className="text-[11px] font-mono text-[#6e737d] truncate mt-0.5">
                              {job.outputFilename} · Javi &amp;{" "}
                              {job.companionName ||
                                (job.videoNumber % 2 === 0 ? "Maya" : "Alex")}
                            </div>
                          </td>
                          <td className="py-3 px-2 whitespace-nowrap align-top">
                            <ShortsStatusIndicator
                              status={job.status}
                              isActiveNow={isActiveNow}
                              compact
                            />
                          </td>
                          <td className="py-3 px-2 text-right font-mono tabular-nums text-[#4a4e57] whitespace-nowrap align-top">
                            {job.durationSec
                              ? `${job.durationSec.toFixed(1)}s · ${formatBytes(
                                  job.fileSizeBytes
                                )}`
                              : `9:16 · ~${job.targetDurationSec || 45}s`}
                          </td>
                          <td
                            className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap align-top"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  openTheaterModal(job.videoNumber, false)
                                }
                                aria-label={`Preview Video #${String(job.videoNumber).padStart(2, "0")}`}
                                title={`Preview Video #${String(job.videoNumber).padStart(2, "0")}`}
                                className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center px-2 py-1 text-[#121316] bg-white hover:bg-[#f1f2ef] border border-[#e3e4df] rounded-md cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                              {job.mp4Url && (
                                <button
                                  type="button"
                                  disabled={downloadingKey === job.outputFilename}
                                  onClick={() => handleDownloadMp4(job)}
                                  aria-label={`Download ${job.outputFilename} alone`}
                                  title={`Download ${job.outputFilename} alone (single MP4 file)`}
                                  className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center px-2 py-1 text-white bg-[#15803d] hover:bg-[#166534] rounded-md cursor-pointer"
                                >
                                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              )}
                              {job.status !== "approved" && (
                                <button
                                  type="button"
                                  disabled={mutating || isBusy}
                                  onClick={() => handleRequestGenerate(job)}
                                  className="min-h-[32px] px-2.5 py-1 text-xs font-semibold text-[#121316] bg-white hover:bg-[#f1f2ef] disabled:text-[#9ca0a8] border border-[#e3e4df] rounded-md whitespace-nowrap cursor-pointer"
                                >
                                  {isActiveNow
                                    ? "Running"
                                    : job.status === "failed"
                                    ? "Retry"
                                    : job.status === "ready_to_download" ||
                                      job.mp4Url ||
                                      job.vaultSaved
                                    ? "Redo"
                                    : "Generate"}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked Queue Cards (<md) — Zero Horizontal Scroll */}
              <div className="md:hidden divide-y divide-[#e3e4df] max-h-[640px] overflow-y-auto">
                {filteredJobs.map((job) => {
                  const isSelected = selectedVideoNum === job.videoNumber;
                  const isActiveNow = data.activeJobNumber === job.videoNumber;

                  return (
                    <div
                      key={job.videoNumber}
                      onClick={() => openVideoInspector(job.videoNumber)}
                      className={`queue-row-auto p-3.5 space-y-2.5 cursor-pointer transition-colors ${
                        isSelected ? "bg-[#ecfdf5]/50" : "active:bg-[#fafaf8]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 text-xs font-mono tabular-nums text-[#6e737d]">
                            <span className="font-bold text-[#121316]">
                              #{String(job.videoNumber).padStart(2, "0")}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              Day {job.day} Slot {job.slotOfDay}
                            </span>
                          </div>
                          <div className="mt-1 text-sm font-semibold text-[#121316] leading-snug">
                            {job.topic}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <ShortsStatusIndicator
                            status={job.status}
                            isActiveNow={isActiveNow}
                            compact
                          />
                          <ChevronRight
                            className="w-4 h-4 text-[#6e737d]"
                            aria-hidden="true"
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono tabular-nums text-[#6e737d] truncate">
                          {job.durationSec
                            ? `${job.durationSec.toFixed(1)}s · ${formatBytes(
                                job.fileSizeBytes
                              )}`
                            : `~${job.targetDurationSec || 45}s · Javi & ${
                                job.companionName ||
                                (job.videoNumber % 2 === 0 ? "Maya" : "Alex")
                              }`}
                        </span>

                        <div
                          className="flex items-center gap-1.5 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <StudioButton
                            variant="secondary"
                            size="sm"
                            icon={<Eye className="w-3.5 h-3.5" aria-hidden="true" />}
                            onClick={() =>
                              openTheaterModal(job.videoNumber, false)
                            }
                          >
                            Preview
                          </StudioButton>
                          {job.mp4Url && (
                            <StudioButton
                              variant="accent"
                              size="sm"
                              loading={downloadingKey === job.outputFilename}
                              icon={
                                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                              }
                              onClick={() => handleDownloadMp4(job)}
                            >
                              MP4 Alone
                            </StudioButton>
                          )}
                          {job.status !== "approved" && (
                            <StudioButton
                              variant="secondary"
                              size="sm"
                              disabled={mutating || isBusy}
                              loading={isActiveNow}
                              onClick={() => handleRequestGenerate(job)}
                            >
                              {job.status === "failed"
                                ? "Retry"
                                : job.status === "ready_to_download" ||
                                  job.mp4Url ||
                                  job.vaultSaved
                                ? "Redo"
                                : "Generate"}
                            </StudioButton>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </section>

        {/* Desktop Pinned Video Detail Inspector */}
        <aside className="hidden lg:block lg:col-span-5 lg:sticky lg:top-20 bg-white border border-[#e3e4df] rounded-xl overflow-hidden max-h-[calc(100vh-6rem)]">
          {selectedJob && (
            <ShortsDetailPanel
              job={selectedJob}
              schedule={data.schedule}
              activeJobNumber={data.activeJobNumber}
              mutating={mutating}
              downloadingKey={downloadingKey}
              onRequestGenerate={handleRequestGenerate}
              onApprove={handleApproveVideo}
              onDownloadMp4={handleDownloadMp4}
              onRestoreMp4={handleRestoreMp4}
              onOpenTheater={openTheaterModal}
            />
          )}
        </aside>
      </div>

      {/* Mobile / Tablet Responsive Detail Drawer */}
      {mobileDetailOpen && selectedJob && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-black/50 flex flex-col justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={`Video ${selectedJob.videoNumber} details`}
          onClick={() => setMobileDetailOpen(false)}
        >
          <div
            className="bg-white rounded-t-2xl border-t border-[#e3e4df] max-h-[92vh] flex flex-col overflow-hidden pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pt-2 pb-1 flex justify-center shrink-0">
              <div className="w-10 h-1 rounded-full bg-[#cdd0c8]" />
            </div>
            <ShortsDetailPanel
              job={selectedJob}
              schedule={data.schedule}
              activeJobNumber={data.activeJobNumber}
              mutating={mutating}
              downloadingKey={downloadingKey}
              onRequestGenerate={handleRequestGenerate}
              onApprove={handleApproveVideo}
              onDownloadMp4={handleDownloadMp4}
              onRestoreMp4={handleRestoreMp4}
              onOpenTheater={openTheaterModal}
              onCloseMobile={() => setMobileDetailOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Full-Screen 9:16 Video Preview Theater */}
      <ShortsPreviewModal
        open={previewModalOpen}
        jobs={data.jobs}
        currentVideoNumber={selectedVideoNum}
        onlyRendered={previewModalOnlyRendered}
        schedule={data.schedule}
        activeJobNumber={data.activeJobNumber}
        mutating={mutating}
        downloadingKey={downloadingKey}
        onSelectVideo={(num) => setSelectedVideoNum(num)}
        onToggleOnlyRendered={(next) => {
          setPreviewModalOnlyRendered(next);
          if (next) {
            const firstRendered = data.jobs.find((j) => Boolean(j.mp4Url));
            if (
              firstRendered &&
              !data.jobs.find((j) => j.videoNumber === selectedVideoNum)?.mp4Url
            ) {
              setSelectedVideoNum(firstRendered.videoNumber);
            }
          }
        }}
        onRequestGenerate={handleRequestGenerate}
        onApprove={handleApproveVideo}
        onDownloadMp4={handleDownloadMp4}
        onRestoreMp4={handleRestoreMp4}
        readyDownload={readyDownload}
        onClose={() => setPreviewModalOpen(false)}
      />

      {/* Confirmation Dialogs for Destructive / Overwrite Actions */}
      <ConfirmDialog
        open={Boolean(confirmRegenJob)}
        title={
          confirmRegenJob
            ? `Regenerate already-saved Video #${String(
                confirmRegenJob.videoNumber
              ).padStart(2, "0")}?`
            : ""
        }
        description={
          confirmRegenJob
            ? `Video #${String(confirmRegenJob.videoNumber).padStart(
                2,
                "0"
              )} (${confirmRegenJob.outputFilename}) is already generated and saved. Regenerating will replace the saved script and MP4 file.`
            : ""
        }
        confirmLabel="Regenerate MP4"
        confirmVariant="primary"
        busy={mutating}
        onCancel={() => setConfirmRegenJob(null)}
        onConfirm={() => {
          const num = confirmRegenJob?.videoNumber;
          setConfirmRegenJob(null);
          if (num) executeGenerateVideo(num, true);
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingCharFile)}
        title="Replace locked JAVI character reference?"
        description="Replacing the approved JAVI character reference image updates the visual identity used for future Shorts. Existing rendered MP4 files remain unchanged."
        confirmLabel="Replace Reference"
        confirmVariant="primary"
        busy={mutating}
        onCancel={() => setPendingCharFile(null)}
        onConfirm={() => {
          if (pendingCharFile) executeUploadCharacter(pendingCharFile);
        }}
      />
    </div>
  );
}
