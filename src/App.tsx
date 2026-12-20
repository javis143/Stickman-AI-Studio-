import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { LegalPage } from "./components/LegalPage";
import { ShortsStudio } from "./components/ShortsStudio";
import { SocialAccountsModal } from "./components/SocialAccountsModal";
import { TopNav } from "./components/TopNav";

const CharacterStudio = lazy(() =>
  import("./components/CharacterStudio").then((m) => ({
    default: m.CharacterStudio,
  }))
);
const DiagnosticsPanel = lazy(() =>
  import("./components/DiagnosticsPanel").then((m) => ({
    default: m.DiagnosticsPanel,
  }))
);
const NewProjectWizard = lazy(() =>
  import("./components/NewProjectWizard").then((m) => ({
    default: m.NewProjectWizard,
  }))
);
const ProjectsDashboard = lazy(() =>
  import("./components/ProjectsDashboard").then((m) => ({
    default: m.ProjectsDashboard,
  }))
);
const StudioGuide = lazy(() =>
  import("./components/StudioGuide").then((m) => ({
    default: m.StudioGuide,
  }))
);
const StudioWorkspace = lazy(() =>
  import("./components/StudioWorkspace").then((m) => ({
    default: m.StudioWorkspace,
  }))
);
import { useFirebaseAuth } from "./contexts/FirebaseContext";
import { DEFAULT_CHARACTERS, createLedTestProject } from "./data/defaults";
import { isFirestoreOfflineError } from "./lib/firebase";
import {
  deleteProjectFromFirestore,
  loadUserProjectsFromFirestore,
  saveProjectToFirestore,
  type SavedFirestoreProjectDoc,
} from "./services/shortsFirestore";
import type {
  AppSection,
  Project,
  Scene,
  StickmanCharacter,
} from "./types/studio";
import { buildCaptionsFromScenes } from "./utils/captions";

function getProjectSyncFingerprint(proj: Project): string {
  return [
    proj.name,
    proj.topic,
    proj.scenes.length,
    proj.captions.length,
    proj.researchSummary?.length ?? 0,
    proj.lastRender?.renderedAt ?? "",
    proj.lastRender?.probe?.fileSizeBytes ?? 0,
    proj.updatedAt,
  ].join("|");
}

function getFirestoreDocFingerprint(cp: SavedFirestoreProjectDoc): string {
  return [
    cp.name,
    cp.topic,
    cp.scenes?.length ?? 0,
    cp.captions?.length ?? 0,
    cp.researchSummary?.length ?? 0,
    cp.lastRenderAt ?? "",
    cp.lastRenderFileSizeBytes ?? 0,
    cp.clientUpdatedAt ?? "",
  ].join("|");
}

function firestoreDocToProject(
  cp: SavedFirestoreProjectDoc,
  localMatch?: Project
): Project {
  const localSceneMap = new Map<string, Scene>();
  if (localMatch?.scenes) {
    for (const sc of localMatch.scenes) {
      localSceneMap.set(sc.id, sc);
    }
  }

  const mergedScenes: Scene[] = (cp.scenes || []).map((sc, idx) => {
    const localSc = localSceneMap.get(sc.id);
    return {
      ...sc,
      order: typeof sc.order === "number" ? sc.order : idx + 1,
      sfxVolume: typeof sc.sfxVolume === "number" ? sc.sfxVolume : 0.4,
      diagramLabels: Array.isArray(sc.diagramLabels) ? sc.diagramLabels : [],
      imageUrl: localSc?.imageUrl,
      audioUrl: localSc?.audioUrl,
      audioDurationSec: localSc?.audioDurationSec ?? sc.audioDurationSec,
      speechEnvelope: localSc?.speechEnvelope,
    };
  });

  return {
    id: cp.id,
    name: cp.name,
    topic: cp.topic,
    audience: cp.audience || "General audience",
    mode: cp.mode === "video_model" ? "video_model" : "code_engine",
    automationLevel:
      cp.automationLevel === "manual" || cp.automationLevel === "semi_auto"
        ? cp.automationLevel
        : "full_auto",
    aspectRatio:
      cp.aspectRatio === "16:9" || cp.aspectRatio === "1:1"
        ? cp.aspectRatio
        : "9:16",
    resolution: cp.resolution === "720p" ? "720p" : "1080p",
    fps: cp.fps === 25 || cp.fps === 30 ? cp.fps : 24,
    platform: cp.platform || "YouTube Shorts",
    visualStyle: cp.visualStyle || "minimal_line",
    characterId: cp.characterId || "char_javi",
    companionId: cp.companionId ?? localMatch?.companionId ?? "char-alex",
    ttsModel:
      cp.ttsModel === "gemini-3.8-flash-tts"
        ? "gemini-3.8-flash-tts"
        : "gemini-3.8-flash-lite-tts",
    voiceName: cp.voiceName || "Puck",
    voiceDirection: cp.voiceDirection || "",
    musicMood: cp.musicMood || "technology",
    musicVolume: typeof cp.musicVolume === "number" ? cp.musicVolume : 0.2,
    captionStyle: cp.captionStyle || "bold_educational",
    captionsEnabled: Boolean(cp.captionsEnabled),
    scenes: mergedScenes,
    captions: Array.isArray(cp.captions) ? cp.captions : [],
    researchSummary: cp.researchSummary ?? localMatch?.researchSummary,
    researchSources: localMatch?.researchSources,
    gmReport: localMatch?.gmReport,
    lastRender: localMatch?.lastRender ?? null,
    updatedAt: cp.clientUpdatedAt || new Date().toISOString(),
  };
}

