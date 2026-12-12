import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import fs from "fs";
import path from "path";
import {
  AGENT_TELEMETRY_FILE,
  STORAGE_ROOT,
  readJsonStore,
  saveAudioFile,
  saveImageFile,
  writeJsonStore,
} from "./storage.ts";

export const ALLOWED_TTS_MODELS = new Set([
  "gemini-3.8-flash-tts",
  "gemini-3.8-flash-lite-tts",
]);

export const ALLOWED_VOICES = new Set([
  "Puck",
  "Charon",
  "Kore",
  "Fenrir",
  "Zephyr",
]);

export type MonitoredAgentRole =
  | "researcher"
  | "storyboarder"
  | "visual_artist"
  | "voice_actor"
  | "general_manager"
  | "translator";

export interface AiPoolCallOptions {
  agentRole?: MonitoredAgentRole;
  taskLabel?: string;
  modelName?: string;
  maxAttempts?: number;
  apiVersion?: string;
  timeoutMs?: number;
  skipSlotPenaltyOnQuota?: boolean;
}

interface InternalKeySlot {
  slotId: string;
  slotIndex: number;
  label: string;
  envName: string;
  key: string;
  maskedKey: string;
  creditsUsed: number;
  creditBudget: number;
  tokensUsed: number;
  requestsServed: number;
  quotaHits: number;
  cooldownUntilMs: number | null;
  lastUsedAt: string | null;
  lastError: string | null;
}

interface PersistedAgentState {
  role: MonitoredAgentRole;
  requestsCompleted: number;
  requestsFailed: number;
  rotationsTriggered: number;
  promptTokens: number;
  outputTokens: number;
  creditsUsed: number;
  lastModelUsed: string | null;
  lastActiveAt: string | null;
}

interface PersistedQueueItem {
  id: string;
  agentRole: MonitoredAgentRole;
  agentName: string;
  taskLabel: string;
  status: "queued" | "running" | "rotated" | "completed" | "paused" | "failed";
  slotId: string;
  slotLabel: string;
  modelUsed: string;
  attempts: number;
  creditsUsed: number;
  tokensUsed: number;
  startedAt: string;
  completedAt: string | null;
  note: string | null;
}

interface PersistedFailoverEvent {
  id: string;
  timestamp: string;
  agentRole: MonitoredAgentRole;
  fromSlotLabel: string;
  toSlotLabel: string;
  reason: string;
}

interface PersistedTelemetry {
  activeSlotId: string | null;
  slots: Record<
    string,
    {
      maskedKey?: string;
      creditsUsed: number;
      creditBudget: number;
      tokensUsed: number;
      requestsServed: number;
      quotaHits: number;
      cooldownUntilMs: number | null;
      lastUsedAt: string | null;
      lastError: string | null;
    }
  >;
  agents: Record<string, PersistedAgentState>;
  queue: PersistedQueueItem[];
  failoverEvents: PersistedFailoverEvent[];
}

const AGENT_DEFINITIONS: Array<{
  role: MonitoredAgentRole;
  name: string;
  description: string;
  primaryModel: string;
  fallbackModel: string;
}> = [
  {
    role: "researcher",
    name: "Research Agent",
    description: "Google Search grounding, component specs & factual briefs",
    primaryModel: "gemini-4-hydrogen",
    fallbackModel: "gemini-3.1-flash-lite",
  },
  {
    role: "storyboarder",
    name: "Storyboard Agent",
    description: "Structured scenes, pacing, narration & visual prompts",
    primaryModel: "gemini-4-hydrogen",
    fallbackModel: "gemini-3.1-flash-lite",
  },
  {
    role: "visual_artist",
    name: "Image Agent",
    description: "Component photo query derivation & shaded technical SVG diagrams",
    primaryModel: "gemini-4-hydrogen",
    fallbackModel: "gemini-3.1-flash-lite",
  },
  {
    role: "voice_actor",
    name: "Voiceover Agent",
    description: "Gemini speech WAV synthesis & 20 Hz lip-sync envelope",
    primaryModel: "gemini-3.8-flash-tts",
    fallbackModel: "gemini-3.8-flash-lite-tts",
  },
  {
    role: "general_manager",
    name: "General Manager Agent",
    description: "Deliverable verification & targeted auto-restart supervision",
    primaryModel: "gemini-4-hydrogen",
    fallbackModel: "gemini-3.1-flash-lite",
  },
  {
    role: "translator",
    name: "Localization Agent",
    description: "Multi-language narration, titles & diagram translation",
    primaryModel: "gemini-4-hydrogen",
    fallbackModel: "gemini-3.1-flash-lite",
  },
];

function getAgentDisplayName(role: MonitoredAgentRole): string {
  return (
    AGENT_DEFINITIONS.find((d) => d.role === role)?.name || "Specialist Agent"
  );
}

function maskKeyTail(rawKey: string): string {
  const clean = rawKey.trim();
  if (clean.length <= 8) return "Configured";
  return `••••${clean.slice(-4)}`;
}

class AgentPoolManager {
  private slots: InternalKeySlot[] = [];
  private activeSlotIndex = 0;
  private agents = new Map<MonitoredAgentRole, PersistedAgentState>();
  private queue: PersistedQueueItem[] = [];
  private failoverEvents: FailoverEventInternal[] = [];
  private initialized = false;

  private ensureInit(): void {
    if (this.initialized) return;
    this.initialized = true;
    this.loadAndDiscover();
  }

  private createDefaultAgentState(
    role: MonitoredAgentRole
  ): PersistedAgentState {
    return {
      role,
      requestsCompleted: 0,
      requestsFailed: 0,
      rotationsTriggered: 0,
      promptTokens: 0,
      outputTokens: 0,
      creditsUsed: 0,
      lastModelUsed: null,
      lastActiveAt: null,
    };
  }

  public loadAndDiscover(): void {
    const saved = readJsonStore<PersistedTelemetry>(AGENT_TELEMETRY_FILE, {
      activeSlotId: null,
      slots: {},
      agents: {},
      queue: [],
      failoverEvents: [],
    });

    for (const def of AGENT_DEFINITIONS) {
      const existing = saved.agents?.[def.role];
      this.agents.set(
        def.role,
        existing
          ? {
              ...this.createDefaultAgentState(def.role),
              ...existing,
              role: def.role,
            }
          : this.createDefaultAgentState(def.role)
      );
    }

    this.queue = Array.isArray(saved.queue)
      ? saved.queue.slice(0, 35).map((q) => ({
          ...q,
          // Clear stale running flags after process restart
          status: q.status === "running" ? "paused" : q.status,
        }))
      : [];
    this.failoverEvents = Array.isArray(saved.failoverEvents)
      ? saved.failoverEvents.slice(0, 25)
      : [];

    this.discoverSlotsFromEnv(saved);
  }

  public refreshKeys(): void {
    const currentSnapshot: PersistedTelemetry = {
      activeSlotId: this.slots[this.activeSlotIndex]?.slotId || null,
      slots: Object.fromEntries(
        this.slots.map((s) => [
          s.slotId,
          {
            maskedKey: s.maskedKey,
            creditsUsed: s.creditsUsed,
            creditBudget: s.creditBudget,
            tokensUsed: s.tokensUsed,
            requestsServed: s.requestsServed,
            quotaHits: s.quotaHits,
            cooldownUntilMs: s.cooldownUntilMs,
            lastUsedAt: s.lastUsedAt,
            lastError: s.lastError,
          },
        ])
      ),
      agents: Object.fromEntries(this.agents.entries()),
      queue: this.queue,
      failoverEvents: this.failoverEvents,
    };
    this.discoverSlotsFromEnv(currentSnapshot);
    this.resetCooldowns(undefined, false);
  }

  private lastEnvFingerprint = "";

  private isCandidateEnvName(name: string): boolean {
    if (/maps|firebase|oauth|stripe|session|database|sql/i.test(name)) {
      return false;
    }
    return (
      /^(GEMINI|GOOGLE|GENAI|AI_STUDIO)[A-Z0-9_]*_KEYS?(_[A-Z0-9_]+)?$/i.test(name) ||
      /^API_?KEYS?(_[A-Z0-9_]+)?$/i.test(name)
    );
  }

  private computeEnvFingerprint(): string {
    const parts: string[] = [];
    for (const [k, v] of Object.entries(process.env)) {
      if (this.isCandidateEnvName(k) && typeof v === "string") {
        parts.push(`${k}=${v.length}:${v.slice(0, 4)}:${v.slice(-4)}`);
      }
    }
    return parts.sort().join(";");
  }

  public checkAndReloadIfEnvChanged(): boolean {
    const current = this.computeEnvFingerprint();
    if (current !== this.lastEnvFingerprint) {
      this.refreshKeys();
      return true;
    }
    return false;
  }

