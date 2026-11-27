import { useCallback, useEffect, useState } from "react";
import { CharacterStudio } from "./components/CharacterStudio";
import { DiagnosticsPanel } from "./components/DiagnosticsPanel";
import { NewProjectWizard } from "./components/NewProjectWizard";
import { ProjectsDashboard } from "./components/ProjectsDashboard";
import { StudioGuide } from "./components/StudioGuide";
import { StudioWorkspace } from "./components/StudioWorkspace";
import { TopNav } from "./components/TopNav";
import { DEFAULT_CHARACTERS, createLedTestProject } from "./data/defaults";
import type {
  AppSection,
  Project,
  StickmanCharacter,
} from "./types/studio";
import { buildCaptionsFromScenes } from "./utils/captions";

export default function App() {
  const [activeSection, setActiveSection] = useState<AppSection>("studio");
  const [projects, setProjects] = useState<Project[]>([]);
  const [characters, setCharacters] =
    useState<StickmanCharacter[]>(DEFAULT_CHARACTERS);
  const [activeProjectId, setActiveProjectId] = useState<string>("");
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardPresetId, setWizardPresetId] = useState<string | undefined>(
    undefined
  );
  const [autoTriggerProduction, setAutoTriggerProduction] = useState(false);
  const [loaded, setLoaded] = useState(false);

  // Load persisted projects & characters from Express storage on mount
  useEffect(() => {
    let mounted = true;
    async function bootstrap() {
      try {
        const [projRes, charRes] = await Promise.all([
          fetch("/api/projects"),
          fetch("/api/characters"),
        ]);
        const projData = (await projRes.json()) as { projects?: Project[] };
        const charData = (await charRes.json()) as {
          characters?: StickmanCharacter[];
        };

        if (!mounted) return;

        let loadedChars = charData.characters || [];
        if (loadedChars.length === 0) {
          loadedChars = DEFAULT_CHARACTERS;
          for (const c of DEFAULT_CHARACTERS) {
            fetch("/api/characters", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(c),
            }).catch(() => {});
          }
        }
        setCharacters(loadedChars);

        let loadedProjects = projData.projects || [];
        if (loadedProjects.length === 0) {
          const testProj = createLedTestProject();
          testProj.captions = buildCaptionsFromScenes(testProj.scenes);
          loadedProjects = [testProj];
          fetch("/api/projects", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(testProj),
          }).catch(() => {});
        }
        setProjects(loadedProjects);
        setActiveProjectId(loadedProjects[0].id);
      } catch {
        const testProj = createLedTestProject();
        testProj.captions = buildCaptionsFromScenes(testProj.scenes);
        setProjects([testProj]);
        setActiveProjectId(testProj.id);
      } finally {
        if (mounted) setLoaded(true);
      }
    }
    bootstrap();
    return () => {
      mounted = false;
    };
  }, []);

  const persistProject = useCallback((project: Project) => {
    setProjects((prev) => {
      const exists = prev.some((p) => p.id === project.id);
      return exists
        ? prev.map((p) => (p.id === project.id ? project : p))
        : [project, ...prev];
    });
    fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(project),
    }).catch(() => {});
  }, []);

  const handleDeleteProject = useCallback(
    (projectId: string) => {
      setProjects((prev) => {
        const remaining = prev.filter((p) => p.id !== projectId);
        if (activeProjectId === projectId) {
          setActiveProjectId(remaining[0]?.id || "");
        }
        return remaining;
      });
      fetch(`/api/projects/${projectId}`, { method: "DELETE" }).catch(() => {});
    },
    [activeProjectId]
  );

  const handleDuplicateProject = useCallback(
    (project: Project) => {
      const copy: Project = {
        ...project,
        id: `proj_${Date.now()}`,
        name: `${project.name} (Copy)`,
        lastRender: null,
        updatedAt: new Date().toISOString(),
      };
      persistProject(copy);
    },
    [persistProject]
  );

  const handleLoadLedTestProject = useCallback(() => {
    const existing = projects.find((p) => p.id === "proj-led-resistor-test");
    if (existing) {
      setActiveProjectId(existing.id);
      setActiveSection("studio");
      return;
    }
    const testProj = createLedTestProject();
    testProj.captions = buildCaptionsFromScenes(testProj.scenes);
    persistProject(testProj);
    setActiveProjectId(testProj.id);
    setActiveSection("studio");
  }, [projects, persistProject]);

  const handleSaveCharacter = useCallback((char: StickmanCharacter) => {
    setCharacters((prev) => {
      const exists = prev.some((c) => c.id === char.id);
      return exists
        ? prev.map((c) => (c.id === char.id ? char : c))
        : [char, ...prev];
    });
    fetch("/api/characters", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(char),
    }).catch(() => {});
  }, []);

  const handleDeleteCharacter = useCallback((characterId: string) => {
    setCharacters((prev) => prev.filter((c) => c.id !== characterId));
    fetch(`/api/characters/${characterId}`, { method: "DELETE" }).catch(
      () => {}
    );
  }, []);

  const activeProject =
    projects.find((p) => p.id === activeProjectId) || projects[0] || null;

  return (
    <div className="min-h-screen flex flex-col bg-[#f6f7f9] text-slate-900">
      <TopNav
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        onNewProject={() => {
          setWizardPresetId(undefined);
          setWizardOpen(true);
        }}
      />

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-8 py-6">
        {!loaded ? (
          <div className="py-20 text-center text-sm text-slate-500">
            Loading Stickman AI Studio...
          </div>
        ) : (
          <>
            {activeSection === "dashboard" && (
              <ProjectsDashboard
                projects={projects}
                characters={characters}
                activeProjectId={activeProjectId}
                onOpenProject={(id) => {
                  setActiveProjectId(id);
                  setActiveSection("studio");
                }}
                onDuplicateProject={handleDuplicateProject}
                onDeleteProject={handleDeleteProject}
                onCreateNew={(presetId) => {
                  setWizardPresetId(presetId);
                  setWizardOpen(true);
                }}
                onLoadLedTestProject={handleLoadLedTestProject}
              />
            )}

            {activeSection === "studio" && activeProject && (
              <StudioWorkspace
                project={activeProject}
                characters={characters}
                onChangeProject={persistProject}
                autoTriggerProduction={autoTriggerProduction}
                onConsumeAutoTrigger={() => setAutoTriggerProduction(false)}
              />
            )}

            {activeSection === "studio" && !activeProject && (
              <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
                <h1 className="text-lg font-display font-semibold text-slate-900">
                  No active project selected
                </h1>
                <p className="text-sm text-slate-500">
                  Create a new video or open the pre-built LED Resistor test project.
                </p>
                <div className="flex justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={handleLoadLedTestProject}
                    className="px-4 py-2 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg cursor-pointer"
                  >
                    Open LED Resistor Test Project
                  </button>
                  <button
                    type="button"
                    onClick={() => setWizardOpen(true)}
                    className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg cursor-pointer"
                  >
                    New Video
                  </button>
                </div>
              </div>
            )}

            {activeSection === "characters" && (
              <CharacterStudio
                characters={characters}
                onSaveCharacter={handleSaveCharacter}
                onDeleteCharacter={handleDeleteCharacter}
              />
            )}

            {activeSection === "diagnostics" && <DiagnosticsPanel />}

            {activeSection === "guide" && <StudioGuide />}
          </>
        )}
      </main>

      {wizardOpen && (
        <NewProjectWizard
          characters={characters}
          initialPresetId={wizardPresetId}
          onClose={() => setWizardOpen(false)}
          onCreateProject={(proj, autoRun) => {
            persistProject(proj);
            setActiveProjectId(proj.id);
            setWizardOpen(false);
            setAutoTriggerProduction(autoRun);
            setActiveSection("studio");
          }}
        />
      )}
    </div>
  );
}
