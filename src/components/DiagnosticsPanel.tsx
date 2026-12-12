import {
  Activity,
  ArrowRightLeft,
  CheckCircle2,
  Cpu,
  KeyRound,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  AgentMonitorSnapshot,
  AgentQueueStatus,
  DiagnosticsReport,
} from "../types/studio";

type SubView = "monitor" | "environment";
type QueueFilter = "all" | "active" | "completed" | "paused" | "failed";

const AGENT_COLORS: Record<string, string> = {
  researcher: "#2563eb",
  storyboarder: "#0f172a",
  visual_artist: "#16a34a",
  voice_actor: "#d97706",
  general_manager: "#7c3aed",
  translator: "#0891b2",
};

function formatCompactNumber(value: number): string {
  return new Intl.NumberFormat("en-US").format(Math.max(0, Math.round(value)));
}

function formatIsoTime(iso: string | null): string {
  if (!iso) return "—";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "—";
  return dt.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatQueueStatusLabel(status: AgentQueueStatus): {
  text: string;
  colorClass: string;
} {
  switch (status) {
    case "running":
      return { text: "Running", colorClass: "text-blue-700" };
    case "queued":
      return { text: "Queued", colorClass: "text-slate-700" };
    case "rotated":
      return { text: "Rotated", colorClass: "text-amber-700" };
    case "completed":
      return { text: "Completed", colorClass: "text-emerald-700" };
    case "paused":
      return { text: "Paused · Quota", colorClass: "text-amber-700" };
    case "failed":
      return { text: "Failed", colorClass: "text-red-700" };
    default:
      return { text: status, colorClass: "text-slate-600" };
  }
}

export function DiagnosticsPanel() {
  const [subView, setSubView] = useState<SubView>("monitor");
  const [snapshot, setSnapshot] = useState<AgentMonitorSnapshot | null>(null);
  const [report, setReport] = useState<DiagnosticsReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [mutating, setMutating] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const [queueFilter, setQueueFilter] = useState<QueueFilter>("all");
  const [queueSearch, setQueueSearch] = useState("");
  const [budgetDrafts, setBudgetDrafts] = useState<Record<string, string>>({});

  const loadAll = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError(null);
    try {
      const [monRes, diagRes] = await Promise.all([
        fetch("/api/agents/monitor", { cache: "no-store" }),
        fetch("/api/diagnostics"),
      ]);
      if (!monRes.ok) throw new Error("Failed to inspect agent monitor.");
      if (!diagRes.ok) throw new Error("Failed to inspect environment.");

      const monData = (await monRes.json()) as {
        snapshot: AgentMonitorSnapshot;
      };
      const diagData = (await diagRes.json()) as DiagnosticsReport;

      setSnapshot(monData.snapshot);
      setReport(diagData);
      setBudgetDrafts((prev) => {
        const next: Record<string, string> = { ...prev };
        for (const slot of monData.snapshot.slots) {
          if (next[slot.slotId] === undefined) {
            next[slot.slotId] = String(slot.creditBudget);
          }
        }
        return next;
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load monitor telemetry."
      );
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = window.setInterval(() => {
      loadAll(true);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [autoRefresh, loadAll]);

  const handleRotateSlot = async (targetSlotId?: string) => {
    setMutating(true);
    setError(null);
    setActionNotice(null);
    try {
      const res = await fetch("/api/agents/pool/rotate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(targetSlotId ? { targetSlotId } : {}),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        snapshot?: AgentMonitorSnapshot;
      };
      if (!res.ok) throw new Error(data.error || "Slot rotation failed.");
      if (data.snapshot) setSnapshot(data.snapshot);
      if (data.ok === false) {
        setActionNotice(
          "Only one API key slot is currently configured. Add fallback keys in Settings > Secrets to enable multi-slot rotation."
        );
      } else {
        setActionNotice("Active API slot rotated cleanly.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Slot rotation failed.");
    } finally {
      setMutating(false);
    }
  };

  const handleResetCooldowns = async (
    slotId?: string,
    resetCredits = false
  ) => {
    setMutating(true);
    setError(null);
    setActionNotice(null);
    try {
      const res = await fetch("/api/agents/pool/reset-cooldown", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slotId, resetCredits }),
      });
      const data = (await res.json()) as {
        error?: string;
        snapshot?: AgentMonitorSnapshot;
      };
      if (!res.ok) throw new Error(data.error || "Reset failed.");
      if (data.snapshot) {
        setSnapshot(data.snapshot);
        setActionNotice(
          resetCredits
            ? "Agent credit counters and cooldown timers cleared."
            : "Cooldown timers cleared across API slots."
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reset failed.");
    } finally {
      setMutating(false);
    }
  };

  const handleSaveSlotBudget = async (slotId: string) => {
    const parsed = Number(budgetDrafts[slotId]);
    if (!Number.isFinite(parsed) || parsed < 100 || parsed > 1000000) {
      setError("Credit ceiling must be a number between 100 and 1,000,000.");
      return;
    }
    setMutating(true);
    setError(null);
    setActionNotice(null);
    try {
      const res = await fetch("/api/agents/pool/budget", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slotId, creditBudget: Math.round(parsed) }),
      });
      const data = (await res.json()) as {
        error?: string;
        snapshot?: AgentMonitorSnapshot;
      };
      if (!res.ok) throw new Error(data.error || "Failed to update ceiling.");
      if (data.snapshot) {
        setSnapshot(data.snapshot);
        setBudgetDrafts((prev) => ({
          ...prev,
          [slotId]: String(Math.round(parsed)),
        }));
        setActionNotice(
          `Updated credit ceiling to ${formatCompactNumber(parsed)} credits.`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save budget.");
    } finally {
      setMutating(false);
    }
  };

  const handleClearQueue = async () => {
    setMutating(true);
    setError(null);
    setActionNotice(null);
    try {
      const res = await fetch("/api/agents/queue/clear", { method: "POST" });
      const data = (await res.json()) as {
        error?: string;
        snapshot?: AgentMonitorSnapshot;
      };
      if (!res.ok) throw new Error(data.error || "Failed to clear history.");
      if (data.snapshot) {
        setSnapshot(data.snapshot);
        setActionNotice("Completed queue history cleared.");
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to clear queue history."
      );
    } finally {
      setMutating(false);
    }
  };

  const totalAgentCompleted = useMemo(
    () =>
      snapshot
        ? snapshot.agents.reduce((sum, a) => sum + a.requestsCompleted, 0)
        : 0,
    [snapshot]
  );

  const totalAgentCredits = useMemo(
    () =>
      snapshot
        ? snapshot.agents.reduce((sum, a) => sum + a.creditsUsed, 0)
        : 0,
    [snapshot]
  );

  const maxAgentCreditScale = useMemo(() => {
    if (!snapshot) return 100;
    const peak = Math.max(
      10,
      ...snapshot.agents.map((a) => a.creditsUsed)
    );
    return Math.ceil(peak * 1.15);
  }, [snapshot]);

  const filteredQueue = useMemo(() => {
    if (!snapshot) return [];
    const term = queueSearch.trim().toLowerCase();
    return snapshot.queue.filter((item) => {
      if (queueFilter === "active") {
        if (
          item.status !== "running" &&
          item.status !== "queued" &&
          item.status !== "rotated"
        ) {
          return false;
        }
      } else if (queueFilter !== "all" && item.status !== queueFilter) {
        return false;
      }
      if (!term) return true;
      return (
        item.taskLabel.toLowerCase().includes(term) ||
        item.agentName.toLowerCase().includes(term) ||
        item.modelUsed.toLowerCase().includes(term) ||
        item.slotLabel.toLowerCase().includes(term)
      );
    });
  }, [snapshot, queueFilter, queueSearch]);

  const activeSlot = useMemo(
    () => snapshot?.slots.find((s) => s.isActive) || snapshot?.slots[0] || null,
    [snapshot]
  );

  const budgetUtilizationPct =
    snapshot && snapshot.totalCreditBudget > 0
      ? Math.min(
          100,
          Math.round((snapshot.totalCreditsUsed / snapshot.totalCreditBudget) * 100)
        )
      : 0;

  return (
    <div className="space-y-6">
      {/* Header & View Switcher */}
      <section className="bg-white border border-[#e3e4df] rounded-xl p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-lg sm:text-xl font-display font-bold text-[#121316]">
              Agent Credit Monitor &amp; Fallback Queue
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-[#6e737d]">
              Real-time credit telemetry across specialist agents with automatic API slot failover when limits are reached.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex rounded-lg bg-[#f1f2ef] p-1"
              role="tablist"
              aria-label="Monitor views"
            >
              <button
                type="button"
                role="tab"
                aria-selected={subView === "monitor"}
                onClick={() => setSubView("monitor")}
                className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  subView === "monitor"
                    ? "bg-white text-[#121316] shadow-xs"
                    : "text-[#6e737d] hover:text-[#121316]"
                }`}
              >
                <Activity className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Credits &amp; Queue</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={subView === "environment"}
                onClick={() => setSubView("environment")}
                className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  subView === "environment"
                    ? "bg-white text-[#121316] shadow-xs"
                    : "text-[#6e737d] hover:text-[#121316]"
                }`}
              >
                <Cpu className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Runtime &amp; Cost</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setAutoRefresh((v) => !v)}
              className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                autoRefresh
                  ? "bg-[#ecfdf5] border-[#bbf7d0] text-[#15803d]"
                  : "bg-white border-[#e3e4df] text-[#6e737d] hover:bg-[#f1f2ef]"
              }`}
            >
              <span>{autoRefresh ? "4s Live Sync: On" : "4s Live Sync: Off"}</span>
            </button>

            <button
              type="button"
              onClick={() => loadAll(false)}
              disabled={loading || mutating}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[#121316] bg-white hover:bg-[#f1f2ef] border border-[#e3e4df] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="mt-4 p-3 rounded-lg bg-[#fef2f2] border border-[#fecaca] text-sm text-[#991b1b]">
            {error}
          </div>
        )}
        {actionNotice && (
          <div className="mt-4 p-3 rounded-lg bg-[#ecfdf5] border border-[#bbf7d0] text-sm text-[#14532d]">
            {actionNotice}
          </div>
        )}
      </section>

      {subView === "monitor" && snapshot && (
        <>
          {/* 4-Column KPI Summary Strip */}
          <section className="bg-white border border-[#e3e4df] rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#e3e4df]">
            <div className="p-5">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Pool Credits Used
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <span className="text-2xl font-display font-bold font-mono tabular-nums text-slate-900">
                  {formatCompactNumber(snapshot.totalCreditsUsed)}
                </span>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  / {formatCompactNumber(snapshot.totalCreditBudget)} ({budgetUtilizationPct}%)
                </span>
              </div>
              <div className="mt-3 h-1.5 w-full bg-slate-100 rounded overflow-hidden">
                <div
                  className={`h-full transition-[width] ${
                    budgetUtilizationPct >= 90
                      ? "bg-amber-500"
                      : "bg-blue-600"
                  }`}
                  style={{ width: `${budgetUtilizationPct}%` }}
                />
              </div>
            </div>

            <div className="p-5">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Healthy API Key Slots
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <span className="text-2xl font-display font-bold font-mono tabular-nums text-slate-900">
                  {snapshot.healthySlots} / {snapshot.totalSlots}
                </span>
                <span
                  className={`text-xs font-semibold ${
                    snapshot.healthySlots > 0
                      ? "text-emerald-700"
                      : "text-red-700"
                  }`}
                >
                  {snapshot.healthySlots > 0 ? "Pool Ready" : "Exhausted"}
                </span>
              </div>
              <div className="mt-2.5 text-xs text-slate-500 truncate">
                {activeSlot
                  ? `Active: ${activeSlot.label} · ${activeSlot.maskedKey}`
                  : "No active Gemini key detected"}
              </div>
            </div>

            <div className="p-5">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Tokens Processed
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <span className="text-2xl font-display font-bold font-mono tabular-nums text-slate-900">
                  {formatCompactNumber(snapshot.totalTokensUsed)}
                </span>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {formatCompactNumber(totalAgentCompleted)} tasks
                </span>
              </div>
              <div className="mt-2.5 text-xs text-slate-500 font-mono tabular-nums">
                Updated {formatIsoTime(snapshot.updatedAt)}
              </div>
            </div>

            <div className="p-5">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Automatic Rotations
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <span className="text-2xl font-display font-bold font-mono tabular-nums text-slate-900">
                  {formatCompactNumber(snapshot.totalRotations)}
                </span>
                <span className="text-xs font-medium text-slate-600">
                  Failover events
                </span>
              </div>
              <div className="mt-2.5 text-xs text-slate-500 truncate">
                {snapshot.failoverEvents[0]
                  ? `Last: ${snapshot.failoverEvents[0].fromSlotLabel} -> ${snapshot.failoverEvents[0].toSlotLabel}`
                  : "No fallback switches yet"}
              </div>
            </div>
          </section>

          {/* Per-Agent Credit Usage Chart & Breakdown Table */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-display font-semibold text-slate-900">
                  Credit Consumption by Specialist Agent
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Weighted credit tracking per agent role based on real Gemini prompt + output token metadata and TTS synthesis calls.
                </p>
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-600">
                Total Agent Credits: {formatCompactNumber(totalAgentCredits)}
              </div>
            </div>

            {/* Clean SVG Proportional Credit Bar Chart */}
            <div className="border border-slate-200 rounded-lg p-4 bg-slate-50/50">
              <svg
                viewBox="0 0 820 216"
                className="w-full h-auto block"
                role="img"
                aria-label="Bar chart of credits consumed per specialist agent"
              >
                {/* Vertical Gridlines */}
                {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
                  const x = 190 + tick * 520;
                  const val = Math.round(maxAgentCreditScale * tick);
                  return (
                    <g key={tick}>
                      <line
                        x1={x}
                        y1={14}
                        x2={x}
                        y2={182}
                        stroke="#e2e8f0"
                        strokeDasharray={tick === 0 ? undefined : "3 3"}
                        strokeWidth={1}
                      />
                      <text
                        x={x}
                        y={202}
                        textAnchor="middle"
                        fill="#64748b"
                        fontSize="11"
                        fontFamily="ui-monospace, SFMono-Regular, monospace"
                      >
                        {formatCompactNumber(val)}
                      </text>
                    </g>
                  );
                })}

                {snapshot.agents.map((agent, idx) => {
                  const y = 20 + idx * 27;
                  const barWidth =
                    agent.creditsUsed > 0
                      ? Math.max(
                          6,
                          Math.round(
                            (agent.creditsUsed / maxAgentCreditScale) * 520
                          )
                        )
                      : 0;
                  const color = AGENT_COLORS[agent.role] || "#334155";
                  const sharePct =
                    totalAgentCredits > 0
                      ? Math.round((agent.creditsUsed / totalAgentCredits) * 100)
                      : 0;

                  return (
                    <g key={agent.role}>
                      <text
                        x={178}
                        y={y + 13}
                        textAnchor="end"
                        fill="#0f172a"
                        fontSize="12"
                        fontWeight="600"
                      >
                        {agent.name.replace(" Agent", "")}
                      </text>
                      <rect
                        x={190}
                        y={y + 2}
                        width={520}
                        height={14}
                        rx={3}
                        fill="#e2e8f0"
                        opacity={0.55}
                      />
                      {barWidth > 0 && (
                        <rect
                          x={190}
                          y={y + 2}
                          width={barWidth}
                          height={14}
                          rx={3}
                          fill={color}
                        />
                      )}
                      <text
                        x={722}
                        y={y + 13}
                        fill="#334155"
                        fontSize="11"
                        fontFamily="ui-monospace, SFMono-Regular, monospace"
                      >
                        {formatCompactNumber(agent.creditsUsed)} cr · {sharePct}%
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Detailed Agent Telemetry Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <th className="py-2.5 pr-4">Agent Role</th>
                    <th className="py-2.5 px-3">Primary / Fallback Chain</th>
                    <th className="py-2.5 px-3 text-right">Completed</th>
                    <th className="py-2.5 px-3 text-right">Failed</th>
                    <th className="py-2.5 px-3 text-right">Tokens (In / Out)</th>
                    <th className="py-2.5 px-3 text-right">Credits</th>
                    <th className="py-2.5 pl-3 text-right">Rotations</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {snapshot.agents.map((agent) => {
                    const color = AGENT_COLORS[agent.role] || "#334155";
                    return (
                      <tr key={agent.role} className="hover:bg-slate-50/70">
                        <td className="py-3 pr-4">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-2.5 h-2.5 rounded-sm shrink-0"
                              style={{ backgroundColor: color }}
                              aria-hidden="true"
                            />
                            <div>
                              <div className="font-semibold text-slate-900">
                                {agent.name}
                              </div>
                              <div className="text-xs text-slate-500">
                                {agent.description}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-slate-600">
                          <div>{agent.primaryModel}</div>
                          <div className="text-slate-400">
                            Fallback: {agent.fallbackModel}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900">
                          {formatCompactNumber(agent.requestsCompleted)}
                        </td>
                        <td
                          className={`py-3 px-3 text-right font-mono tabular-nums ${
                            agent.requestsFailed > 0
                              ? "text-red-700 font-semibold"
                              : "text-slate-500"
                          }`}
                        >
                          {formatCompactNumber(agent.requestsFailed)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-slate-700">
                          {formatCompactNumber(agent.promptTokens)} /{" "}
                          {formatCompactNumber(agent.outputTokens)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatCompactNumber(agent.creditsUsed)}
                        </td>
                        <td className="py-3 pl-3 text-right font-mono tabular-nums text-slate-700">
                          {formatCompactNumber(agent.rotationsTriggered)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* API Key Slot Pool & Credit Budget Failover Order */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-display font-semibold text-slate-900">
                  API Key Pool &amp; Automatic Fallback Order
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  When the active slot reaches its credit ceiling or returns a 429 quota error, queued tasks immediately rotate to the next healthy fallback slot.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={mutating || snapshot.slots.length <= 1}
                  onClick={() => handleRotateSlot()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Rotate Active Slot</span>
                </button>
                <button
                  type="button"
                  disabled={mutating}
                  onClick={() => handleResetCooldowns(undefined, false)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Clear Cooldowns</span>
                </button>
                <button
                  type="button"
                  disabled={mutating}
                  onClick={() => handleResetCooldowns(undefined, true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Reset Counters</span>
                </button>
              </div>
            </div>

            {snapshot.slots.length === 0 ? (
              <div className="p-4 border border-amber-200 bg-amber-50 rounded-lg text-sm text-amber-900">
                No Gemini API keys detected on the server environment. Configure <code className="font-mono">GEMINI_API_KEY</code> in Settings &gt; Secrets to activate the agent pool.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                      <th className="py-2.5 pr-4">Slot &amp; Env Secret</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3">Credits Used / Ceiling</th>
                      <th className="py-2.5 px-3 text-right">Requests / 429 Hits</th>
                      <th className="py-2.5 px-3">Ceiling Config</th>
                      <th className="py-2.5 pl-3 text-right">Controls</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {snapshot.slots.map((slot) => {
                      const pct =
                        slot.creditBudget > 0
                          ? Math.min(
                              100,
                              Math.round((slot.creditsUsed / slot.creditBudget) * 100)
                            )
                          : 0;
                      const statusMeta =
                        slot.status === "active"
                          ? { text: "Active", cls: "text-emerald-700 font-semibold" }
                          : slot.status === "standby"
                          ? { text: "Standby", cls: "text-slate-600" }
                          : slot.status === "cooldown"
                          ? {
                              text: `Cooldown · ${slot.cooldownRemainingSec}s`,
                              cls: "text-amber-700 font-semibold",
                            }
                          : {
                              text: "Budget Reached",
                              cls: "text-red-700 font-semibold",
                            };

                      return (
                        <tr key={slot.slotId} className="hover:bg-slate-50/60">
                          <td className="py-3 pr-4">
                            <div className="font-semibold text-slate-900">
                              {slot.label}
                            </div>
                            <div className="text-xs font-mono text-slate-500">
                              {slot.envName} · {slot.maskedKey}
                            </div>
                            {slot.lastError && (
                              <div className="text-xs text-red-600 mt-0.5 truncate max-w-xs">
                                {slot.lastError}
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-3">
                            <span className={`text-xs font-mono tabular-nums ${statusMeta.cls}`}>
                              {statusMeta.text}
                            </span>
                            <div className="text-xs text-slate-400 font-mono tabular-nums">
                              Last: {formatIsoTime(slot.lastUsedAt)}
                            </div>
                          </td>

                          <td className="py-3 px-3 min-w-[180px]">
                            <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-700">
                              <span>{formatCompactNumber(slot.creditsUsed)} cr</span>
                              <span>{pct}%</span>
                            </div>
                            <div className="mt-1.5 h-1.5 w-full bg-slate-100 rounded overflow-hidden">
                              <div
                                className={`h-full ${
                                  pct >= 100
                                    ? "bg-red-500"
                                    : pct >= 80
                                    ? "bg-amber-500"
                                    : "bg-emerald-600"
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </td>

                          <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-slate-700">
                            <div>{formatCompactNumber(slot.requestsServed)} ok</div>
                            <div
                              className={
                                slot.quotaHits > 0 ? "text-amber-700" : "text-slate-400"
                              }
                            >
                              {formatCompactNumber(slot.quotaHits)} quota hits
                            </div>
                          </td>

                          <td className="py-3 px-3">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                min={100}
                                max={1000000}
                                step={100}
                                aria-label={`Credit ceiling for ${slot.label}`}
                                value={budgetDrafts[slot.slotId] ?? String(slot.creditBudget)}
                                onChange={(e) =>
                                  setBudgetDrafts((prev) => ({
                                    ...prev,
                                    [slot.slotId]: e.target.value,
                                  }))
                                }
                                className="w-24 px-2 py-1 text-xs font-mono tabular-nums border border-slate-200 rounded bg-white text-slate-900"
                              />
                              <button
                                type="button"
                                disabled={mutating}
                                onClick={() => handleSaveSlotBudget(slot.slotId)}
                                className="px-2.5 py-1 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                Save
                              </button>
                            </div>
                          </td>

                          <td className="py-3 pl-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {!slot.isActive && (
                                <button
                                  type="button"
                                  disabled={mutating}
                                  onClick={() => handleRotateSlot(slot.slotId)}
                                  className="px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  Activate
                                </button>
                              )}
                              {slot.status === "cooldown" && (
                                <button
                                  type="button"
                                  disabled={mutating}
                                  onClick={() => handleResetCooldowns(slot.slotId, false)}
                                  className="px-2.5 py-1 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  Unpause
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
            )}

            <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">
              <KeyRound className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <span className="font-semibold text-slate-800">Adding backup API slots:</span>{" "}
                For security, API keys stay strictly on the server environment. Add backup keys as{" "}
                <code className="font-mono text-slate-800">GEMINI_API_KEY_2</code>,{" "}
                <code className="font-mono text-slate-800">GEMINI_API_KEY_3</code> (up to{" "}
                <code className="font-mono text-slate-800">_10</code>) or comma-separated{" "}
                <code className="font-mono text-slate-800">GEMINI_API_KEYS</code> in{" "}
                <span className="font-semibold text-slate-800">Settings &gt; Secrets</span>. The queue discovers and rotates across all configured slots automatically.
              </div>
            </div>
          </section>

          {/* Live Task Queue & Failover Audit Log */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <section className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-display font-semibold text-slate-900">
                    Persistent Task Queue
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Recent agent invocations, slot assignments, and retries persisted across reloads.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={mutating || snapshot.queue.length === 0}
                  onClick={handleClearQueue}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:text-slate-400 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Clear History</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { id: "all", label: "All" },
                      { id: "active", label: "Running / Rotated" },
                      { id: "completed", label: "Completed" },
                      { id: "paused", label: "Paused" },
                      { id: "failed", label: "Failed" },
                    ] as Array<{ id: QueueFilter; label: string }>
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setQueueFilter(f.id)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md border whitespace-nowrap shrink-0 cursor-pointer ${
                        queueFilter === f.id
                          ? "bg-slate-900 border-slate-900 text-white"
                          : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="relative">
                  <Search
                    className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={queueSearch}
                    onChange={(e) => setQueueSearch(e.target.value)}
                    placeholder="Filter tasks or models..."
                    className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-900 w-52"
                  />
                </div>
              </div>

              {filteredQueue.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
                  No queued or historical tasks match the current filter. Generate a storyboard, scene illustration, or voiceover in Studio to populate live queue telemetry.
                </div>
              ) : (
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
                  {filteredQueue.map((item) => {
                    const st = formatQueueStatusLabel(item.status);
                    return (
                      <div key={item.id} className="px-4 py-3 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-3">
                          <div className="font-semibold text-slate-900 truncate">
                            {item.taskLabel}
                          </div>
                          <span className={`font-semibold shrink-0 ${st.colorClass}`}>
                            {st.text}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-slate-500">
                          <div className="truncate">
                            <span>{item.agentName}</span>
                            <span className="mx-1.5">·</span>
                            <span>{item.slotLabel}</span>
                            <span className="mx-1.5">·</span>
                            <span className="font-mono">{item.modelUsed}</span>
                          </div>
                          <div className="font-mono tabular-nums shrink-0 text-slate-600">
                            {item.creditsUsed} cr · {formatCompactNumber(item.tokensUsed)} tok ·{" "}
                            {item.attempts}x · {formatIsoTime(item.startedAt)}
                          </div>
                        </div>
                        {item.note && (
                          <div className="text-slate-600 pt-0.5">{item.note}</div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div>
                <h2 className="text-base font-display font-semibold text-slate-900">
                  Fallback Rotation Log
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Chronological audit of slot handoffs triggered by credit ceilings, quota cooldowns, or operator switches.
                </p>
              </div>

              {snapshot.failoverEvents.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
                  No slot rotations recorded yet. Automatic rotations appear here immediately when an agent slot rotates.
                </div>
              ) : (
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
                  {snapshot.failoverEvents.map((ev) => (
                    <div key={ev.id} className="px-3.5 py-3 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">
                          {ev.fromSlotLabel} &rarr; {ev.toSlotLabel}
                        </span>
                        <span className="font-mono tabular-nums text-slate-400 shrink-0">
                          {formatIsoTime(ev.timestamp)}
                        </span>
                      </div>
                      <div className="text-slate-600">{ev.reason}</div>
                      <div className="text-[11px] font-mono text-slate-400">
                        Trigger: {ev.agentRole}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}

      {subView === "environment" && (
        <>
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="pb-5 border-b border-slate-100">
              <h2 className="text-base font-display font-semibold text-slate-900">
                Environment &amp; Hardware Diagnostics
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Live hardware, FFmpeg encoder, and AI provider verification on this runtime.
              </p>
            </div>

            {report && (
              <div className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                  <div className="px-4 py-3 bg-slate-50 text-xs font-semibold text-slate-700">
                    Hardware &amp; Runtime
                  </div>
                  <div className="px-4 py-2.5 flex justify-between text-sm">
                    <span className="text-slate-500">Operating System</span>
                    <span className="font-mono text-slate-900">
                      {report.platform} ({report.arch})
                    </span>
                  </div>
                  <div className="px-4 py-2.5 flex justify-between text-sm">
                    <span className="text-slate-500">CPU Cores</span>
                    <span className="font-mono tabular-nums text-slate-900">
                      {report.cpuCores} cores
                    </span>
                  </div>
                  <div className="px-4 py-2.5 flex justify-between text-sm">
                    <span className="text-slate-500">Memory (Free / Total)</span>
                    <span className="font-mono tabular-nums text-slate-900">
                      {report.freeMemoryGb} GB / {report.totalMemoryGb} GB
                    </span>
                  </div>
                  <div className="px-4 py-2.5 flex justify-between text-sm">
                    <span className="text-slate-500">Node.js</span>
                    <span className="font-mono text-slate-900">
                      {report.nodeVersion}
                    </span>
                  </div>
                  <div className="px-4 py-2.5 flex justify-between text-sm">
                    <span className="text-slate-500">Python</span>
                    <span className="font-mono text-slate-900">
                      {report.pythonVersion || "Not installed"}
                    </span>
                  </div>
                  <div className="px-4 py-2.5 flex justify-between text-sm">
                    <span className="text-slate-500">FFmpeg / Codecs</span>
                    <span className="font-mono text-slate-900">
                      {report.ffmpegAvailable
                        ? `Ready (${report.hasLibx264 ? "H.264" : "no x264"} / ${
                            report.hasAac ? "AAC" : "no AAC"
                          })`
                        : "Missing"}
                    </span>
                  </div>
                </div>

                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                  <div className="px-4 py-3 bg-slate-50 text-xs font-semibold text-slate-700">
                    Production Capabilities
                  </div>
                  {[
                    {
                      label: "Code Engine 2D Stickman Animation",
                      ok: report.capabilities.basicAnimation,
                      note: "Canvas 2D vector rig + circuit engine",
                    },
                    {
                      label: "720p H.264 MP4 Rendering",
                      ok: report.capabilities.render720p,
                      note: "Server FFmpeg libx264 + AAC",
                    },
                    {
                      label: "1080p Full HD MP4 Rendering",
                      ok: report.capabilities.render1080p,
                      note: "Verified >= 2 GB RAM + libx264",
                    },
                    {
                      label: "AI Script & Storyboard Planner",
                      ok: report.capabilities.aiScriptAndStoryboard,
                      note: "gemini-4-hydrogen structured JSON",
                    },
                    {
                      label: "AI Voiceover Synthesis (TTS)",
                      ok: report.capabilities.aiVoiceGeneration,
                      note: "gemini-3.8-flash-tts / flash-lite-tts",
                    },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="px-4 py-2.5 flex items-center justify-between gap-4"
                    >
                      <div>
                        <div className="text-sm font-medium text-slate-900">
                          {item.label}
                        </div>
                        <div className="text-xs text-slate-500">{item.note}</div>
                      </div>
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold shrink-0">
                        {item.ok ? (
                          <>
                            <CheckCircle2
                              className="w-4 h-4 text-emerald-600"
                              aria-hidden="true"
                            />
                            <span className="text-emerald-700">Ready</span>
                          </>
                        ) : (
                          <>
                            <XCircle
                              className="w-4 h-4 text-red-600"
                              aria-hidden="true"
                            />
                            <span className="text-red-700">Unavailable</span>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-base font-display font-semibold text-slate-900">
              Cost Estimator &amp; Provider Breakdown
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Code Engine (Mode B) keeps production economical by rendering vector animation, diagrams, SFX, music, and MP4 encoding locally without paid video-model credits.
            </p>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <th className="py-2.5 pr-4">Pipeline Stage</th>
                    <th className="py-2.5 px-4">Default Engine</th>
                    <th className="py-2.5 px-4">Tier / Cost</th>
                    <th className="py-2.5 pl-4">Est. Per 60s Video</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="py-2.5 pr-4 font-medium text-slate-900">
                      Script &amp; Storyboard
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">
                      gemini-4-hydrogen
                    </td>
                    <td className="py-2.5 px-4 text-emerald-700 font-medium">
                      Free-tier eligible
                    </td>
                    <td className="py-2.5 pl-4 font-mono tabular-nums text-slate-700">
                      ~$0.000
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 font-medium text-slate-900">
                      Voiceover Narration
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">
                      gemini-3.8-flash-tts / lite-tts
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">
                      Gemini API quota
                    </td>
                    <td className="py-2.5 pl-4 font-mono tabular-nums text-slate-700">
                      ~$0.00 – $0.02
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 font-medium text-slate-900">
                      Animation, Diagrams &amp; Captions
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">
                      Local Code Engine (Canvas 2D)
                    </td>
                    <td className="py-2.5 px-4 text-emerald-700 font-medium">
                      100% Local / Free
                    </td>
                    <td className="py-2.5 pl-4 font-mono tabular-nums text-slate-700">
                      $0.000
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 font-medium text-slate-900">
                      SFX, Music &amp; MP4 Render
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">
                      Web Audio + FFmpeg libx264
                    </td>
                    <td className="py-2.5 px-4 text-emerald-700 font-medium">
                      100% Local / Free
                    </td>
                    <td className="py-2.5 pl-4 font-mono tabular-nums text-slate-700">
                      $0.000
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