function getLegalPageFromPath(pathname: string): "terms" | "privacy" | null {
  const normalized = pathname.toLowerCase().replace(/\/+$/, "") || "/";
  if (
    normalized === "/terms" ||
    normalized === "/terms-and-conditions" ||
    normalized === "/terms-of-service"
  ) {
    return "terms";
  }
  if (normalized === "/privacy" || normalized === "/privacy-policy") {
    return "privacy";
  }
  return null;
}

export default function App() {
  const { user, authReady } = useFirebaseAuth();
  const [activeSection, setActiveSection] = useState<AppSection>("shorts");
  const [legalPage, setLegalPage] = useState<"terms" | "privacy" | null>(() =>
    typeof window !== "undefined"
      ? getLegalPageFromPath(window.location.pathname)
      : null
  );
  const [projects, setProjects] = useState<Project[]>([]);
  const [characters, setCharacters] =
    useState<StickmanCharacter[]>(DEFAULT_CHARACTERS);
  const [activeProjectId, setActiveProjectId] = useState<string>("");
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardSeed, setWizardSeed] = useState<{
    presetId?: string;
    topic?: string;
    sourceText?: string;
    name?: string;
    durationSec?: number;
  }>({});
  const [autoTriggerProduction, setAutoTriggerProduction] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const openLegalPage = useCallback((page: "terms" | "privacy" | null) => {
    setLegalPage(page);
    if (typeof window !== "undefined") {
      const target = page ? `/${page}` : "/";
      if (window.location.pathname !== target) {
        window.history.pushState({}, "", target);
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setLegalPage(getLegalPageFromPath(window.location.pathname));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const projectsRef = useRef<Project[]>([]);
  const didHydrateProjectsUidRef = useRef<string | null>(null);
  const projectSyncFpRef = useRef<Map<string, string>>(new Map());
  const projectSyncTimersRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    projectsRef.current = projects;
  }, [projects]);

  useEffect(() => {
    const timers = projectSyncTimersRef.current;
    return () => {
      for (const id of timers.values()) {
        window.clearTimeout(id);
      }
      timers.clear();
    };
  }, []);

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

  // Hydrate & sync standalone projects with Firestore across refreshes/sessions
  useEffect(() => {
    if (!loaded || !authReady) return;
    if (!user || !user.emailVerified) {
      didHydrateProjectsUidRef.current = null;
      projectSyncFpRef.current.clear();
      return;
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    if (didHydrateProjectsUidRef.current === user.uid) return;
    didHydrateProjectsUidRef.current = user.uid;

    let active = true;
    const currentUser = user;

    async function syncProjectsWithCloud() {
      try {
        const cloudDocs = await loadUserProjectsFromFirestore(currentUser.uid);
        if (!active) return;

        const localProjects = projectsRef.current;
        const localMap = new Map(localProjects.map((p) => [p.id, p]));
        const cloudMap = new Map(cloudDocs.map((cp) => [cp.id, cp]));
        const toSaveLocalServer: Project[] = [];
        const toPushCloud: Project[] = [];

        const mergedList: Project[] = [];
        for (const local of localProjects) {
          const cp = cloudMap.get(local.id);
          if (!cp) {
            mergedList.push(local);
            toPushCloud.push(local);
            continue;
          }

          const cloudFp = getFirestoreDocFingerprint(cp);
          projectSyncFpRef.current.set(cp.id, cloudFp);

          const cloudTs = cp.clientUpdatedAt
            ? Date.parse(cp.clientUpdatedAt)
            : 0;
          const localTs = local.updatedAt ? Date.parse(local.updatedAt) : 0;

          if (cloudTs > localTs && Number.isFinite(cloudTs)) {
            const hydrated = firestoreDocToProject(cp, local);
            mergedList.push(hydrated);
            toSaveLocalServer.push(hydrated);
          } else {
            mergedList.push(local);
            const localFp = getProjectSyncFingerprint(local);
            if (localFp !== cloudFp) {
              toPushCloud.push(local);
            }
          }
        }

        // Restore any cloud projects missing from local/server disk
        for (const cp of cloudDocs) {
          if (localMap.has(cp.id)) continue;
          const hydrated = firestoreDocToProject(cp);
          projectSyncFpRef.current.set(cp.id, getFirestoreDocFingerprint(cp));
          mergedList.push(hydrated);
          toSaveLocalServer.push(hydrated);
        }

        if (!active) return;
        if (toSaveLocalServer.length > 0) {
          setProjects(mergedList);
          setActiveProjectId((prev) => prev || mergedList[0]?.id || "");
          for (const proj of toSaveLocalServer) {
            fetch("/api/projects", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(proj),
            }).catch(() => {});
          }
        }

        for (const proj of toPushCloud) {
          const fp = getProjectSyncFingerprint(proj);
          if (projectSyncFpRef.current.get(proj.id) === fp) continue;
          await saveProjectToFirestore(currentUser, proj);
          if (active) {
            projectSyncFpRef.current.set(proj.id, fp);
          }
        }
      } catch (err) {
        if (isFirestoreOfflineError(err)) {
          console.warn(
            "Firestore unreachable during custom project sync; local server storage remains active."
          );
        } else {
          console.error("Failed to sync projects with Firestore:", err);
        }
      }
    }

    void syncProjectsWithCloud();
    return () => {
      active = false;
    };
  }, [loaded, authReady, user]);

  const persistProject = useCallback(
    (project: Project) => {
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

      if (
        user &&
        user.emailVerified &&
        (typeof navigator === "undefined" || navigator.onLine !== false)
      ) {
        const fp = getProjectSyncFingerprint(project);
        if (projectSyncFpRef.current.get(project.id) === fp) return;

        const existingTimer = projectSyncTimersRef.current.get(project.id);
        if (existingTimer) {
          window.clearTimeout(existingTimer);
          projectSyncTimersRef.current.delete(project.id);
        }

        const isNewOrRendered =
          !projectSyncFpRef.current.has(project.id) || Boolean(project.lastRender);

        const flushCloudSave = () => {
          projectSyncTimersRef.current.delete(project.id);
          void saveProjectToFirestore(user, project)
            .then(() => {
              projectSyncFpRef.current.set(project.id, fp);
            })
            .catch((err) => {
              if (isFirestoreOfflineError(err)) {
                console.warn(
                  `Firestore offline; project "${project.name}" saved to local server.`
                );
              } else {
                console.error(
                  `Failed to persist project "${project.name}" to Firestore:`,
                  err
                );
              }
            });
        };

        if (isNewOrRendered) {
          flushCloudSave();
        } else {
          const timerId = window.setTimeout(flushCloudSave, 800);
          projectSyncTimersRef.current.set(project.id, timerId);
        }
      }
    },
    [user]
  );

  const handleDeleteProject = useCallback(
    (projectId: string) => {
      const pendingTimer = projectSyncTimersRef.current.get(projectId);
      if (pendingTimer) {
        window.clearTimeout(pendingTimer);
        projectSyncTimersRef.current.delete(projectId);
      }
      projectSyncFpRef.current.delete(projectId);

      setProjects((prev) => {
        const remaining = prev.filter((p) => p.id !== projectId);
        if (activeProjectId === projectId) {
          setActiveProjectId(remaining[0]?.id || "");
        }
        return remaining;
      });
      fetch(`/api/projects/${projectId}`, { method: "DELETE" }).catch(() => {});

      if (user && user.emailVerified) {
        void deleteProjectFromFirestore(user, projectId).catch((err) => {
          if (isFirestoreOfflineError(err)) {
            console.warn(
              `Firestore offline; deleted project "${projectId}" locally.`
            );
          } else {
            console.error(
              `Failed to delete project "${projectId}" from Firestore:`,
              err
            );
          }
        });
      }
    },
    [activeProjectId, user]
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
    <div className="min-h-screen flex flex-col bg-[#f7f7f5] text-[#121316]">
      <a
        href="#studio-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-3 focus:py-2 focus:rounded-lg focus:bg-[#15803d] focus:text-white focus:text-xs focus:font-semibold"
      >
        Skip to studio workspace
      </a>

      <TopNav
        activeSection={activeSection}
        onSelectSection={(section) => {
          openLegalPage(null);
          setActiveSection(section);
        }}
        onNewProject={() => {
          openLegalPage(null);
          setWizardSeed({});
          setWizardOpen(true);
        }}
      />

      <main
        id="studio-main"
        className="flex-1 max-w-[1440px] w-full mx-auto px-3.5 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-20 md:pb-10"
      >
        {legalPage ? (
          <LegalPage
            page={legalPage}
            onBack={() => openLegalPage(null)}
            onSwitchPage={(next) => openLegalPage(next)}
          />
        ) : !loaded ? (
          <div className="py-20 text-center text-sm text-[#6e737d]">
            Loading JAVI Shorts Studio…
          </div>
        ) : (
          <Suspense
            fallback={
              <div className="py-16 text-center text-sm text-[#6e737d]">
                Loading workspace…
              </div>
            }
          >
            {activeSection === "shorts" && (
              <ShortsStudio
                onCreateLongVideo={() => {
                  setWizardSeed({ presetId: "youtube_deep_dive" });
                  setWizardOpen(true);
                }}
                onLaunchProjectWizard={(seed) => {
                  setWizardSeed(seed);
                  setWizardOpen(true);
                }}
              />
            )}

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
                  setWizardSeed({ presetId });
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
                onOpenMonitor={() => setActiveSection("diagnostics")}
              />
            )}

            {activeSection === "studio" && !activeProject && (
              <div className="bg-white border border-[#e3e4df] rounded-xl p-10 text-center space-y-3">
                <h1 className="text-lg font-display font-semibold text-[#121316]">
                  No active project selected
                </h1>
                <p className="text-sm text-[#6e737d]">
                  Create a new video or open the pre-built LED Resistor test project.
                </p>
                <div className="flex flex-wrap justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={handleLoadLedTestProject}
                    className="min-h-[40px] px-4 py-2 text-xs font-semibold text-[#121316] bg-[#f1f2ef] hover:bg-[#e3e4df] border border-[#e3e4df] rounded-lg cursor-pointer"
                  >
                    Open LED Resistor Test Project
                  </button>
                  <button
                    type="button"
                    onClick={() => setWizardOpen(true)}
                    className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-[#15803d] hover:bg-[#166534] rounded-lg cursor-pointer"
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
          </Suspense>
        )}
      </main>

      {wizardOpen && (
        <Suspense fallback={null}>
          <NewProjectWizard
            characters={characters}
            initialPresetId={wizardSeed.presetId}
            initialTopic={wizardSeed.topic}
            initialSourceText={wizardSeed.sourceText}
            initialName={wizardSeed.name}
            initialDurationSec={wizardSeed.durationSec}
            onClose={() => setWizardOpen(false)}
            onCreateProject={(proj, autoRun) => {
              persistProject(proj);
              setActiveProjectId(proj.id);
              setWizardOpen(false);
              setAutoTriggerProduction(autoRun);
              setActiveSection("studio");
            }}
          />
        </Suspense>
      )}

      <footer className="border-t border-[#e3e4df] bg-white mb-14 md:mb-0">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-3 text-xs text-[#6e737d]">
          <span>2BigExplainer (Signal Studio)</span>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => openLegalPage("terms")}
              className="hover:text-[#15803d] hover:underline font-medium cursor-pointer bg-transparent border-0 p-0"
            >
              Terms &amp; Conditions of Service
            </button>
            <button
              type="button"
              onClick={() => openLegalPage("privacy")}
              className="hover:text-[#15803d] hover:underline font-medium cursor-pointer bg-transparent border-0 p-0"
            >
              Privacy Policy
            </button>
            <a
              href="mailto:chimangwejavis1@gmail.com"
              className="hover:text-[#15803d] hover:underline"
            >
              chimangwejavis1@gmail.com
            </a>
          </div>
        </div>
      </footer>

      <SocialAccountsModal />
    </div>
  );
}
