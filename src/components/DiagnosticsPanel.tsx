import { CheckCircle2, RefreshCw, XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import type { DiagnosticsReport } from "../types/studio";

export function DiagnosticsPanel() {
  const [report, setReport] = useState<DiagnosticsReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDiagnostics = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/diagnostics");
      if (!res.ok) throw new Error("Failed to inspect environment.");
      const data = (await res.json()) as DiagnosticsReport;
      setReport(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load diagnostics."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDiagnostics();
  }, []);

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div>
            <h1 className="text-xl font-display font-bold text-slate-900">
              Environment &amp; Cost Diagnostics
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Live hardware, FFmpeg encoder, and AI provider verification on this runtime.
            </p>
          </div>
          <button
            type="button"
            onClick={loadDiagnostics}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>Refresh Check</span>
          </button>
        </div>

        {error && (
          <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
            {error}
          </div>
        )}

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
    </div>
  );
}
