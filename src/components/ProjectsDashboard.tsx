import { Copy, Download, FileJson, FolderOpen, Plus, Search, Trash2 } from "lucide-react";
import { useState } from "react";
import { PRODUCTION_PRESETS } from "../data/defaults";
import type { Project, StickmanCharacter } from "../types/studio";
import { getTotalProjectDuration } from "../utils/captions";
import { downloadVideoOrAsset, toSafeFilename } from "../utils/download";

interface ProjectsDashboardProps {
  projects: Project[];
  characters: StickmanCharacter[];
  activeProjectId: string | null;
  onOpenProject: (projectId: string) => void;
  onDuplicateProject: (project: Project) => void;
  onDeleteProject: (projectId: string) => void;
  onCreateNew: (presetId?: string) => void;
  onLoadLedTestProject: () => void;
}

export function ProjectsDashboard({
  projects,
  characters,
  activeProjectId,
  onOpenProject,
  onDuplicateProject,
  onDeleteProject,
  onCreateNew,
  onLoadLedTestProject,
}: ProjectsDashboardProps) {
  const [query, setQuery] = useState("");
  const [ratioFilter, setRatioFilter] = useState<string>("all");

  const filtered = projects.filter((p) => {
    const matchesQuery =
      !query.trim() ||
      p.name.toLowerCase().includes(query.toLowerCase()) ||
      p.topic.toLowerCase().includes(query.toLowerCase());
    const matchesRatio =
      ratioFilter === "all" || p.aspectRatio === ratioFilter;
    return matchesQuery && matchesRatio;
  });

  const handleExportJson = (project: Project) => {
    const blob = new Blob([JSON.stringify(project, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.style.display = "none";
    a.href = url;
    a.download = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const handleDownloadMp4 = async (project: Project) => {
    if (!project.lastRender?.mp4Url) return;
    await downloadVideoOrAsset(
      project.lastRender.mp4Url,
      toSafeFilename(project.name, "mp4")
    );
  };

  return (
    <div className="space-y-6">
      {/* Quick Presets Row */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div>
            <h1 className="text-xl font-display font-bold text-slate-900">
              Production Presets &amp; Test Suite
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Start from a calibrated format or open the pre-built LED Resistor 9:16 test video.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onLoadLedTestProject}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors cursor-pointer"
            >
              Open LED Resistor Test Project
            </button>
            <button
              type="button"
              onClick={() => onCreateNew()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Custom Project</span>
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {PRODUCTION_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onCreateNew(preset.id)}
              className="text-left p-4 rounded-lg border border-slate-200 hover:border-blue-600 hover:bg-blue-50/20 transition-colors cursor-pointer"
            >
              <div className="text-xs font-mono text-slate-500">
                {preset.aspectRatio} · {preset.durationSec}s · {preset.platform}
              </div>
              <div className="mt-1.5 text-sm font-display font-semibold text-slate-900">
                {preset.label}
              </div>
              <p className="mt-1 text-xs text-slate-500">{preset.summary}</p>
            </button>
          ))}
        </div>
      </section>

      {/* Saved Projects List */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-lg font-display font-semibold text-slate-900">
              Saved Video Projects
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
              {projects.length} total projects · persisted on server storage
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter projects..."
                aria-label="Filter projects"
                className="pl-9 pr-3 py-1.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {["all", "9:16", "16:9", "1:1"].map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => setRatioFilter(ratio)}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    ratioFilter === ratio
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {ratio === "all" ? "All Ratios" : ratio}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="py-12 text-center border border-dashed border-slate-200 rounded-lg">
            <p className="text-sm text-slate-500">
              No projects match your current filter.
            </p>
            <button
              type="button"
              onClick={() => onCreateNew()}
              className="mt-3 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Create New Video</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="py-2.5 pr-4">Project</th>
                  <th className="py-2.5 px-4">Presenter</th>
                  <th className="py-2.5 px-4">Format</th>
                  <th className="py-2.5 px-4 text-right">Scenes</th>
                  <th className="py-2.5 px-4 text-right">Duration</th>
                  <th className="py-2.5 px-4">Render Status</th>
                  <th className="py-2.5 pl-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((proj) => {
                  const char =
                    characters.find((c) => c.id === proj.characterId) ||
                    characters[0];
                  const dur = getTotalProjectDuration(proj.scenes);
                  const isCurrent = proj.id === activeProjectId;
                  const voicedCount = proj.scenes.filter((s) => s.audioUrl).length;

                  return (
                    <tr
                      key={proj.id}
                      className={isCurrent ? "bg-blue-50/35" : "hover:bg-slate-50"}
                    >
                      <td className="py-3 pr-4 max-w-sm">
                        <div className="font-semibold text-slate-900 truncate">
                          {proj.name}
                        </div>
                        <div className="text-xs text-slate-500 truncate mt-0.5">
                          {proj.topic}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                        {char?.name || "Javi"} · {proj.voiceName}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {proj.aspectRatio} · {proj.resolution} · {proj.fps}fps
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                        {proj.scenes.length} ({voicedCount} voiced)
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                        {dur.toFixed(1)}s
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        {proj.lastRender?.probe.verified ? (
                          <span className="text-emerald-700 font-medium">
                            MP4 Ready ({(proj.lastRender.probe.fileSizeBytes / 1024).toFixed(0)} KB)
                          </span>
                        ) : (
                          <span className="text-slate-500">Draft</span>
                        )}
                      </td>
                      <td className="py-3 pl-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenProject(proj.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
                          >
                            <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Open</span>
                          </button>
                          {proj.lastRender?.mp4Url && (
                            <button
                              type="button"
                              onClick={() => handleDownloadMp4(proj)}
                              title="Download MP4 video"
                              aria-label={`Download MP4 for ${proj.name}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 border border-emerald-200 rounded-md bg-emerald-50 hover:bg-emerald-100 cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>MP4</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onDuplicateProject(proj)}
                            title="Duplicate project"
                            aria-label={`Duplicate ${proj.name}`}
                            className="p-1.5 text-slate-500 hover:text-slate-900 border border-slate-200 rounded-md bg-white hover:bg-slate-50 cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExportJson(proj)}
                            title="Export project JSON"
                            aria-label={`Export JSON for ${proj.name}`}
                            className="p-1.5 text-slate-500 hover:text-slate-900 border border-slate-200 rounded-md bg-white hover:bg-slate-50 cursor-pointer"
                          >
                            <FileJson className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteProject(proj.id)}
                            title="Delete project"
                            aria-label={`Delete ${proj.name}`}
                            className="p-1.5 text-slate-400 hover:text-red-600 border border-slate-200 rounded-md bg-white hover:bg-slate-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
