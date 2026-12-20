import type { User } from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { OperationType, db, handleFirestoreError } from "../lib/firebase";
import type {
  CaptionCue,
  Project,
  Scene,
  ShortsQaCheck,
  ShortsScenePlan,
  ShortsScheduleConfig,
  ShortsVideoJob,
} from "../types/studio";

export interface SavedFirestoreShortDoc {
  ownerId: string;
  videoNumber: number;
  day: number;
  slotOfDay: 1 | 2;
  topic: string;
  description: string;
  fileSlug: string;
  outputFilename: string;
  companionId?: "char-alex" | "char-maya";
  companionName?: "Alex" | "Maya";
  targetDurationSec?: number;
  status: "script_generated" | "scenes_generated" | "failed" | "ready_to_download" | "approved";
  attempts: number;
  lastError: string | null;
  scriptTitle: string | null;
  hookSummary: string | null;
  researchSummary: string | null;
  scenes: ShortsScenePlan[];
  durationSec: number | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  videoCodec: string | null;
  audioCodec: string | null;
  fileSizeBytes: number | null;
  qaPassed: boolean;
  qaChecks: ShortsQaCheck[];
  completedAt: string | null;
  approvedAt: string | null;
}

export interface SavedFirestoreScheduleDoc {
  ownerId: string;
  enabled: boolean;
  paused: boolean;
  prototypeApproved: boolean;
  characterApproved: boolean;
  timezone: string;
  slot1Time: string;
  slot2Time: string;
  lastRunSlotKey: string | null;
}

function shortDocId(videoNumber: number): string {
  return `v_${String(videoNumber).padStart(2, "0")}`;
}