  private discoverSlotsFromEnv(saved: PersistedTelemetry): void {
    const discovered: Array<{ envName: string; key: string }> = [];
    const seenKeys = new Set<string>();

    const addCandidate = (envName: string, raw?: string) => {
      if (!raw) return;
      const pieces = raw
        .split(/[\r\n,;]+/)
        .map((p) => p.trim().replace(/^["']+|["']+$/g, "").trim())
        .filter(Boolean);
      let subIdx = 1;
      for (const trimmed of pieces) {
        if (
          !trimmed ||
          trimmed === "MY_GEMINI_API_KEY" ||
          seenKeys.has(trimmed)
        ) {
          continue;
        }
        seenKeys.add(trimmed);
        discovered.push({
          envName: pieces.length > 1 ? `${envName}[${subIdx}]` : envName,
          key: trimmed,
        });
        subIdx++;
      }
    };

    addCandidate("GEMINI_API_KEY", process.env.GEMINI_API_KEY);
    addCandidate("GEMINI_API_KEYS", process.env.GEMINI_API_KEYS);
    addCandidate("GOOGLE_API_KEY", process.env.GOOGLE_API_KEY);
    addCandidate("API_KEY", process.env.API_KEY);

    for (let i = 1; i <= 30; i++) {
      addCandidate(`GEMINI_API_KEY_${i}`, process.env[`GEMINI_API_KEY_${i}`]);
      addCandidate(`GOOGLE_API_KEY_${i}`, process.env[`GOOGLE_API_KEY_${i}`]);
      addCandidate(`API_KEY_${i}`, process.env[`API_KEY_${i}`]);
    }

    for (const [k, v] of Object.entries(process.env)) {
      if (this.isCandidateEnvName(k) && typeof v === "string") {
        addCandidate(k, v);
      }
    }

    this.lastEnvFingerprint = this.computeEnvFingerprint();

    this.slots = discovered.map((item, idx) => {
      const slotId = `slot_${idx + 1}`;
      const newMaskedKey = maskKeyTail(item.key);
      const prev = saved.slots?.[slotId];
      const isSameKey = !prev?.maskedKey || prev.maskedKey === newMaskedKey;
      return {
        slotId,
        slotIndex: idx + 1,
        label:
          idx === 0
            ? "Agent Slot 1 (Primary)"
            : `Agent Slot ${idx + 1} (Fallback)`,
        envName: item.envName,
        key: item.key,
        maskedKey: newMaskedKey,
        creditsUsed: isSameKey ? Number(prev?.creditsUsed || 0) : 0,
        creditBudget: Math.max(100, Number(prev?.creditBudget || 2500)),
        tokensUsed: isSameKey ? Number(prev?.tokensUsed || 0) : 0,
        requestsServed: isSameKey ? Number(prev?.requestsServed || 0) : 0,
        quotaHits: isSameKey ? Number(prev?.quotaHits || 0) : 0,
        cooldownUntilMs: isSameKey ? (prev?.cooldownUntilMs ?? null) : null,
        lastUsedAt: isSameKey ? (prev?.lastUsedAt ?? null) : null,
        lastError: isSameKey ? (prev?.lastError ?? null) : null,
      };
    });

    const preferredIdx = saved.activeSlotId
      ? this.slots.findIndex((s) => s.slotId === saved.activeSlotId)
      : 0;
    this.activeSlotIndex = preferredIdx >= 0 ? preferredIdx : 0;
  }

  private persist(): void {
    try {
      const payload: PersistedTelemetry = {
        activeSlotId: this.slots[this.activeSlotIndex]?.slotId || null,
        slots: Object.fromEntries(
          this.slots.map((s) => [
            s.slotId,
            {
              maskedKey: s.maskedKey,
              creditsUsed: s.creditsUsed,
              creditBudget: s.creditBudget,
              tokensUsed: s.tokensUsed,
              requestsServed: s.requestsServed,
              quotaHits: s.quotaHits,
              cooldownUntilMs: s.cooldownUntilMs,
              lastUsedAt: s.lastUsedAt,
              lastError: s.lastError,
            },
          ])
        ),
        agents: Object.fromEntries(this.agents.entries()),
        queue: this.queue.slice(0, 35),
        failoverEvents: this.failoverEvents.slice(0, 25),
      };
      writeJsonStore(AGENT_TELEMETRY_FILE, payload);
    } catch {
      // Non-fatal persistence error
    }
  }

  private isSlotHealthy(slot: InternalKeySlot, nowMs = Date.now()): boolean {
    if (slot.cooldownUntilMs && slot.cooldownUntilMs > nowMs) return false;
    if (slot.creditsUsed >= slot.creditBudget) return false;
    return true;
  }

  private expireElapsedCooldowns(nowMs = Date.now()): void {
    let changed = false;
    for (const s of this.slots) {
      if (s.cooldownUntilMs && s.cooldownUntilMs <= nowMs) {
        s.cooldownUntilMs = null;
        changed = true;
      }
    }
    if (changed) this.persist();
  }

  public getKeyCount(): number {
    this.ensureInit();
    this.checkAndReloadIfEnvChanged();
    if (this.slots.length === 0) this.refreshKeys();
    return this.slots.length;
  }

  public selectHealthySlotOrRotate(
    agentRole: MonitoredAgentRole,
    reasonIfRotated: string
  ): { slot: InternalKeySlot; rotatedFrom?: string } {
    this.ensureInit();
    this.checkAndReloadIfEnvChanged();
    if (this.slots.length === 0) {
      this.refreshKeys();
    }
    if (this.slots.length === 0) {
      throw new Error(
        "GEMINI_API_KEY is not configured. Please verify your key in Settings > Secrets."
      );
    }

    const nowMs = Date.now();
    this.expireElapsedCooldowns(nowMs);

    const current = this.slots[this.activeSlotIndex] || this.slots[0];
    if (this.isSlotHealthy(current, nowMs)) {
      return { slot: current };
    }

    // Find next healthy fallback slot in queue order
    for (let offset = 1; offset < this.slots.length; offset++) {
      const candidateIdx = (this.activeSlotIndex + offset) % this.slots.length;
      const candidate = this.slots[candidateIdx];
      if (this.isSlotHealthy(candidate, nowMs)) {
        const fromLabel = current.label;
        this.activeSlotIndex = candidateIdx;
        const agentState = this.agents.get(agentRole);
        if (agentState) {
          agentState.rotationsTriggered += 1;
        }
        this.recordFailoverEvent(
          agentRole,
          fromLabel,
          candidate.label,
          reasonIfRotated
        );
        this.persist();
        return { slot: candidate, rotatedFrom: fromLabel };
      }
    }

    // No healthy slot remaining; return current slot and let caller enforce limit/cooldown
    return { slot: current };
  }

  public getClient(apiVersion = "v1beta"): GoogleGenAI {
    this.ensureInit();
    this.checkAndReloadIfEnvChanged();
    if (this.slots.length === 0) {
      this.refreshKeys();
    }
    if (this.slots.length === 0) {
      throw new Error(
        "GEMINI_API_KEY is not configured. Please verify your key in Settings > Secrets."
      );
    }
    const slot = this.slots[this.activeSlotIndex] || this.slots[0];
    return new GoogleGenAI({
      apiKey: slot.key,
      apiVersion,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }

  public getClientForSlot(slot: InternalKeySlot, apiVersion = "v1beta"): GoogleGenAI {
    return new GoogleGenAI({
      apiKey: slot.key,
      apiVersion,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }

  public rotateKey(
    agentRole: MonitoredAgentRole = "general_manager",
    reason = "Automatic fallback rotation"
  ): { rotated: boolean; fromLabel?: string; toSlot?: InternalKeySlot } {
    this.ensureInit();
    if (this.slots.length <= 1) return { rotated: false };

    const nowMs = Date.now();
    this.expireElapsedCooldowns(nowMs);
    const fromSlot = this.slots[this.activeSlotIndex];

    // Prefer a healthy fallback slot first
    for (let offset = 1; offset < this.slots.length; offset++) {
      const idx = (this.activeSlotIndex + offset) % this.slots.length;
      if (this.isSlotHealthy(this.slots[idx], nowMs)) {
        this.activeSlotIndex = idx;
        const toSlot = this.slots[idx];
        const agentState = this.agents.get(agentRole);
        if (agentState) {
          agentState.rotationsTriggered += 1;
        }
        this.recordFailoverEvent(agentRole, fromSlot.label, toSlot.label, reason);
        this.persist();
        console.log(
          `[AgentPool] Rotated ${fromSlot.label} -> ${toSlot.label} (${reason})`
        );
        return { rotated: true, fromLabel: fromSlot.label, toSlot };
      }
    }

    // No healthy fallback slot is currently available
    return { rotated: false };
  }

  public markSlotCooldown(
    slotId: string,
    cooldownSeconds: number,
    errorMessage: string
  ): void {
    const slot = this.slots.find((s) => s.slotId === slotId);
    if (!slot) return;
    slot.quotaHits += 1;
    slot.cooldownUntilMs = Date.now() + Math.max(10, cooldownSeconds) * 1000;
    slot.lastError = errorMessage.slice(0, 180);
    this.persist();
  }

  private recordFailoverEvent(
    agentRole: MonitoredAgentRole,
    fromSlotLabel: string,
    toSlotLabel: string,
    reason: string
  ): void {
    this.failoverEvents.unshift({
      id: `rot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      agentRole,
      fromSlotLabel,
      toSlotLabel,
      reason,
    });
    this.failoverEvents = this.failoverEvents.slice(0, 25);
  }

  public enqueueTask(params: {
    agentRole: MonitoredAgentRole;
    taskLabel: string;
    slot: InternalKeySlot;
    modelUsed: string;
  }): PersistedQueueItem {
    this.ensureInit();
    const item: PersistedQueueItem = {
      id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      agentRole: params.agentRole,
      agentName: getAgentDisplayName(params.agentRole),
      taskLabel: params.taskLabel,
      status: "running",
      slotId: params.slot.slotId,
      slotLabel: params.slot.label,
      modelUsed: params.modelUsed,
      attempts: 1,
      creditsUsed: 0,
      tokensUsed: 0,
      startedAt: new Date().toISOString(),
      completedAt: null,
      note: null,
    };
    this.queue.unshift(item);
    this.queue = this.queue.slice(0, 35);
    this.persist();
    return item;
  }

  public recordTaskSuccess(params: {
    queueItem: PersistedQueueItem;
    slot: InternalKeySlot;
    agentRole: MonitoredAgentRole;
    modelUsed: string;
    promptTokens: number;
    outputTokens: number;
  }): void {
    const totalTokens = params.promptTokens + params.outputTokens;
    const baseCreditWeight = params.agentRole === "voice_actor" ? 4 : 1;
    const tokenStep = params.agentRole === "voice_actor" ? 250 : 500;
    const creditsUsed = Math.max(
      baseCreditWeight,
      Math.ceil(totalTokens / tokenStep)
    );
    const nowIso = new Date().toISOString();

    params.slot.creditsUsed += creditsUsed;
    params.slot.tokensUsed += totalTokens;
    params.slot.requestsServed += 1;
    params.slot.lastUsedAt = nowIso;
    params.slot.lastError = null;

    const agentState =
      this.agents.get(params.agentRole) ||
      this.createDefaultAgentState(params.agentRole);
    agentState.requestsCompleted += 1;
    agentState.promptTokens += params.promptTokens;
    agentState.outputTokens += params.outputTokens;
    agentState.creditsUsed += creditsUsed;
    agentState.lastModelUsed = params.modelUsed;
    agentState.lastActiveAt = nowIso;
    this.agents.set(params.agentRole, agentState);

    params.queueItem.status = "completed";
    params.queueItem.slotId = params.slot.slotId;
    params.queueItem.slotLabel = params.slot.label;
    params.queueItem.modelUsed = params.modelUsed;
    params.queueItem.creditsUsed = creditsUsed;
    params.queueItem.tokensUsed = totalTokens;
    params.queueItem.completedAt = nowIso;

    // Auto-rotate proactively after request if this slot just hit its configured budget and a backup exists
    if (
      params.slot.creditsUsed >= params.slot.creditBudget &&
      this.slots.length > 1
    ) {
      this.rotateKey(
        params.agentRole,
        `${params.slot.label} reached its configured credit ceiling (${params.slot.creditBudget})`
      );
    } else {
      this.persist();
    }
  }

  public recordTaskFailure(params: {
    queueItem: PersistedQueueItem;
    agentRole: MonitoredAgentRole;
    pausedForQuota: boolean;
    note: string;
  }): void {
    const agentState =
      this.agents.get(params.agentRole) ||
      this.createDefaultAgentState(params.agentRole);
    agentState.requestsFailed += 1;
    agentState.lastActiveAt = new Date().toISOString();
    this.agents.set(params.agentRole, agentState);

    params.queueItem.status = params.pausedForQuota ? "paused" : "failed";
    params.queueItem.note = params.note.slice(0, 180);
    params.queueItem.completedAt = new Date().toISOString();
    this.persist();
  }

  public updateSlotBudget(slotId: string, creditBudget: number): boolean {
    this.ensureInit();
    const slot = this.slots.find((s) => s.slotId === slotId);
    if (!slot) return false;
    slot.creditBudget = Math.max(100, Math.min(1000000, Math.round(creditBudget)));

    // If active slot now exceeds its new budget, immediately auto-rotate to healthy backup
    const active = this.slots[this.activeSlotIndex];
    if (
      active &&
      active.slotId === slot.slotId &&
      slot.creditsUsed >= slot.creditBudget &&
      this.slots.length > 1
    ) {
      this.rotateKey(
        "general_manager",
        `${slot.label} credit limit updated (${slot.creditBudget}) — rotated to fallback`
      );
    } else {
      this.persist();
    }
    return true;
  }

  public manualRotateSlot(targetSlotId?: string): boolean {
    this.ensureInit();
    if (this.slots.length === 0) return false;
    if (targetSlotId) {
      const idx = this.slots.findIndex((s) => s.slotId === targetSlotId);
      if (idx < 0) return false;
      const fromLabel = this.slots[this.activeSlotIndex]?.label || "Previous Slot";
      this.activeSlotIndex = idx;
      this.recordFailoverEvent(
        "general_manager",
        fromLabel,
        this.slots[idx].label,
        "Manual operator slot switch"
      );
      this.persist();
      return true;
    }
    const res = this.rotateKey("general_manager", "Manual queue slot rotation");
    return res.rotated;
  }

  public resetCooldowns(slotId?: string, resetCredits = false): void {
    this.ensureInit();
    for (const s of this.slots) {
      if (slotId && s.slotId !== slotId) continue;
      s.cooldownUntilMs = null;
      s.lastError = null;
      if (resetCredits) {
        s.creditsUsed = 0;
        s.quotaHits = 0;
      }
    }
    if (resetCredits && !slotId) {
      for (const agent of this.agents.values()) {
        agent.creditsUsed = 0;
        agent.promptTokens = 0;
        agent.outputTokens = 0;
        agent.requestsCompleted = 0;
        agent.requestsFailed = 0;
        agent.rotationsTriggered = 0;
      }
    }
    this.persist();
  }

  public clearQueueHistory(): void {
    this.ensureInit();
    this.queue = this.queue.filter(
      (q) => q.status === "running" || q.status === "queued"
    );
    this.persist();
  }

  public getMonitorSnapshot() {
    this.ensureInit();
    this.checkAndReloadIfEnvChanged();
    if (this.slots.length === 0) {
      this.refreshKeys();
    }
    const nowMs = Date.now();
    this.expireElapsedCooldowns(nowMs);

    const activeSlot = this.slots[this.activeSlotIndex] || null;
    const slots = this.slots.map((s) => {
      const isActive = activeSlot?.slotId === s.slotId;
      const cooldownRemainingSec =
        s.cooldownUntilMs && s.cooldownUntilMs > nowMs
          ? Math.ceil((s.cooldownUntilMs - nowMs) / 1000)
          : 0;
      const status: "active" | "standby" | "cooldown" | "budget_reached" =
        cooldownRemainingSec > 0
          ? "cooldown"
          : s.creditsUsed >= s.creditBudget
          ? "budget_reached"
          : isActive
          ? "active"
          : "standby";

      return {
        slotId: s.slotId,
        slotIndex: s.slotIndex,
        label: s.label,
        envName: s.envName,
        maskedKey: s.maskedKey,
        status,
        isActive,
        creditsUsed: s.creditsUsed,
        creditBudget: s.creditBudget,
        tokensUsed: s.tokensUsed,
        requestsServed: s.requestsServed,
        quotaHits: s.quotaHits,
        cooldownUntil: s.cooldownUntilMs
          ? new Date(s.cooldownUntilMs).toISOString()
          : null,
        cooldownRemainingSec,
        lastUsedAt: s.lastUsedAt,
        lastError: s.lastError,
      };
    });

    const agents = AGENT_DEFINITIONS.map((def) => {
      const st =
        this.agents.get(def.role) || this.createDefaultAgentState(def.role);
      return {
        role: def.role,
        name: def.name,
        description: def.description,
        primaryModel: def.primaryModel,
        fallbackModel: def.fallbackModel,
        requestsCompleted: st.requestsCompleted,
        requestsFailed: st.requestsFailed,
        rotationsTriggered: st.rotationsTriggered,
        promptTokens: st.promptTokens,
        outputTokens: st.outputTokens,
        creditsUsed: st.creditsUsed,
        lastModelUsed: st.lastModelUsed,
        lastActiveAt: st.lastActiveAt,
      };
    });

    const healthySlots = slots.filter(
      (s) => s.status === "active" || s.status === "standby"
    ).length;

    return {
      updatedAt: new Date().toISOString(),
      activeSlotId: activeSlot?.slotId || null,
      totalSlots: slots.length,
      healthySlots,
      totalCreditsUsed: slots.reduce((sum, s) => sum + s.creditsUsed, 0),
      totalCreditBudget: slots.reduce((sum, s) => sum + s.creditBudget, 0),
      totalTokensUsed: slots.reduce((sum, s) => sum + s.tokensUsed, 0),
      totalRotations: this.failoverEvents.length,
      slots,
      agents,
      queue: this.queue,
      failoverEvents: this.failoverEvents,
    };
  }
}

type FailoverEventInternal = PersistedFailoverEvent;

export const apiKeyPool = new AgentPoolManager();

export function getGenAIClient(apiVersion = "v1beta"): GoogleGenAI {
  return apiKeyPool.getClient(apiVersion);
}

export function getAgentMonitorSnapshot() {
  return apiKeyPool.getMonitorSnapshot();
}

export function rotateAgentPoolSlot(targetSlotId?: string) {
  const ok = apiKeyPool.manualRotateSlot(targetSlotId);
  return { ok, snapshot: apiKeyPool.getMonitorSnapshot() };
}

export function resetAgentPoolCooldowns(slotId?: string, resetCredits = false) {
  apiKeyPool.resetCooldowns(slotId, resetCredits);
  return apiKeyPool.getMonitorSnapshot();
}

export function updateAgentSlotBudget(slotId: string, creditBudget: number) {
  const ok = apiKeyPool.updateSlotBudget(slotId, creditBudget);
  return { ok, snapshot: apiKeyPool.getMonitorSnapshot() };
}

export function clearAgentQueueHistory() {
  apiKeyPool.clearQueueHistory();
  return apiKeyPool.getMonitorSnapshot();
}

export function refreshAgentPoolKeys() {
  apiKeyPool.refreshKeys();
  return apiKeyPool.getMonitorSnapshot();
}

export async function runWithAiPool<T>(
  fn: (ai: GoogleGenAI) => Promise<T>,
  optionsOrMaxAttempts: number | AiPoolCallOptions = 3,
  apiVersionArg = "v1beta"
): Promise<T> {
  const opts: AiPoolCallOptions =
    typeof optionsOrMaxAttempts === "number"
      ? { maxAttempts: optionsOrMaxAttempts, apiVersion: apiVersionArg }
      : optionsOrMaxAttempts;

  const agentRole: MonitoredAgentRole = opts.agentRole || "general_manager";
  const taskLabel = opts.taskLabel || "AI Request";
  const modelName = opts.modelName || "gemini-4-hydrogen";
  const maxAttempts = opts.maxAttempts ?? 3;
  const apiVersion = opts.apiVersion || "v1beta";

  const selection = apiKeyPool.selectHealthySlotOrRotate(
    agentRole,
    "Pre-flight failover check (prior slot cooling down or at budget)"
  );
  let currentSlot = selection.slot;
  const queueItem = apiKeyPool.enqueueTask({
    agentRole,
    taskLabel,
    slot: currentSlot,
    modelUsed: modelName,
  });
  if (selection.rotatedFrom) {
    queueItem.note = `Auto-routed from ${selection.rotatedFrom} -> ${currentSlot.label}`;
  }

  const totalKeys = Math.max(1, apiKeyPool.getKeyCount());
  let keyCycles = 0;
  let lastErr: unknown;

  while (keyCycles < totalKeys) {
    let attempts = 0;
    while (attempts < maxAttempts) {
      attempts++;
      queueItem.attempts += attempts > 1 || keyCycles > 0 ? 1 : 0;
      try {
        const ai = apiKeyPool.getClientForSlot(currentSlot, apiVersion);
        const timeoutMs =
          opts.timeoutMs ??
          (modelName.includes("tts")
            ? 50000
            : modelName === "gemini-4-hydrogen"
            ? 22000
            : 35000);
        let timer: NodeJS.Timeout | null = null;
        const result = await Promise.race([
          fn(ai),
          new Promise<never>((_, reject) => {
            timer = setTimeout(
              () => reject(new Error(`Request timeout after ${timeoutMs}ms (${modelName})`)),
              timeoutMs
            );
          }),
        ]).finally(() => {
          if (timer) clearTimeout(timer);
        });
        const usage = (
          result as unknown as {
            usageMetadata?: {
              promptTokenCount?: number;
              candidatesTokenCount?: number;
            };
          }
        )?.usageMetadata;
        apiKeyPool.recordTaskSuccess({
          queueItem,
          slot: currentSlot,
          agentRole,
          modelUsed: modelName,
          promptTokens: Number(usage?.promptTokenCount || 0),
          outputTokens: Number(usage?.candidatesTokenCount || 0),
        });
        return result;
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message.toLowerCase() : "";
        const isQuota =
          msg.includes("429") ||
          msg.includes("resource_exhausted") ||
          msg.includes("quota") ||
          msg.includes("rate limit") ||
          msg.includes("exceeded") ||
          msg.includes("credit");

        if (isQuota) {
          const parsedInfo = extractApiError(err);
          if (opts.skipSlotPenaltyOnQuota) {
            apiKeyPool.recordTaskFailure({
              queueItem,
              agentRole,
              pausedForQuota: false,
              note: "Optional tool quota reached on active slot; continuing with fallback model.",
            });
            throw err;
          }
          // If attempts remain, brief backoff before penalizing slot with a 60s cooldown
          if (attempts < maxAttempts) {
            const waitMs = Math.min(
              5000,
              Math.max(1800, (parsedInfo.retryAfterSeconds || 2) * 1000)
            );
            await new Promise((r) => setTimeout(r, waitMs));
            continue;
          }

          const cooldownSec = parsedInfo.retryAfterSeconds || 60;
          apiKeyPool.markSlotCooldown(
            currentSlot.slotId,
            cooldownSec,
            parsedInfo.message
          );

          const rot = apiKeyPool.rotateKey(
            agentRole,
            `${currentSlot.label} hit quota/credit limit (${cooldownSec}s cooldown)`
          );
          if (rot.rotated && rot.toSlot && rot.toSlot.slotId !== currentSlot.slotId) {
            currentSlot = rot.toSlot;
            queueItem.status = "rotated";
            queueItem.slotId = currentSlot.slotId;
            queueItem.slotLabel = currentSlot.label;
            queueItem.note = `Rotated to ${currentSlot.label} after ${rot.fromLabel} hit limit`;
            keyCycles++;
            attempts = 0;
            break;
          }

          apiKeyPool.recordTaskFailure({
            queueItem,
            agentRole,
            pausedForQuota: true,
            note: `Paused (${currentSlot.label} hit limit; no healthy fallback key left)`,
          });
          throw err;
        }

        const isInvalidKey =
          msg.includes("api key not valid") ||
          msg.includes("api_key_invalid");

        if (isInvalidKey) {
          apiKeyPool.markSlotCooldown(
            currentSlot.slotId,
            86400,
            `${currentSlot.envName} rejected by Gemini API (invalid key)`
          );
          const rot = apiKeyPool.rotateKey(
            agentRole,
            `${currentSlot.label} rejected as invalid key`
          );
          if (rot.rotated && rot.toSlot && rot.toSlot.slotId !== currentSlot.slotId) {
            currentSlot = rot.toSlot;
            queueItem.status = "rotated";
            queueItem.slotId = currentSlot.slotId;
            queueItem.slotLabel = currentSlot.label;
            keyCycles++;
            attempts = 0;
            break;
          }
          apiKeyPool.recordTaskFailure({
            queueItem,
            agentRole,
            pausedForQuota: false,
            note: "All configured API key slots returned invalid key.",
          });
          throw err;
        }

        const isTransient =
          msg.includes("503") ||
          msg.includes("unavailable") ||
          msg.includes("high demand") ||
          msg.includes("overloaded") ||
          msg.includes("temporarily busy") ||
          msg.includes("service unavailable") ||
          msg.includes("timeout") ||
          msg.includes("timed out") ||
          msg.includes("socket hang up") ||
          msg.includes("fetch failed") ||
          msg.includes("econnreset");

        if (!isTransient || attempts >= maxAttempts) {
          // 503 / UNAVAILABLE / timeout is a model-endpoint demand issue, not a bad API key:
          // fail fast so the caller immediately falls back to the secondary model without rotating keys.
          apiKeyPool.recordTaskFailure({
            queueItem,
            agentRole,
            pausedForQuota: false,
            note: err instanceof Error ? err.message : "Agent task failed",
          });
          throw err;
        }
        const waitMs = Math.min(7000, 1400 * attempts + Math.floor(Math.random() * 500));
        await new Promise((r) => setTimeout(r, waitMs));
      }
    }
    if (keyCycles >= totalKeys) break;
    if (attempts >= maxAttempts) break;
  }

  apiKeyPool.recordTaskFailure({
    queueItem,
    agentRole,
    pausedForQuota: true,
    note:
      lastErr instanceof Error
        ? lastErr.message
        : "All agent slots exhausted.",
  });
  throw lastErr;
}

export function extractApiError(err: unknown): {
  status: number;
  message: string;
  retryAfterSeconds?: number;
} {
  const raw =
    err instanceof Error ? err.message : "Operation failed unexpectedly.";

  let message = raw;
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } };
    if (parsed?.error?.message) {
      message = parsed.error.message;
    }
  } catch {
    // keep raw message
  }

  const lower = message.toLowerCase();

  if (lower.includes("api_key_invalid") || lower.includes("permission_denied")) {
    return {
      status: 403,
      message:
        "Gemini API key was rejected or lacks permission. Please verify your key in Settings > Secrets.",
    };
  }
  if (
    lower.includes("resource_exhausted") ||
    lower.includes("quota") ||
    lower.includes("rate limit") ||
    lower.includes("429")
  ) {
    const retryMatch = message.match(/retry in\s+([\d.]+)s/i);
    const retryAfterSeconds = retryMatch
      ? Math.max(5, Math.min(90, Math.ceil(Number(retryMatch[1]))))
      : undefined;
    return {
      status: 429,
      message: retryAfterSeconds
        ? `Gemini TTS rate limit reached. Retrying automatically in ${retryAfterSeconds}s.`
        : "Rate limit or quota reached for Gemini API. Wait a moment and retry.",
      retryAfterSeconds,
    };
  }
  if (
    lower.includes("unavailable") ||
    lower.includes("high demand") ||
    lower.includes("overloaded") ||
    lower.includes("503") ||
    lower.includes("timeout") ||
    lower.includes("timed out")
  ) {
    return {
      status: 503,
      message:
        "Gemini model is temporarily busy due to high demand. Please try again in a few seconds.",
    };
  }
  if (lower.includes("not configured")) {
    return { status: 500, message };
  }
  return { status: 500, message };
}

function wrapPcmAsWav(pcmBuffer: Buffer, sampleRate = 24000): Buffer {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = pcmBuffer.length;
  const header = Buffer.alloc(44);

  header.write("RIFF", 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, pcmBuffer]);
}

export function ensureWavBuffer(rawBuffer: Buffer): {
  wavBuffer: Buffer;
  sampleRate: number;
  durationSeconds: number;
} {
  const isRiffWav =
    rawBuffer.length >= 44 &&
    rawBuffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    rawBuffer.subarray(8, 12).toString("ascii") === "WAVE";

  const wavBuffer = isRiffWav ? rawBuffer : wrapPcmAsWav(rawBuffer, 24000);
  const sampleRate = wavBuffer.readUInt32LE(24) || 24000;
  const byteRate = wavBuffer.readUInt32LE(28) || 48000;
  const dataLength = Math.max(0, wavBuffer.length - 44);
  const durationSeconds = byteRate > 0 ? dataLength / byteRate : 0;

  return { wavBuffer, sampleRate, durationSeconds };
}

export function computeWavEnvelope(wavBuffer: Buffer, hz = 20): number[] {
  if (wavBuffer.length <= 44) return [];
  const sampleRate = wavBuffer.readUInt32LE(24) || 24000;
  const pcmBytes = wavBuffer.length - 44;
  const totalSamples = Math.floor(pcmBytes / 2);
  const windowSize = Math.max(1, Math.floor(sampleRate / hz));
  const envelope: number[] = [];

  for (let i = 0; i < totalSamples; i += windowSize) {
    const end = Math.min(totalSamples, i + windowSize);
    let sumSq = 0;
    for (let j = i; j < end; j++) {
      const sample = wavBuffer.readInt16LE(44 + j * 2) / 32768;
      sumSq += sample * sample;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, end - i));
    envelope.push(Math.min(1, Math.round(rms * 4.2 * 1000) / 1000));
  }
  return envelope;
}

export function sanitizeSvgMarkup(raw: string): string | null {
  const trimmed = raw
    .trim()
    .replace(/^```(?:svg|xml)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  const match = trimmed.match(/<svg[\s\S]*?<\/svg>/i);
  if (!match) return null;
  let svg = match[0];
  svg = svg.replace(/<script[\s\S]*?<\/script>/gi, "");
  svg = svg.replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "");
  svg = svg.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  svg = svg.replace(/javascript:/gi, "");
  svg = svg.replace(/https?:\/\/(?!www\.w3\.org\/2000\/svg)[^"'\s)]+/gi, "");
  svg = svg.replace(/^<svg([^>]*)>/i, (_full, attrs: string) => {
    let nextAttrs = attrs.replace(/\s*xmlns\s*=\s*(?:"[^"]*"|'[^']*')/gi, "");
    nextAttrs = ` xmlns="http://www.w3.org/2000/svg"${nextAttrs}`;
    if (!/viewBox\s*=/i.test(nextAttrs)) {
      nextAttrs += ' viewBox="0 0 960 600"';
    }
    if (!/width\s*=/i.test(nextAttrs)) {
      nextAttrs += ' width="960"';
    }
    if (!/height\s*=/i.test(nextAttrs)) {
      nextAttrs += ' height="600"';
    }
    return `<svg${nextAttrs}>`;
  });
  return svg;
}

// ---------- AGENT 1: RESEARCH AGENT ----------
export async function runResearchAgent(params: {
  topic: string;
  sourceText?: string;
  audience?: string;
}): Promise<{
  researchSummary: string;
  researchSources: Array<{ title: string; uri: string }>;
}> {
  let researchSummary = "";
  let researchSources: Array<{ title: string; uri: string }> = [];

  try {
    const researchPrompt = `Research the following video topic thoroughly so our educational animation is factually accurate, concrete, and tailored to this exact subject.
Also investigate current trending YouTube Shorts angles, viral hooks, VidIQ keyword tags, search volume trends, and popular caption patterns for this topic.
Topic: ${params.topic || "See source notes"}
User notes/description: ${params.sourceText || "None provided"}
Target Audience: ${params.audience || "Beginners and curious general viewers"}

Provide a concise factual brief covering:
1. Core mechanism / how it works step-by-step
2. Trending YouTube Shorts hooks, viral angles & VidIQ keyword optimization insights
3. Real-world physical components, parts, or key figures/metrics involved
4. Specific visual objects, photos, or diagrams that clearly explain each part
5. Common misconceptions or mistakes to highlight.`;

    const researchRes = await runWithAiPool(
      (ai) =>
        ai.models.generateContent({
          model: "gemini-4-hydrogen",
          contents: researchPrompt,
          config: {
            tools: [{ googleSearch: {} }],
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        }),
      {
        agentRole: "researcher",
        taskLabel: `Research: ${(params.topic || "Topic").slice(0, 40)}`,
        modelName: "gemini-4-hydrogen",
        maxAttempts: 1,
        timeoutMs: 18000,
        skipSlotPenaltyOnQuota: true,
      }
    );

    researchSummary = (researchRes.text || "").trim();
    const chunks =
      researchRes.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const seen = new Set<string>();
    for (const ch of chunks) {
      const uri = ch?.web?.uri;
      const title = ch?.web?.title;
      if (uri && !seen.has(uri)) {
        seen.add(uri);
        researchSources.push({ title: title || uri, uri });
      }
    }
    researchSources = researchSources.slice(0, 6);
  } catch {
    // Grounding optional on free-tier; fall back cleanly below
  }

  if (!researchSummary) {
    try {
      const liteRes = await runWithAiPool(
        (ai) =>
          ai.models.generateContent({
            model: "gemini-3.1-flash-lite",
            contents: `Summarize the key facts, physical components, metrics, common misconceptions, and clear visual analogies for explaining "${
              params.topic || params.sourceText
            }" to ${params.audience || "beginners"} in 4 concise labeled bullet points.`,
          }),
        {
          agentRole: "researcher",
          taskLabel: `Lite research: ${(params.topic || "Topic").slice(0, 38)}`,
          modelName: "gemini-3.1-flash-lite",
          maxAttempts: 3,
          timeoutMs: 25000,
        }
      );
      researchSummary = (liteRes.text || "").trim();
    } catch {
      try {
        const secondaryRes = await runWithAiPool(
          (ai) =>
            ai.models.generateContent({
              model: "gemini-4-hydrogen",
              contents: `Summarize the key facts, physical components, metrics, common misconceptions, and clear visual analogies for explaining "${
                params.topic || params.sourceText
              }" to ${params.audience || "beginners"} in 4 concise labeled bullet points.`,
              config: { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
            }),
          {
            agentRole: "researcher",
            taskLabel: `Brief fallback: ${(params.topic || "Topic").slice(0, 38)}`,
            modelName: "gemini-4-hydrogen",
            maxAttempts: 1,
            timeoutMs: 22000,
          }
        );
        researchSummary = (secondaryRes.text || "").trim();
      } catch {
        // Return empty cleanly if offline
      }
    }
  }

  return { researchSummary, researchSources };
}

// ---------- AGENT 2: VISUAL & REALISTIC COMPONENT IMAGE AGENT ----------
function detectImageExtension(buf: Buffer, contentType: string): "jpg" | "png" | "webp" | null {
  if (buf.length < 16) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "png";
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "webp";
  }
  const ct = contentType.toLowerCase();
  if (ct.includes("jpeg") || ct.includes("jpg")) return "jpg";
  if (ct.includes("png")) return "png";
  if (ct.includes("webp")) return "webp";
  return null;
}

function cleanPhysicalSearchQuery(raw?: string): string {
  if (!raw) return "";
  return raw
    .replace(
      /\b(2d|3d|cartoon|stickman|illustration|infographic|diagram|macro|showing|glowing|explained|how does|what is|why does|vector|animated|close up)\b/gi,
      " "
    )
    .replace(/[^a-zA-Z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function deriveComponentSearchQueries(params: {
  explicitQuery?: string;
  topic?: string;
  sceneTitle?: string;
  imagePrompt?: string;
  narration?: string;
  skipAiRefinement?: boolean;
}): Promise<string[]> {
  const candidates: string[] = [];
  const pushUnique = (q?: string) => {
    const clean = (q || "").trim();
    if (clean.length >= 3 && !candidates.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      candidates.push(clean);
    }
  };

  pushUnique(cleanPhysicalSearchQuery(params.explicitQuery));
  pushUnique(params.explicitQuery);

  if (!params.skipAiRefinement && candidates.length === 0) {
    try {
      const querySchema = {
        type: Type.OBJECT,
        properties: {
          queries: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: ["queries"],
      };

      const res = await runWithAiPool(
        (ai) =>
          ai.models.generateContent({
            model: "gemini-4-hydrogen",
            contents: `Extract 2 concrete, concise Wikipedia/Wikimedia search queries (2-4 words each) to find REAL high-resolution photographs of the physical component, machine, scientific subject, or device featured in this scene.
Topic: ${params.topic || ""}
Scene Title: ${params.sceneTitle || ""}
Visual Direction: ${params.imagePrompt || ""}
Narration: ${(params.narration || "").slice(0, 220)}

Rules:
- Avoid adjectives like "2D", "cartoon", "stickman", "illustration", "diagram", "infographic", "white background".
- Focus on real tangible nouns (e.g., "electrolytic capacitor", "photovoltaic solar panel", "silicon wafer", "brushless electric motor", "light emitting diode", "bipolar junction transistor", "printed circuit board").`,
            config: {
              responseMimeType: "application/json",
              responseSchema: querySchema,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          }),
        {
          agentRole: "visual_artist",
          taskLabel: `Photo query: ${(params.sceneTitle || "Component").slice(0, 38)}`,
          modelName: "gemini-4-hydrogen",
        }
      );
      const parsed = JSON.parse((res.text || "{}").trim()) as { queries?: string[] };
      if (Array.isArray(parsed.queries)) {
        for (const q of parsed.queries) {
          pushUnique(cleanPhysicalSearchQuery(q));
        }
      }
    } catch {
      // Fallback heuristic cleanup
    }
  }

  pushUnique(cleanPhysicalSearchQuery(params.topic));
  pushUnique(cleanPhysicalSearchQuery(params.sceneTitle));
  return candidates.slice(0, 4);
}

async function fetchRealisticComponentPhoto(params: {
  projectId: string;
  sceneId: string;
  explicitQuery?: string;
  topic?: string;
  sceneTitle?: string;
  imagePrompt?: string;
  narration?: string;
}): Promise<{ imageUrl: string; sourceLabel: string } | null> {
  const queries = await deriveComponentSearchQueries({
    ...params,
    skipAiRefinement: Boolean(cleanPhysicalSearchQuery(params.explicitQuery)),
  });
  if (queries.length === 0) return null;

  for (const query of queries) {
    try {
      // Try Wikipedia article thumbnails first (high-res curated photographs)
      const wikiUrl = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
        query
      )}&gsrlimit=6&prop=pageimages&piprop=thumbnail&pithumbsize=1200&format=json`;

      const wikiRes = await fetch(wikiUrl, {
        headers: { "User-Agent": "StickmanAIStudio/1.0" },
        signal: AbortSignal.timeout(7000),
      });

      if (wikiRes.ok) {
        const wikiJson = (await wikiRes.json()) as {
          query?: {
            pages?: Record<
              string,
              {
                title?: string;
                index?: number;
                thumbnail?: { source?: string; width?: number; height?: number };
              }
            >;
          };
        };

        const pages = Object.values(wikiJson?.query?.pages || {}).sort(
          (a, b) => (a.index ?? 99) - (b.index ?? 99)
        );

        for (const page of pages) {
          const src = page.thumbnail?.source;
          const w = page.thumbnail?.width || 0;
          const h = page.thumbnail?.height || 0;
          if (!src || w < 380 || h < 240) continue;
          if (/\.svg(\?|$)/i.test(src) || /flag|icon|logo|locator|map_|symbol|chart/i.test(src)) {
            continue;
          }

          const imgRes = await fetch(src, {
            headers: { "User-Agent": "StickmanAIStudio/1.0" },
            signal: AbortSignal.timeout(8000),
          });
          if (!imgRes.ok) continue;

          const arrayBuf = await imgRes.arrayBuffer();
          const buf = Buffer.from(arrayBuf);
          const ext = detectImageExtension(buf, imgRes.headers.get("content-type") || "");
          if (!ext || buf.length < 12000) continue;

          const safeProj = (params.projectId || "proj").replace(/[^a-zA-Z0-9_-]/g, "");
          const safeScene = (params.sceneId || "scene").replace(/[^a-zA-Z0-9_-]/g, "");
          const fileName = `${safeProj}_${safeScene}_photo_${Date.now()}.${ext}`;
          const imageUrl = saveImageFile(fileName, buf);
          return {
            imageUrl,
            sourceLabel: `Realistic Photo · ${page.title || query}`,
          };
        }
      }

      // Secondary check: Wikimedia Commons direct file search for component hardware photos
      const commonsUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
        `${query} filetype:bitmap`
      )}&gsrlimit=6&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=1200&format=json`;

      const commonsRes = await fetch(commonsUrl, {
        headers: { "User-Agent": "StickmanAIStudio/1.0" },
        signal: AbortSignal.timeout(7000),
      });

      if (commonsRes.ok) {
        const commonsJson = (await commonsRes.json()) as {
          query?: {
            pages?: Record<
              string,
              {
                title?: string;
                index?: number;
                imageinfo?: Array<{
                  thumburl?: string;
                  url?: string;
                  width?: number;
                  height?: number;
                  mime?: string;
                }>;
              }
            >;
          };
        };

        const files = Object.values(commonsJson?.query?.pages || {}).sort(
          (a, b) => (a.index ?? 99) - (b.index ?? 99)
        );

        for (const f of files) {
          const info = f.imageinfo?.[0];
          const src = info?.thumburl || info?.url;
          if (!src) continue;
          if (info?.mime && !/^image\/(jpeg|png|webp)$/i.test(info.mime)) continue;
          if ((info?.width || 0) < 420 || (info?.height || 0) < 260) continue;

          const imgRes = await fetch(src, {
            headers: { "User-Agent": "StickmanAIStudio/1.0" },
            signal: AbortSignal.timeout(8000),
          });
          if (!imgRes.ok) continue;

          const buf = Buffer.from(await imgRes.arrayBuffer());
          const ext = detectImageExtension(buf, imgRes.headers.get("content-type") || "");
          if (!ext || buf.length < 12000) continue;

          const safeProj = (params.projectId || "proj").replace(/[^a-zA-Z0-9_-]/g, "");
          const safeScene = (params.sceneId || "scene").replace(/[^a-zA-Z0-9_-]/g, "");
          const fileName = `${safeProj}_${safeScene}_photo_${Date.now()}.${ext}`;
          const imageUrl = saveImageFile(fileName, buf);
          return {
            imageUrl,
            sourceLabel: `Realistic Photo · ${query}`,
          };
        }
      }
    } catch {
      // Try next query
    }
  }

  return null;
}

function escapeSvgText(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildFallbackTechnicalDiagramSvg(params: {
  projectId: string;
  sceneId: string;
  topic?: string;
  sceneTitle?: string;
  diagramLabels?: string[];
}): { imageUrl: string; sourceLabel: string } {
  const labels = (params.diagramLabels || [])
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 3);
  const l1 = escapeSvgText((labels[0] || params.sceneTitle || "Input Stage").slice(0, 22));
  const l2 = escapeSvgText((labels[1] || params.topic || "Core Mechanism").slice(0, 24));
  const l3 = escapeSvgText((labels[2] || "Regulated Output").slice(0, 22));

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 600" width="960" height="600">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#F8FAFC"/>
      <stop offset="100%" stop-color="#ECFDF5"/>
    </linearGradient>
    <linearGradient id="chipBody" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#1E293B"/>
      <stop offset="100%" stop-color="#0F172A"/>
    </linearGradient>
    <linearGradient id="copperTrace" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#16A34A"/>
      <stop offset="50%" stop-color="#22C55E"/>
      <stop offset="100%" stop-color="#15803D"/>
    </linearGradient>
    <radialGradient id="coreGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#22C55E" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="#22C55E" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="960" height="600" fill="url(#bgGrad)"/>
  <g stroke="#DCFCE7" stroke-width="2" opacity="0.8">
    <line x1="0" y1="120" x2="960" y2="120"/><line x1="0" y1="240" x2="960" y2="240"/>
    <line x1="0" y1="360" x2="960" y2="360"/><line x1="0" y1="480" x2="960" y2="480"/>
    <line x1="160" y1="0" x2="160" y2="600"/><line x1="480" y1="0" x2="480" y2="600"/>
    <line x1="800" y1="0" x2="800" y2="600"/>
  </g>
  <circle cx="480" cy="300" r="190" fill="url(#coreGlow)"/>
  <path d="M90 300 H320 M640 300 H870" stroke="url(#copperTrace)" stroke-width="12" stroke-linecap="round"/>
  <path d="M230 300 L210 284 M230 300 L210 316 M740 300 L720 284 M740 300 L720 316" stroke="#15803D" stroke-width="7" stroke-linecap="round"/>
  <g fill="#CBD5E1" stroke="#475569" stroke-width="3">
    <rect x="360" y="150" width="28" height="45" rx="6"/><rect x="424" y="150" width="28" height="45" rx="6"/>
    <rect x="508" y="150" width="28" height="45" rx="6"/><rect x="572" y="150" width="28" height="45" rx="6"/>
    <rect x="360" y="405" width="28" height="45" rx="6"/><rect x="424" y="405" width="28" height="45" rx="6"/>
    <rect x="508" y="405" width="28" height="45" rx="6"/><rect x="572" y="405" width="28" height="45" rx="6"/>
  </g>
  <rect x="320" y="185" width="320" height="230" rx="28" fill="url(#chipBody)" stroke="#1E293B" stroke-width="6"/>
  <rect x="352" y="217" width="256" height="166" rx="16" fill="#0F172A" stroke="#22C55E" stroke-width="4"/>
  <polyline points="374,325 414,325 436,260 472,350 508,248 538,325 586,325" fill="none" stroke="#22C55E" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="170" cy="300" r="44" fill="#FFFFFF" stroke="#16A34A" stroke-width="6"/>
  <circle cx="170" cy="300" r="18" fill="#22C55E"/>
  <circle cx="790" cy="300" r="44" fill="#FFFFFF" stroke="#16A34A" stroke-width="6"/>
  <circle cx="790" cy="300" r="18" fill="#22C55E"/>
  <text x="170" y="220" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="22" fill="#0F172A">${l1}</text>
  <text x="480" y="122" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="26" fill="#15803D">${l2}</text>
  <text x="790" y="220" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="22" fill="#0F172A">${l3}</text>
</svg>`;

  const safeProj = (params.projectId || "proj").replace(/[^a-zA-Z0-9_-]/g, "");
  const safeScene = (params.sceneId || "scene").replace(/[^a-zA-Z0-9_-]/g, "");
  const fileName = `${safeProj}_${safeScene}_diag_${Date.now()}.svg`;
  const imageUrl = saveImageFile(fileName, svg);
  return {
    imageUrl,
    sourceLabel: "Vector Component Schematic",
  };
}

async function generateRichTechnicalSvg(params: {
  projectId: string;
  sceneId: string;
  topic?: string;
  researchSummary?: string;
  sceneTitle?: string;
  narration?: string;
  imagePrompt: string;
  diagramLabels?: string[];
  visualStyle?: string;
}): Promise<{ imageUrl: string; sourceLabel: string }> {
  const stylePaletteMap: Record<
    string,
    { bg: string; ink: string; accent: string; soft: string }
  > = {
    minimal_line: { bg: "#FFFFFF", ink: "#0F172A", accent: "#16A34A", soft: "#ECFDF5" },
    classic_bw: { bg: "#FAFAFA", ink: "#111827", accent: "#111827", soft: "#E5E7EB" },
    colorful_handdrawn: { bg: "#FFFBEB", ink: "#1E293B", accent: "#EA580C", soft: "#FEF3C7" },
    modern_pop: { bg: "#F8FAFC", ink: "#0F172A", accent: "#7C3AED", soft: "#EDE9FE" },
    educational_diagram: { bg: "#F0F9FF", ink: "#0C4A6E", accent: "#0284C7", soft: "#E0F2FE" },
  };
  const pal = stylePaletteMap[params.visualStyle || "minimal_line"] || stylePaletteMap.minimal_line;

  const svgPrompt = `Create a richly detailed, realistic 3D-shaded 960x600 SVG hardware cutaway or physics illustration of the exact subject/component below.

Video Topic: ${params.topic || "Educational Explainer"}
Research Context: ${(params.researchSummary || "").slice(0, 600)}
Scene Title: ${params.sceneTitle || "Scene"}
Spoken Narration: ${params.narration || ""}
Visual Direction / Component: ${params.imagePrompt}
Key Callout Labels: ${(params.diagramLabels || []).slice(0, 4).join(" | ")}

Color Palette & Shading:
- Background/Canvas: ${pal.bg}
- Primary Ink/Stroke: ${pal.ink}
- Accent Highlight: ${pal.accent}
- Soft Fill: ${pal.soft}
- Include realistic metallic, glass, copper, silicon, or ceramic shading using <defs>, <linearGradient>, and <radialGradient> so physical components look tangible, three-dimensional, and educational!

Strict Quality Rules:
1. Root tag MUST be <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 600" width="960" height="600">.
2. NEVER draw plain rectangular text boxes or bullet lists! Draw detailed physical geometry: cutaway layers, metallic pins/leads, silicon wafers/junctions, glowing electron/charge particles, copper coils, waves, or physical analogies.
3. Include 2-4 crisp short callout labels (font-family="sans-serif", font-weight="700", font-size 22-26) with clean pointer lines pointing directly to component parts.
4. Keep margins >= 42px from all edges so nothing is clipped.
5. NO <script>, NO <foreignObject>, NO external URLs, NO <image> tags.`;

  const svgSchema = {
    type: Type.OBJECT,
    properties: {
      svgMarkup: { type: Type.STRING },
    },
    required: ["svgMarkup"],
  };

  const callSvgModel = (model: string) =>
    runWithAiPool(
      (ai) =>
        ai.models.generateContent({
          model,
          contents: svgPrompt,
          config: {
            systemInstruction:
              "You are a senior technical illustrator specializing in cutaway hardware & scientific shaded SVG artwork. Never produce plain text cards; always draw detailed multi-layered shaded component illustrations.",
            responseMimeType: "application/json",
            responseSchema: svgSchema,
            ...(model === "gemini-4-hydrogen"
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : {}),
          },
        }),
      {
        agentRole: "visual_artist",
        taskLabel: `Diagram SVG: ${(params.sceneTitle || "Component").slice(0, 38)}`,
        modelName: model,
        maxAttempts: model === "gemini-4-hydrogen" ? 1 : 3,
      }
    );

  let response;
  try {
    response = await callSvgModel("gemini-4-hydrogen");
  } catch (primaryErr) {
    const msg =
      primaryErr instanceof Error ? primaryErr.message.toLowerCase() : "";
    const isTransient =
      msg.includes("503") ||
      msg.includes("429") ||
      msg.includes("unavailable") ||
      msg.includes("high demand") ||
      msg.includes("timeout") ||
      msg.includes("quota");
    if (!isTransient) throw primaryErr;
    response = await callSvgModel("gemini-3.1-flash-lite");
  }

  const parsed = JSON.parse((response.text || "{}").trim()) as {
    svgMarkup?: string;
  };
  const cleanSvg = sanitizeSvgMarkup(parsed.svgMarkup || "");
  if (!cleanSvg) {
    throw new Error("Generated illustration did not contain valid SVG markup.");
  }

  const safeProj = (params.projectId || "proj").replace(/[^a-zA-Z0-9_-]/g, "");
  const safeScene = (params.sceneId || "scene").replace(/[^a-zA-Z0-9_-]/g, "");
  const fileName = `${safeProj}_${safeScene}_diag_${Date.now()}.svg`;
  const imageUrl = saveImageFile(fileName, cleanSvg);

  return {
    imageUrl,
    sourceLabel: "AI Shaded Component Diagram",
  };
}

export async function runImageAgent(params: {
  projectId: string;
  sceneId: string;
  topic?: string;
  researchSummary?: string;
  sceneTitle?: string;
  narration?: string;
  imagePrompt: string;
  componentPhotoQuery?: string;
  diagramLabels?: string[];
  visualStyle?: string;
  imageMode?: "auto" | "realistic" | "diagram" | "uploaded";
}): Promise<{
  imageUrl: string;
  imageMode: "realistic" | "diagram";
  imageSourceLabel: string;
}> {
  const requestedMode = params.imageMode || "auto";

  if (requestedMode === "realistic" || requestedMode === "auto") {
    const photoResult = await fetchRealisticComponentPhoto({
      projectId: params.projectId,
      sceneId: params.sceneId,
      explicitQuery: params.componentPhotoQuery,
      topic: params.topic,
      sceneTitle: params.sceneTitle,
      imagePrompt: params.imagePrompt,
      narration: params.narration,
    });
    if (photoResult) {
      return {
        imageUrl: photoResult.imageUrl,
        imageMode: "realistic",
        imageSourceLabel: photoResult.sourceLabel,
      };
    }
  }

  try {
    const svgResult = await generateRichTechnicalSvg({
      projectId: params.projectId,
      sceneId: params.sceneId,
      topic: params.topic,
      researchSummary: params.researchSummary,
      sceneTitle: params.sceneTitle,
      narration: params.narration,
      imagePrompt: params.imagePrompt,
      diagramLabels: params.diagramLabels,
      visualStyle: params.visualStyle,
    });

    return {
      imageUrl: svgResult.imageUrl,
      imageMode: "diagram",
      imageSourceLabel: svgResult.sourceLabel,
    };
  } catch {
    if (requestedMode === "diagram") {
      const photoBackup = await fetchRealisticComponentPhoto({
        projectId: params.projectId,
        sceneId: params.sceneId,
        explicitQuery: params.componentPhotoQuery,
        topic: params.topic,
        sceneTitle: params.sceneTitle,
        imagePrompt: params.imagePrompt,
        narration: params.narration,
      });
      if (photoBackup) {
        return {
          imageUrl: photoBackup.imageUrl,
          imageMode: "realistic",
          imageSourceLabel: photoBackup.sourceLabel,
        };
      }
    }
    const fallback = buildFallbackTechnicalDiagramSvg({
      projectId: params.projectId,
      sceneId: params.sceneId,
      topic: params.topic,
      sceneTitle: params.sceneTitle,
      diagramLabels: params.diagramLabels,
    });
    return {
      imageUrl: fallback.imageUrl,
      imageMode: "diagram",
      imageSourceLabel: fallback.sourceLabel,
    };
  }
}

// ---------- AGENT 3: VOICEOVER & TTS AGENT ----------
export async function runVoiceAgent(params: {
  projectId: string;
  sceneId: string;
  model: string;
  text: string;
  voiceDirection?: string;
  voiceName?: string;
}): Promise<{
  audioUrl: string;
  audioBase64: string;
  mimeType: string;
  sampleRate: number;
  durationSeconds: number;
  byteLength: number;
  speechEnvelope: number[];
  modelUsed: string;
}> {
  const requestedModel = ALLOWED_TTS_MODELS.has(params.model)
    ? params.model
    : "gemini-3.8-flash-lite-tts";
  const voiceName =
    params.voiceName && ALLOWED_VOICES.has(params.voiceName)
      ? params.voiceName
      : "Puck";

  const part: { text: string; speechMetadata?: { style: string } } = {
    text: params.text.trim(),
  };
  if (params.voiceDirection?.trim()) {
    part.speechMetadata = { style: params.voiceDirection.trim() };
  }

  const synthesizeWithModel = (modelName: string, maxAttempts = 2) =>
    runWithAiPool(
      (ai) =>
        ai.models.generateContent({
          model: modelName,
          contents: [{ role: "user", parts: [part] }],
          config: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        }),
      {
        agentRole: "voice_actor",
        taskLabel: `Voiceover (${voiceName}): ${params.sceneId}`,
        modelName,
        maxAttempts,
      }
    );

  let activeModel = requestedModel;
  let response;
  try {
    response = await synthesizeWithModel(requestedModel, 2);
  } catch (primaryErr) {
    const primaryInfo = extractApiError(primaryErr);
    const alternateModel =
      requestedModel === "gemini-3.8-flash-tts"
        ? "gemini-3.8-flash-lite-tts"
        : "gemini-3.8-flash-tts";
    if (primaryInfo.status === 429 || primaryInfo.status === 503) {
      activeModel = alternateModel;
      await new Promise((r) => setTimeout(r, 1800));
      try {
        response = await synthesizeWithModel(activeModel, 3);
      } catch (altErr) {
        const altInfo = extractApiError(altErr);
        if (altInfo.status === 503 || altInfo.status === 429) {
          activeModel = requestedModel;
          await new Promise((r) => setTimeout(r, 3200));
          response = await synthesizeWithModel(activeModel, 2);
        } else {
          throw altErr;
        }
      }
    } else {
      throw primaryErr;
    }
  }

  const base64Data =
    response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Data) {
    throw new Error("No audio data was returned by Gemini TTS.");
  }

  const rawBuffer = Buffer.from(base64Data, "base64");
  const { wavBuffer, sampleRate, durationSeconds } = ensureWavBuffer(rawBuffer);
  const speechEnvelope = computeWavEnvelope(wavBuffer, 20);

  const safeProj = (params.projectId || "proj").replace(/[^a-zA-Z0-9_-]/g, "");
  const safeScene = (params.sceneId || "clip").replace(/[^a-zA-Z0-9_-]/g, "");
  const fileName = `${safeProj}_${safeScene}_${Date.now()}.wav`;
  const audioUrl = saveAudioFile(fileName, wavBuffer);

  return {
    audioUrl,
    audioBase64: wavBuffer.toString("base64"),
    mimeType: "audio/wav",
    sampleRate,
    durationSeconds,
    byteLength: wavBuffer.length,
    speechEnvelope,
    modelUsed: activeModel,
  };
}

// ---------- AGENT 4: GENERAL MANAGER (QA SUPERVISOR & AUTO-RESTART) ----------
export interface AuditProjectInput {
  id: string;
  name: string;
  topic: string;
  audience: string;
  visualStyle: string;
  characterId?: string;
  companionId?: string;
  ttsModel: string;
  voiceName: string;
  voiceDirection: string;
  researchSummary?: string;
  researchSources?: Array<{ title: string; uri: string }>;
  scenes: Array<{
    id: string;
    order: number;
    title: string;
    speaker?: "primary" | "companion";
    speakerName?: string;
    narration: string;
    durationSec: number;
    visualType: string;
    headline: string;
    diagramLabels: string[];
    visualMetaphor: string;
    imagePrompt?: string;
    componentPhotoQuery?: string;
    imageMode?: "auto" | "realistic" | "diagram" | "uploaded";
    imageSourceLabel?: string;
    imageUrl?: string;
    audioUrl?: string;
    audioDurationSec?: number;
    speechEnvelope?: number[];
  }>;
}

function resolveRepairCompanionVoice(
  companionId?: string,
  primaryVoice?: string
): { voiceName: string; voiceDirection: string } {
  if (companionId === "char-maya") {
    return {
      voiceName: "Kore",
      voiceDirection:
        "Warm, articulate, curious female science partner speaking natural international English at an upbeat conversational pace.",
    };
  }
  if (companionId === "char-javi") {
    return {
      voiceName: "Puck",
      voiceDirection:
        "Friendly, confident male electronics educator speaking natural international English at a lively conversational pace.",
    };
  }
  if (primaryVoice === "Fenrir") {
    return {
      voiceName: "Kore",
      voiceDirection:
        "Warm, articulate, curious female science partner speaking natural international English at an upbeat conversational pace.",
    };
  }
  return {
    voiceName: "Fenrir",
    voiceDirection:
      "Confident, crisp, inquisitive young adult male co-host speaking natural international English when asking questions and reacting.",
  };
}

function isStorageFileValid(storageUrl: string | undefined, minBytes: number): boolean {
  if (!storageUrl || !storageUrl.startsWith("/storage/")) return false;
  const rel = storageUrl.replace(/^\/storage\//, "");
  const resolvedRoot = path.resolve(STORAGE_ROOT);
  const fullPath = path.resolve(resolvedRoot, rel);
  if (!fullPath.startsWith(resolvedRoot + path.sep)) return false;
  if (!fs.existsSync(fullPath)) return false;
  const stat = fs.statSync(fullPath);
  return stat.isFile() && stat.size >= minBytes;
}

const BUILTIN_SCHEMATIC_TYPES = new Set([
  "circuit_direct_led",
  "circuit_series_resistor",
  "water_pipe_analogy",
  "formula_board",
  "comparison_split",
  "cta_card",
]);

export function runGeneralManagerAudit(project: AuditProjectInput) {
  const researchOk = Boolean(project.researchSummary && project.researchSummary.trim().length > 40);
  const restartedTasks: string[] = [];

  const sceneChecks = project.scenes.map((scene) => {
    const narrationOk = Boolean(scene.narration && scene.narration.trim().length >= 8);

    const requiresCustomAsset =
      !BUILTIN_SCHEMATIC_TYPES.has(scene.visualType) || Boolean(scene.imageUrl);
    const hasValidImageFile = isStorageFileValid(scene.imageUrl, 350);
    const visualOk = !requiresCustomAsset || hasValidImageFile;
    const visualDetail = !requiresCustomAsset
      ? `Built-in schematic (${scene.visualType})`
      : hasValidImageFile
      ? scene.imageSourceLabel || "Verified image on disk"
      : scene.imageUrl
      ? "Image file missing or corrupted on disk"
      : "No custom visual generated yet";

    const hasValidAudioFile = isStorageFileValid(scene.audioUrl, 1000);
    const voiceOk =
      !scene.narration.trim() ||
      (hasValidAudioFile && Number(scene.audioDurationSec || 0) >= 0.6);
    const voiceDetail = !scene.narration.trim()
      ? "Silent scene"
      : voiceOk
      ? `Verified WAV (${Number(scene.audioDurationSec || 0).toFixed(1)}s)`
      : scene.audioUrl
      ? "Voiceover WAV missing on disk"
      : "Voiceover not synthesized yet";

    return {
      sceneId: scene.id,
      sceneOrder: scene.order,
      sceneTitle: scene.title,
      narrationOk,
      visualOk,
      visualDetail,
      voiceOk,
      voiceDetail,
      restartedAgents: [] as Array<
        "researcher" | "storyboarder" | "visual_artist" | "voice_actor"
      >,
    };
  });

  const storyboardOk = sceneChecks.every((c) => c.narrationOk);
  const visualsOk = sceneChecks.every((c) => c.visualOk);
  const voiceoversOk = sceneChecks.every((c) => c.voiceOk);
  const incompleteCount = sceneChecks.filter(
    (c) => !c.narrationOk || !c.visualOk || !c.voiceOk
  ).length + (researchOk ? 0 : 1);

  const approved = researchOk && storyboardOk && visualsOk && voiceoversOk;

  return {
    checkedAt: new Date().toISOString(),
    approved,
    summary: approved
      ? `All ${project.scenes.length} scenes verified complete across Research, Script, Visuals, and Voiceover.`
      : `General Manager detected ${incompleteCount} incomplete deliverable(s) requiring agent action.`,
    researchOk,
    storyboardOk,
    visualsOk,
    voiceoversOk,
    incompleteCount,
    restartedTasks,
    sceneChecks,
  };
}

export async function runGeneralManagerVerifyAndRepair(
  project: AuditProjectInput,
  autoRepair = true
) {
  let workingProject: AuditProjectInput = {
    ...project,
    scenes: project.scenes.map((s) => ({ ...s })),
  };
  let initialAudit = runGeneralManagerAudit(workingProject);

  if (!autoRepair || initialAudit.approved) {
    return { project: workingProject, report: initialAudit };
  }

  const restartedTasks: string[] = [];
  const sceneRestartMap = new Map<
    string,
    Set<"researcher" | "storyboarder" | "visual_artist" | "voice_actor">
  >();
  const markRestart = (
    sceneId: string,
    agent: "researcher" | "storyboarder" | "visual_artist" | "voice_actor"
  ) => {
    if (!sceneRestartMap.has(sceneId)) {
      sceneRestartMap.set(sceneId, new Set());
    }
    sceneRestartMap.get(sceneId)!.add(agent);
  };

  // 1. Restart Research Agent if topic brief is incomplete
  if (!initialAudit.researchOk && workingProject.topic.trim()) {
    try {
      const research = await runResearchAgent({
        topic: workingProject.topic,
        audience: workingProject.audience,
      });
      if (research.researchSummary) {
        workingProject.researchSummary = research.researchSummary;
        if (research.researchSources.length > 0) {
          workingProject.researchSources = research.researchSources;
        }
        restartedTasks.push("Research Agent: Completed missing topic brief");
      }
    } catch {
      restartedTasks.push("Research Agent: Retry attempted (rate/network limit)");
    }
  }

  // 2. Restart Storyboard, Image & Voice Agents strictly for incomplete scenes (up to 2 attempts each)
  for (let i = 0; i < workingProject.scenes.length; i++) {
    const check = initialAudit.sceneChecks[i];
    let scene = workingProject.scenes[i];

    if (check && !check.narrationOk) {
      markRestart(scene.id, "storyboarder");
      try {
        const lineRes = await runWithAiPool(
          (ai) =>
            ai.models.generateContent({
              model: "gemini-4-hydrogen",
              contents: `Write 1-2 crisp, engaging spoken narration sentences (18-32 words) for Scene ${scene.order} ("${scene.title}") in a video about "${workingProject.topic}". Headline: "${scene.headline}". Visual: "${scene.visualMetaphor}". Return ONLY the spoken sentences.`,
              config: { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
            }),
          {
            agentRole: "storyboarder",
            taskLabel: `GM Repair Script: S${scene.order}`,
            modelName: "gemini-4-hydrogen",
          }
        );
        const repairedNarration = (lineRes.text || "").trim().replace(/^["']|["']$/g, "");
        if (repairedNarration.length >= 8) {
          scene = { ...scene, narration: repairedNarration };
          workingProject.scenes[i] = scene;
          restartedTasks.push(
            `Storyboard Agent: Wrote missing narration for Scene ${scene.order}`
          );
        }
      } catch {
        restartedTasks.push(
          `Storyboard Agent: Could not repair Scene ${scene.order} narration`
        );
      }
    }

    if (check && !check.visualOk) {
      markRestart(scene.id, "visual_artist");
      let repairedVisual = false;
      for (let attempt = 1; attempt <= 2 && !repairedVisual; attempt++) {
        try {
          const imgRes = await runImageAgent({
            projectId: workingProject.id,
            sceneId: scene.id,
            topic: workingProject.topic,
            researchSummary: workingProject.researchSummary,
            sceneTitle: scene.title,
            narration: scene.narration,
            imagePrompt: scene.imagePrompt || scene.visualMetaphor || scene.title,
            componentPhotoQuery: scene.componentPhotoQuery,
            diagramLabels: scene.diagramLabels,
            visualStyle: workingProject.visualStyle,
            imageMode:
              attempt === 2
                ? "diagram"
                : scene.imageMode === "uploaded"
                ? "realistic"
                : scene.imageMode || "realistic",
          });
          if (isStorageFileValid(imgRes.imageUrl, 350)) {
            workingProject.scenes[i] = {
              ...workingProject.scenes[i],
              imageUrl: imgRes.imageUrl,
              imageMode: imgRes.imageMode,
              imageSourceLabel: imgRes.imageSourceLabel,
            };
            repairedVisual = true;
            restartedTasks.push(
              `Image Agent: Regenerated Scene ${scene.order} (${imgRes.imageSourceLabel})`
            );
          }
        } catch {
          // Will attempt diagram fallback on attempt 2
        }
      }
      if (!repairedVisual) {
        restartedTasks.push(
          `Image Agent: Failed Scene ${scene.order} visual repair`
        );
      }
    }

    if (check && !check.voiceOk && scene.narration.trim()) {
      markRestart(scene.id, "voice_actor");
      let repairedVoice = false;
      const isCompanionScene = scene.speaker === "companion";
      const companionVoice = resolveRepairCompanionVoice(
        workingProject.companionId,
        workingProject.voiceName
      );
      const targetVoiceName = isCompanionScene
        ? companionVoice.voiceName
        : workingProject.voiceName;
      const targetVoiceDirection = isCompanionScene
        ? companionVoice.voiceDirection
        : workingProject.voiceDirection;

      for (let attempt = 1; attempt <= 2 && !repairedVoice; attempt++) {
        try {
          const voiceRes = await runVoiceAgent({
            projectId: workingProject.id,
            sceneId: scene.id,
            model:
              attempt === 2 ? "gemini-3.8-flash-lite-tts" : workingProject.ttsModel,
            text: scene.narration,
            voiceDirection: targetVoiceDirection,
            voiceName: targetVoiceName,
          });
          if (isStorageFileValid(voiceRes.audioUrl, 1000)) {
            const syncedDur = Math.max(
              1.5,
              Number((voiceRes.durationSeconds + 0.25).toFixed(2))
            );
            workingProject.scenes[i] = {
              ...workingProject.scenes[i],
              audioUrl: voiceRes.audioUrl,
              audioDurationSec: syncedDur,
              durationSec: syncedDur,
              speechEnvelope: voiceRes.speechEnvelope,
            };
            repairedVoice = true;
            restartedTasks.push(
              `Voice Agent: Re-synthesized Scene ${scene.order} audio (${syncedDur.toFixed(1)}s)`
            );
          }
        } catch {
          // Will retry with flash-lite-tts on attempt 2
        }
      }
      if (!repairedVoice) {
        restartedTasks.push(
          `Voice Agent: Scene ${scene.order} voiceover paused (rate/quota limit)`
        );
      }
    }
  }

  // Re-run final GM audit to confirm true completion status
  const finalAudit = runGeneralManagerAudit(workingProject);
  finalAudit.restartedTasks = restartedTasks;
  finalAudit.sceneChecks = finalAudit.sceneChecks.map((sc) => ({
    ...sc,
    restartedAgents: Array.from(sceneRestartMap.get(sc.sceneId) || []),
  }));

  if (restartedTasks.length > 0 && finalAudit.approved) {
    finalAudit.summary = `General Manager verified & repaired ${restartedTasks.length} task(s). All deliverables complete.`;
  }

  return { project: workingProject, report: finalAudit };
}
