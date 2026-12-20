import { Copy, Download, FileJson, FolderOpen, Plus, Search, Trash2 } from "lucide-react";
import { useState } from "react";
import { useFirebaseAuth } from "../contexts/FirebaseContext";
import { PRODUCTION_PRESETS } from "../data/defaults";
import type { Project, StickmanCharacter } from "../types/studio";
import { getTotalProjectDuration } from "../utils/captions";
import { downloadVideoOrAsset, toSafeFilename } from "../utils/download";
import { ConfirmDialog, StudioButton } from "./ui/StudioPrimitives";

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

function formatDurationLabel(seconds: number): string {
  const s = Math.max(0, seconds);
  if (s < 60) return `${s.toFixed(s % 1 === 0 ? 0 : 1)}s`;
  const mins = Math.floor(s / 60);
  const rem = Math.round(s % 60);
  return rem === 0 ? `${mins}m` : `${mins}m ${rem}s`;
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
  const { user } = useFirebaseAuth();
  const [query, setQuery] = useState("");
  const [ratioFilter, setRatioFilter] = useState<string>("all");
  const [pendingDeleteProject, setPendingDeleteProject] = useState<Project | null>(
    null
  );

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
      <section className="bg-white border border-[#e3e4df] rounded-xl p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#e3e4df]">
          <div>
            <h1 className="text-lg sm:text-xl font-display font-bold text-[#121316]">
              Short &amp; Long-Form Video Presets
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-[#6e737d]">
              Create custom stickman videos from 30-second Shorts up to 30-minute chaptered YouTube explainers, or open the LED Resistor test project.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <StudioButton variant="secondary" size="sm" onClick={onLoadLedTestProject}>
              Open LED Test Project
            </StudioButton>
            <StudioButton
              variant="secondary"
              size="sm"
              icon={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
              onClick={() => onCreateNew("youtube_deep_dive")}
            >
              Long Video (5–30 min)
            </StudioButton>
            <StudioButton
              variant="accent"
              size="sm"
              icon={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
              onClick={() => onCreateNew()}
            >
              Custom Project
            </StudioButton>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {PRODUCTION_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onCreateNew(preset.id)}
              className="text-left p-4 rounded-lg border border-[#e3e4df] hover:border-[#15803d] hover:bg-[#ecfdf5]/30 transition-colors cursor-pointer"
            >
              <div className="text-xs font-mono tabular-nums text-[#6e737d]">
                {preset.aspectRatio} · {formatDurationLabel(preset.durationSec)} · {preset.platform}
              </div>
              <div className="mt-1.5 text-sm font-display font-semibold text-[#121316]">
                {preset.label}
              </div>
              <p className="mt-1 text-xs text-[#4a4e57]">{preset.summary}</p>
            </button>
          ))}
        </div>
      </section>

      {/* Saved Projects List */}
      <section className="bg-white border border-[#e3e4df] rounded-xl p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#e3e4df]">
          <div>
            <h2 className="text-base sm:text-lg font-display font-semibold text-[#121316]">
              Saved Video Projects
            </h2>
            <p className="text-xs text-[#6e737d] mt-0.5 font-mono tabular-nums">
              {projects.length} total projects · stored on server
              {user ? " & Firestore" : " (sign in with Google to sync to Firestore)"}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
            <div className="relative flex-1 sm:flex-none">
              <Search
                className="w-4 h-4 text-[#6e737d] absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter projects..."
                aria-label="Filter projects"
                className="min-h-[38px] w-full pl-9 pr-3 py-1.5 text-sm text-[#121316] bg-[#fafaf8] border border-[#e3e4df] rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#15803d]"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#f1f2ef] rounded-lg">
              {["all", "9:16", "16:9", "1:1"].map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => setRatioFilter(ratio)}
                  className={`min-h-[32px] px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    ratioFilter === ratio
                      ? "bg-white text-[#121316] shadow-xs"
                      : "text-[#6e737d] hover:text-[#121316]"
                  }`}
                >
                  {ratio === "all" ? "All Ratios" : ratio}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="py-12 text-center border border-dashed border-[#cdd0c8] bg-[#fafaf8] rounded-lg">
            <p className="text-sm text-[#6e737d]">
              No projects match your current filter.
            </p>
            <button
              type="button"
              onClick={() => onCreateNew()}
              className="mt-3 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#121316] rounded-lg hover:bg-[#26282e] transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Create New Video</span>
            </button>
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#e3e4df] text-xs font-semibold text-[#6e737d]">
                    <th className="py-2.5 pr-4">Project</th>
                    <th className="py-2.5 px-4">Presenter</th>
                    <th className="py-2.5 px-4">Format</th>
                    <th className="py-2.5 px-4 text-right">Scenes</th>
                    <th className="py-2.5 px-4 text-right">Duration</th>
                    <th className="py-2.5 px-4">Render Status</th>
                    <th className="py-2.5 pl-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e3e4df] text-sm">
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
                        className={isCurrent ? "bg-[#ecfdf5]/40" : "hover:bg-[#fafaf8]"}
                      >
                        <td className="py-3 pr-4 max-w-sm">
                          <div className="font-semibold text-[#121316] truncate">
                            {proj.name}
                          </div>
                          <div className="text-xs text-[#6e737d] truncate mt-0.5">
                            {proj.topic}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#4a4e57] whitespace-nowrap">
                          {char?.name || "Javi"} · {proj.voiceName}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-[#6e737d] whitespace-nowrap">
                          {proj.aspectRatio} · {proj.resolution} · {proj.fps}fps
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-[#4a4e57] whitespace-nowrap">
                          {proj.scenes.length} ({voicedCount} voiced)
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-[#4a4e57] whitespace-nowrap">
                          {formatDurationLabel(dur)}
                        </td>
                        <td className="py-3 px-4 text-xs whitespace-nowrap">
                          {proj.lastRender?.probe.verified ? (
                            <span className="text-[#15803d] font-medium">
                              MP4 Ready ({(proj.lastRender.probe.fileSizeBytes / 1024).toFixed(0)} KB)
                            </span>
                          ) : (
                            <span className="text-[#6e737d]">Draft</span>
                          )}
                        </td>
                        <td className="py-3 pl-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenProject(proj.id)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#121316] hover:bg-[#26282e] rounded-md transition-colors cursor-pointer"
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
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#15803d] border border-[#bbf7d0] rounded-md bg-[#ecfdf5] hover:bg-[#dcfce7] cursor-pointer"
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
                              className="p-1.5 text-[#6e737d] hover:text-[#121316] border border-[#e3e4df] rounded-md bg-white hover:bg-[#f1f2ef] cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleExportJson(proj)}
                              title="Export project JSON"
                              aria-label={`Export JSON for ${proj.name}`}
                              className="p-1.5 text-[#6e737d] hover:text-[#121316] border border-[#e3e4df] rounded-md bg-white hover:bg-[#f1f2ef] cursor-pointer"
                            >
                              <FileJson className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDeleteProject(proj)}
                              title="Delete project"
                              aria-label={`Delete ${proj.name}`}
                              className="p-1.5 text-[#6e737d] hover:text-[#b91c1c] border border-[#e3e4df] rounded-md bg-white hover:bg-[#fef2f2] cursor-pointer"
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

            <div className="md:hidden divide-y divide-[#e3e4df] border border-[#e3e4df] rounded-lg">
              {filtered.map((proj) => {
                const dur = getTotalProjectDuration(proj.scenes);
                const isCurrent = proj.id === activeProjectId;
                return (
                  <div
                    key={proj.id}
                    className={`p-3.5 space-y-2.5 ${isCurrent ? "bg-[#ecfdf5]/35" : "bg-white"}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#121316] leading-snug">
                          {proj.name}
                        </div>
                        <div className="text-xs text-[#6e737d] mt-0.5 line-clamp-2">
                          {proj.topic}
                        </div>
                      </div>
                      <span
                        className={`text-xs font-semibold shrink-0 ${
                          proj.lastRender?.probe.verified
                            ? "text-[#15803d]"
                            : "text-[#6e737d]"
                        }`}
                      >
                        {proj.lastRender?.probe.verified ? "MP4 Ready" : "Draft"}
                      </span>
                    </div>
                    <div className="text-xs font-mono tabular-nums text-[#6e737d]">
                      {proj.aspectRatio} · {proj.scenes.length} scenes · {formatDurationLabel(dur)}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StudioButton
                        variant="primary"
                        size="sm"
                        className="flex-1"
                        icon={<FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />}
                        onClick={() => onOpenProject(proj.id)}
                      >
                        Open
                      </StudioButton>
                      {proj.lastRender?.mp4Url && (
                        <StudioButton
                          variant="accent"
                          size="sm"
                          icon={<Download className="w-3.5 h-3.5" aria-hidden="true" />}
                          onClick={() => handleDownloadMp4(proj)}
                        >
                          MP4
                        </StudioButton>
                      )}
                      <StudioButton
                        variant="secondary"
                        size="sm"
                        aria-label={`Delete ${proj.name}`}
                        icon={<Trash2 className="w-3.5 h-3.5 text-[#b91c1c]" aria-hidden="true" />}
                        onClick={() => setPendingDeleteProject(proj)}
                      >
                        Delete
                      </StudioButton>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(pendingDeleteProject)}
        title={`Delete "${pendingDeleteProject?.name || "project"}"?`}
        description="This permanently removes the saved custom project and its scene list from server storage."
        confirmLabel="Delete Project"
        confirmVariant="danger"
        onCancel={() => setPendingDeleteProject(null)}
        onConfirm={() => {
          if (pendingDeleteProject) {
            onDeleteProject(pendingDeleteProject.id);
          }
          setPendingDeleteProject(null);
        }}
      />
    </div>
  );
}