function clampStr(val: string | null | undefined, maxLen: number): string | null {
  if (val === null || val === undefined) return null;
  const s = String(val);
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

function sanitizeScenesForFirestore(scenes: ShortsScenePlan[]): ShortsScenePlan[] {
  return (Array.isArray(scenes) ? scenes : []).slice(0, 26).map((sc, idx) => ({
    id: String(sc.id || `sc_${idx + 1}`).slice(0, 64),
    order: typeof sc.order === "number" ? sc.order : idx + 1,
    title: String(sc.title || `Scene ${idx + 1}`).slice(0, 160),
    narration: String(sc.narration || "").slice(0, 1200),
    durationSec: typeof sc.durationSec === "number" ? sc.durationSec : 6,
    startSec: typeof sc.startSec === "number" ? sc.startSec : idx * 6,
    endSec: typeof sc.endSec === "number" ? sc.endSec : (idx + 1) * 6,
    visualType: String(sc.visualType || "diagram_flow").slice(0, 64),
    characterAction: String(sc.characterAction || "explaining").slice(0, 64),
    characterEmotion: String(sc.characterEmotion || "happy").slice(0, 64),
    cameraMotion: String(sc.cameraMotion || "static").slice(0, 64),
    transition: String(sc.transition || "fade").slice(0, 32),
    sfx: String(sc.sfx || "none").slice(0, 32),
    headline: String(sc.headline || sc.title || "").slice(0, 200),
    diagramLabels: (Array.isArray(sc.diagramLabels) ? sc.diagramLabels : [])
      .slice(0, 6)
      .map((l) => String(l).slice(0, 80)),
    visualMetaphor: String(sc.visualMetaphor || "").slice(0, 300),
    visualInstructions: String(sc.visualInstructions || "").slice(0, 500),
    ...(sc.componentPhotoQuery
      ? { componentPhotoQuery: String(sc.componentPhotoQuery).slice(0, 120) }
      : {}),
    ...(typeof sc.audioDurationSec === "number" && Number.isFinite(sc.audioDurationSec)
      ? { audioDurationSec: sc.audioDurationSec }
      : {}),
    ...(sc.speaker ? { speaker: sc.speaker } : {}),
    ...(sc.speakerName ? { speakerName: String(sc.speakerName).slice(0, 40) } : {}),
    ...(sc.companionAction
      ? { companionAction: String(sc.companionAction).slice(0, 64) }
      : {}),
    ...(sc.companionEmotion
      ? { companionEmotion: String(sc.companionEmotion).slice(0, 64) }
      : {}),
  }));
}

function sanitizeQaForFirestore(qaChecks: ShortsQaCheck[]): ShortsQaCheck[] {
  return (Array.isArray(qaChecks) ? qaChecks : []).slice(0, 15).map((q, idx) => ({
    id: String(q.id || `qa_${idx + 1}`).slice(0, 64),
    label: String(q.label || "Check").slice(0, 160),
    passed: Boolean(q.passed),
    detail: String(q.detail || "").slice(0, 240),
  }));
}

export function isPersistableStatus(
  status: ShortsVideoJob["status"]
): status is SavedFirestoreShortDoc["status"] {
  return (
    status === "script_generated" ||
    status === "scenes_generated" ||
    status === "failed" ||
    status === "ready_to_download" ||
    status === "approved"
  );
}

const ensureUserInFlight = new Map<string, Promise<void>>();
const confirmedAccountDocs = new Set<string>();

export async function ensureUserAccountDocs(user: User): Promise<void> {
  if (confirmedAccountDocs.has(user.uid)) {
    return;
  }

  const existingPromise = ensureUserInFlight.get(user.uid);
  if (existingPromise) {
    return existingPromise;
  }

  const run = (async () => {
    const userPath = `users/${user.uid}`;
    const userRef = doc(db, "users", user.uid);

    let userSnap;
    try {
      userSnap = await getDoc(userRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, userPath);
    }

    if (!userSnap.exists()) {
      try {
        await setDoc(userRef, {
          uid: user.uid,
          displayName: (user.displayName || "JAVI Creator").slice(0, 120),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, userPath);
      }
    } else if (userSnap.data()?.uid !== user.uid) {
      console.warn(
        `Parent user doc users/${user.uid} has mismatched/missing uid field:`,
        typeof userSnap.data()?.uid
      );
    }

    if (user.email) {
      const profilePath = `users/${user.uid}/private/profile`;
      const profileRef = doc(db, "users", user.uid, "private", "profile");
      let profileSnap;
      try {
        profileSnap = await getDoc(profileRef);
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, profilePath);
      }

      if (!profileSnap.exists()) {
        try {
          await setDoc(profileRef, {
            ownerId: user.uid,
            email: user.email.slice(0, 254),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, profilePath);
        }
      }
    }

    confirmedAccountDocs.add(user.uid);
  })();

  ensureUserInFlight.set(user.uid, run);
  try {
    await run;
  } finally {
    ensureUserInFlight.delete(user.uid);
  }
}

export async function loadUserShortsLibrary(uid: string): Promise<{
  shorts: SavedFirestoreShortDoc[];
  schedule: SavedFirestoreScheduleDoc | null;
}> {
  const shortsPath = `users/${uid}/shorts`;
  const configPath = `users/${uid}/shortsConfig/settings`;

  let shorts: SavedFirestoreShortDoc[] = [];
  try {
    const q = query(
      collection(db, "users", uid, "shorts"),
      where("ownerId", "==", uid),
      limit(60)
    );
    const snap = await getDocs(q);
    shorts = snap.docs.map((d) => d.data() as SavedFirestoreShortDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, shortsPath);
  }

  let schedule: SavedFirestoreScheduleDoc | null = null;
  try {
    const cfgSnap = await getDoc(doc(db, "users", uid, "shortsConfig", "settings"));
    if (cfgSnap.exists()) {
      schedule = cfgSnap.data() as SavedFirestoreScheduleDoc;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, configPath);
  }

  return { shorts, schedule };
}

export async function saveShortToFirestore(
  user: User,
  job: ShortsVideoJob
): Promise<void> {
  if (!isPersistableStatus(job.status)) return;

  await ensureUserAccountDocs(user);

  const docId = shortDocId(job.videoNumber);
  const docPath = `users/${user.uid}/shorts/${docId}`;
  const docRef = doc(db, "users", user.uid, "shorts", docId);

  let existingSnap;
  try {
    existingSnap = await getDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }

  const sanitizedScenes = sanitizeScenesForFirestore(job.scenes);
  const sanitizedQa = sanitizeQaForFirestore(job.qaChecks);

  if (existingSnap.exists()) {
    const existingData = existingSnap.data() as SavedFirestoreShortDoc;
    // Respect terminal approved lock in Firestore
    if (existingData.status === "approved") {
      return;
    }

    if (existingData.status === "ready_to_download" && job.status === "approved") {
      try {
        await updateDoc(docRef, {
          status: "approved",
          approvedAt: clampStr(job.approvedAt || new Date().toISOString(), 40),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, docPath);
      }
      return;
    }

    const updatePayload = {
      status: job.status,
      companionId: clampStr(job.companionId, 64),
      companionName: clampStr(job.companionName, 40),
      targetDurationSec:
        typeof job.targetDurationSec === "number" &&
        Number.isFinite(job.targetDurationSec)
          ? job.targetDurationSec
          : null,
      attempts: Math.max(
        0,
        Math.min(500, Math.round(Number.isFinite(job.attempts) ? job.attempts : 0))
      ),
      lastError:
        job.status === "ready_to_download" || job.status === "approved"
          ? null
          : clampStr(job.lastError, 500),
      scriptTitle: clampStr(job.scriptTitle, 200),
      hookSummary: clampStr(job.hookSummary, 600),
      researchSummary: clampStr(job.researchSummary, 4000),
      scenes: sanitizedScenes,
      durationSec:
        typeof job.durationSec === "number" && Number.isFinite(job.durationSec)
          ? job.durationSec
          : null,
      width:
        typeof job.width === "number" && Number.isFinite(job.width)
          ? Math.round(job.width)
          : null,
      height:
        typeof job.height === "number" && Number.isFinite(job.height)
          ? Math.round(job.height)
          : null,
      fps:
        typeof job.fps === "number" && Number.isFinite(job.fps)
          ? Math.round(job.fps)
          : null,
      videoCodec: clampStr(job.videoCodec, 32),
      audioCodec: clampStr(job.audioCodec, 32),
      fileSizeBytes:
        typeof job.fileSizeBytes === "number" && Number.isFinite(job.fileSizeBytes)
          ? Math.round(job.fileSizeBytes)
          : null,
      qaPassed: Boolean(job.qaPassed),
      qaChecks: sanitizedQa,
      completedAt: clampStr(job.completedAt, 40),
      updatedAt: serverTimestamp(),
    };

    try {
      await updateDoc(docRef, updatePayload);
    } catch (error) {
      const allowedKeys = new Set([
        "ownerId", "videoNumber", "day", "slotOfDay", "topic", "description",
        "fileSlug", "outputFilename", "companionId", "companionName", "targetDurationSec",
        "status", "attempts", "lastError", "scriptTitle", "hookSummary",
        "researchSummary", "scenes", "durationSec", "width", "height", "fps",
        "videoCodec", "audioCodec", "fileSizeBytes", "qaPassed", "qaChecks",
        "completedAt", "approvedAt", "createdAt", "updatedAt",
      ]);
      const requiredKeys = [
        "ownerId", "videoNumber", "day", "slotOfDay", "topic", "description",
        "fileSlug", "outputFilename", "status", "attempts", "scenes",
        "qaPassed", "qaChecks", "createdAt", "updatedAt",
      ];
      const existingRecord = existingSnap.data() as Record<string, unknown>;
      const existingKeys = Object.keys(existingRecord);
      const extraKeys = existingKeys.filter((k) => !allowedKeys.has(k));
      const missingKeys = requiredKeys.filter((k) => !(k in existingRecord));
      let parentInfo = "parentUnchecked";
      try {
        const pSnap = await getDoc(doc(db, "users", user.uid));
        const pData = pSnap.data() as Record<string, unknown> | undefined;
        parentInfo = `parentExists=${pSnap.exists()} parentUidOk=${
          pData?.uid === user.uid
        } parentKeys=${JSON.stringify(Object.keys(pData || {}))}`;
      } catch (pErr) {
        parentInfo = `parentGetErr=${pErr instanceof Error ? pErr.message : String(pErr)}`;
      }
      const createdAtIsTs = Boolean(
        existingRecord.createdAt &&
          typeof (existingRecord.createdAt as { toMillis?: unknown }).toMillis === "function"
      );
      const baseMsg = error instanceof Error ? error.message : String(error);
      const diag = `existingStatus=${String(existingRecord.status)} incomingStatus=${
        job.status
      } createdAtTs=${createdAtIsTs} ${parentInfo} day=${String(
        existingRecord.day
      )} slot=${String(existingRecord.slotOfDay)} topicLen=${
        String(existingRecord.topic || "").length
      } descLen=${String(existingRecord.description || "").length} slugLen=${
        String(existingRecord.fileSlug || "").length
      } outLen=${String(existingRecord.outputFilename || "").length} scenes=${
        sanitizedScenes.length
      } qa=${sanitizedQa.length} extraKeys=${JSON.stringify(
        extraKeys
      )} missingKeys=${JSON.stringify(missingKeys)}`;
      handleFirestoreError(new Error(`${baseMsg} [${diag}]`), OperationType.UPDATE, docPath);
    }
    return;
  }

  try {
    await setDoc(docRef, {
      ownerId: user.uid,
      videoNumber: job.videoNumber,
      day: job.day,
      slotOfDay: job.slotOfDay,
      topic: job.topic.slice(0, 200),
      description: job.description.slice(0, 600),
      fileSlug: job.fileSlug.slice(0, 120),
      outputFilename: job.outputFilename.slice(0, 140),
      companionId: clampStr(job.companionId, 64),
      companionName: clampStr(job.companionName, 40),
      targetDurationSec:
        typeof job.targetDurationSec === "number" &&
        Number.isFinite(job.targetDurationSec)
          ? job.targetDurationSec
          : null,
      status: job.status,
      attempts: Math.max(
        0,
        Math.min(500, Math.round(Number.isFinite(job.attempts) ? job.attempts : 0))
      ),
      lastError:
        job.status === "ready_to_download" || job.status === "approved"
          ? null
          : clampStr(job.lastError, 500),
      scriptTitle: clampStr(job.scriptTitle, 200),
      hookSummary: clampStr(job.hookSummary, 600),
      researchSummary: clampStr(job.researchSummary, 4000),
      scenes: sanitizedScenes,
      durationSec:
        typeof job.durationSec === "number" && Number.isFinite(job.durationSec)
          ? job.durationSec
          : null,
      width:
        typeof job.width === "number" && Number.isFinite(job.width)
          ? Math.round(job.width)
          : null,
      height:
        typeof job.height === "number" && Number.isFinite(job.height)
          ? Math.round(job.height)
          : null,
      fps:
        typeof job.fps === "number" && Number.isFinite(job.fps)
          ? Math.round(job.fps)
          : null,
      videoCodec: clampStr(job.videoCodec, 32),
      audioCodec: clampStr(job.audioCodec, 32),
      fileSizeBytes:
        typeof job.fileSizeBytes === "number" && Number.isFinite(job.fileSizeBytes)
          ? Math.round(job.fileSizeBytes)
          : null,
      qaPassed: Boolean(job.qaPassed),
      qaChecks: sanitizedQa,
      completedAt: clampStr(job.completedAt, 40),
      approvedAt: clampStr(job.approvedAt, 40),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function saveScheduleConfigToFirestore(
  user: User,
  schedule: ShortsScheduleConfig
): Promise<void> {
  await ensureUserAccountDocs(user);

  const docPath = `users/${user.uid}/shortsConfig/settings`;
  const docRef = doc(db, "users", user.uid, "shortsConfig", "settings");

  let existingSnap;
  try {
    existingSnap = await getDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }

  const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
  const slot1Time = hhmm.test(schedule.slot1Time) ? schedule.slot1Time : "10:00";
  const slot2Time = hhmm.test(schedule.slot2Time) ? schedule.slot2Time : "18:00";

  if (existingSnap.exists()) {
    try {
      await updateDoc(docRef, {
        enabled: Boolean(schedule.enabled),
        paused: Boolean(schedule.paused),
        prototypeApproved: Boolean(schedule.prototypeApproved),
        characterApproved: Boolean(schedule.characterApproved),
        timezone: (schedule.timezone || "Africa/Douala").slice(0, 64),
        slot1Time,
        slot2Time,
        lastRunSlotKey: clampStr(schedule.lastRunSlotKey, 64),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    }
    return;
  }

  try {
    await setDoc(docRef, {
      ownerId: user.uid,
      enabled: Boolean(schedule.enabled),
      paused: Boolean(schedule.paused),
      prototypeApproved: Boolean(schedule.prototypeApproved),
      characterApproved: Boolean(schedule.characterApproved),
      timezone: (schedule.timezone || "Africa/Douala").slice(0, 64),
      slot1Time,
      slot2Time,
      lastRunSlotKey: clampStr(schedule.lastRunSlotKey, 64),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export interface SavedFirestoreProjectDoc {
  ownerId: string;
  id: string;
  name: string;
  topic: string;
  audience: string;
  mode: Project["mode"];
  automationLevel: Project["automationLevel"];
  aspectRatio: Project["aspectRatio"];
  resolution: Project["resolution"];
  fps: Project["fps"];
  platform: Project["platform"];
  visualStyle: Project["visualStyle"];
  characterId: string;
  companionId?: string | null;
  ttsModel: Project["ttsModel"];
  voiceName: Project["voiceName"];
  voiceDirection: string;
  musicMood: Project["musicMood"];
  musicVolume: number;
  captionStyle: Project["captionStyle"];
  captionsEnabled: boolean;
  scenes: Scene[];
  captions: CaptionCue[];
  researchSummary: string | null;
  renderStatus: "draft" | "rendered";
  lastRenderDurationSec: number | null;
  lastRenderWidth: number | null;
  lastRenderHeight: number | null;
  lastRenderFileSizeBytes: number | null;
  lastRenderAt: string | null;
  clientUpdatedAt: string | null;
}

function sanitizeProjectId(rawId: string): string {
  const clean = String(rawId || "proj_1")
    .replace(/[^a-zA-Z0-9_\-]/g, "_")
    .slice(0, 128);
  return clean || "proj_1";
}

function sanitizeProjectScenesForFirestore(scenes: Scene[]): Scene[] {
  return (Array.isArray(scenes) ? scenes : []).slice(0, 50).map((sc, idx) => ({
    id: String(sc.id || `scene_${idx + 1}`).slice(0, 64),
    order: typeof sc.order === "number" ? sc.order : idx + 1,
    title: String(sc.title || `Scene ${idx + 1}`).slice(0, 160),
    narration: String(sc.narration || "").slice(0, 1200),
    durationSec: typeof sc.durationSec === "number" ? sc.durationSec : 5,
    visualType: sc.visualType || "diagram_flow",
    characterAction: sc.characterAction || "explaining",
    characterEmotion: sc.characterEmotion || "happy",
    cameraMotion: sc.cameraMotion || "static",
    transition: sc.transition || "fade",
    sfx: sc.sfx || "none",
    sfxVolume:
      typeof sc.sfxVolume === "number" && Number.isFinite(sc.sfxVolume)
        ? Math.max(0, Math.min(1, sc.sfxVolume))
        : 0.4,
    headline: String(sc.headline || sc.title || "").slice(0, 200),
    diagramLabels: (Array.isArray(sc.diagramLabels) ? sc.diagramLabels : [])
      .slice(0, 8)
      .map((l) => String(l).slice(0, 80)),
    visualMetaphor: String(sc.visualMetaphor || "").slice(0, 300),
    modelVideoPrompt: String(sc.modelVideoPrompt || "").slice(0, 500),
    ...(sc.imagePrompt ? { imagePrompt: String(sc.imagePrompt).slice(0, 400) } : {}),
    ...(sc.componentPhotoQuery
      ? { componentPhotoQuery: String(sc.componentPhotoQuery).slice(0, 120) }
      : {}),
    ...(sc.imageMode ? { imageMode: sc.imageMode } : {}),
    ...(sc.imageSourceLabel
      ? { imageSourceLabel: String(sc.imageSourceLabel).slice(0, 120) }
      : {}),
    ...(typeof sc.audioDurationSec === "number"
      ? { audioDurationSec: sc.audioDurationSec }
      : {}),
    ...(sc.speaker ? { speaker: sc.speaker } : {}),
    ...(sc.speakerName ? { speakerName: String(sc.speakerName).slice(0, 40) } : {}),
    ...(sc.companionAction ? { companionAction: sc.companionAction } : {}),
    ...(sc.companionEmotion ? { companionEmotion: sc.companionEmotion } : {}),
  }));
}

function sanitizeCaptionsForFirestore(captions: CaptionCue[]): CaptionCue[] {
  return (Array.isArray(captions) ? captions : []).slice(0, 450).map((c, idx) => ({
    id: String(c.id || `cap_${idx + 1}`).slice(0, 64),
    sceneId: String(c.sceneId || "").slice(0, 64),
    startSec: typeof c.startSec === "number" ? c.startSec : 0,
    endSec: typeof c.endSec === "number" ? c.endSec : 1,
    text: String(c.text || "").slice(0, 400),
  }));
}

export async function loadUserProjectsFromFirestore(
  uid: string
): Promise<SavedFirestoreProjectDoc[]> {
  const path = `users/${uid}/projects`;
  try {
    const q = query(
      collection(db, "users", uid, "projects"),
      where("ownerId", "==", uid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as SavedFirestoreProjectDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveProjectToFirestore(
  user: User,
  project: Project
): Promise<void> {
  await ensureUserAccountDocs(user);

  const projectId = sanitizeProjectId(project.id);
  const docPath = `users/${user.uid}/projects/${projectId}`;
  const docRef = doc(db, "users", user.uid, "projects", projectId);

  let existingSnap;
  try {
    existingSnap = await getDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }

  const fps: 24 | 25 | 30 =
    project.fps === 25 || project.fps === 30 ? project.fps : 24;
  const aspectRatio: Project["aspectRatio"] =
    project.aspectRatio === "16:9" || project.aspectRatio === "1:1"
      ? project.aspectRatio
      : "9:16";
  const resolution: Project["resolution"] =
    project.resolution === "720p" ? "720p" : "1080p";

  const cleanName = (project.name || "").trim().slice(0, 160) || "Untitled Video";
  const cleanTopic =
    (project.topic || "").trim().slice(0, 300) || cleanName.slice(0, 300);
  const rawVolume = Number(project.musicVolume ?? 0.2);
  const safeMusicVolume = Number.isFinite(rawVolume)
    ? Math.max(0, Math.min(1, rawVolume))
    : 0.2;

  const payload = {
    name: cleanName,
    topic: cleanTopic,
    audience: ((project.audience || "").trim() || "General audience").slice(0, 200),
    mode: String(project.mode || "code_engine").slice(0, 40),
    automationLevel: String(project.automationLevel || "full_auto").slice(0, 40),
    aspectRatio,
    resolution,
    fps,
    platform: String(project.platform || "YouTube Shorts").slice(0, 40),
    visualStyle: String(project.visualStyle || "minimal_line").slice(0, 64),
    characterId: String(project.characterId || "char-javi").slice(0, 128),
    companionId: clampStr(project.companionId, 128),
    ttsModel: String(project.ttsModel || "gemini-3.8-flash-lite-tts").slice(0, 64),
    voiceName: String(project.voiceName || "Puck").slice(0, 40),
    voiceDirection: String(project.voiceDirection || "").slice(0, 300),
    musicMood: String(project.musicMood || "technology").slice(0, 40),
    musicVolume: safeMusicVolume,
    captionStyle: String(project.captionStyle || "bold_box").slice(0, 40),
    captionsEnabled: Boolean(project.captionsEnabled),
    scenes: sanitizeProjectScenesForFirestore(project.scenes),
    captions: sanitizeCaptionsForFirestore(project.captions),
    researchSummary: clampStr(project.researchSummary, 4000),
    renderStatus: project.lastRender ? ("rendered" as const) : ("draft" as const),
    lastRenderDurationSec:
      typeof project.lastRender?.probe?.durationSec === "number"
        ? project.lastRender.probe.durationSec
        : null,
    lastRenderWidth:
      typeof project.lastRender?.probe?.width === "number"
        ? Math.round(project.lastRender.probe.width)
        : null,
    lastRenderHeight:
      typeof project.lastRender?.probe?.height === "number"
        ? Math.round(project.lastRender.probe.height)
        : null,
    lastRenderFileSizeBytes:
      typeof project.lastRender?.probe?.fileSizeBytes === "number"
        ? Math.round(project.lastRender.probe.fileSizeBytes)
        : null,
    lastRenderAt: clampStr(project.lastRender?.renderedAt, 40),
    clientUpdatedAt: clampStr(project.updatedAt || new Date().toISOString(), 40),
  };

  if (existingSnap.exists()) {
    try {
      await updateDoc(docRef, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    }
    return;
  }

  try {
    await setDoc(docRef, {
      ownerId: user.uid,
      id: projectId,
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function deleteProjectFromFirestore(
  user: User,
  rawProjectId: string
): Promise<void> {
  const projectId = sanitizeProjectId(rawProjectId);
  const docPath = `users/${user.uid}/projects/${projectId}`;
  try {
    await deleteDoc(doc(db, "users", user.uid, "projects", projectId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}
