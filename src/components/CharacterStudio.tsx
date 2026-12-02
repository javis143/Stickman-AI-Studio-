import { Lock, Plus, Trash2, Unlock } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DEFAULT_VOICE_DIRECTION } from "../data/defaults";
import { renderProjectFrame } from "../engine/stickmanRenderer";
import type {
  CharacterAction,
  CharacterEmotion,
  Project,
  StickmanCharacter,
  VoiceName,
} from "../types/studio";

interface CharacterStudioProps {
  characters: StickmanCharacter[];
  onSaveCharacter: (character: StickmanCharacter) => void;
  onDeleteCharacter: (characterId: string) => void;
}

const POSE_PREVIEW_LIST: Array<{
  label: string;
  action: CharacterAction;
  emotion: CharacterEmotion;
}> = [
  { label: "Standing", action: "idle", emotion: "neutral" },
  { label: "Walking", action: "walking", emotion: "happy" },
  { label: "Pointing", action: "pointing", emotion: "focused" },
  { label: "Thinking", action: "thinking", emotion: "confused" },
  { label: "Shocked", action: "shocked", emotion: "surprised" },
  { label: "Explaining", action: "explaining", emotion: "happy" },
];

export function CharacterStudio({
  characters,
  onSaveCharacter,
  onDeleteCharacter,
}: CharacterStudioProps) {
  const [selectedId, setSelectedId] = useState<string>(
    characters[0]?.id || "char-javi"
  );
  const [previewPoseIdx, setPreviewPoseIdx] = useState(2);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const activeChar =
    characters.find((c) => c.id === selectedId) || characters[0];

  useEffect(() => {
    if (!activeChar || !canvasRef.current) return;
    let animId = 0;
    const start = performance.now();

    const drawLoop = (now: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const pose = POSE_PREVIEW_LIST[previewPoseIdx] || POSE_PREVIEW_LIST[0];
      const syntheticProject: Project = {
        id: "preview",
        name: "Pose Sheet",
        topic: "",
        audience: "",
        mode: "code_engine",
        automationLevel: "manual",
        aspectRatio: "1:1",
        resolution: "480p",
        fps: 24,
        platform: "General Export",
        visualStyle: "minimal_line",
        characterId: activeChar.id,
        ttsModel: "gemini-3.8-flash-tts",
        voiceName: activeChar.voiceName,
        voiceDirection: activeChar.voiceDirection,
        musicMood: "none",
        musicVolume: 0,
        captionStyle: "minimal_white",
        captionsEnabled: false,
        captions: [],
        lastRender: null,
        updatedAt: "",
        scenes: [
          {
            id: "pose",
            order: 1,
            title: `${activeChar.name} — ${pose.label}`,
            narration: "Preview",
            durationSec: 10,
            visualType: "character_scene",
            characterAction: pose.action,
            characterEmotion: pose.emotion,
            cameraMotion: "static",
            transition: "cut",
            sfx: "none",
            sfxVolume: 0,
            headline: `${activeChar.name} · ${pose.label}`,
            diagramLabels: [
              `Clothing: ${activeChar.clothing.replace("_", " ")}`,
              `Eyes: ${activeChar.eyes} · Hair: ${activeChar.hair}`,
              activeChar.locked ? "Appearance Locked" : "Unlocked Draft",
            ],
            visualMetaphor: "",
            modelVideoPrompt: "",
          },
        ],
      };

      renderProjectFrame(
        ctx,
        syntheticProject,
        activeChar,
        (now - start) / 1000,
        canvas.width,
        canvas.height
      );
      animId = requestAnimationFrame(drawLoop);
    };

    animId = requestAnimationFrame(drawLoop);
    return () => cancelAnimationFrame(animId);
  }, [activeChar, previewPoseIdx]);

  const handlePatch = (patch: Partial<StickmanCharacter>) => {
    if (!activeChar) return;
    if (activeChar.locked && patch.locked === undefined) return;
    onSaveCharacter({ ...activeChar, ...patch });
  };

  const handleCreateCharacter = () => {
    const next: StickmanCharacter = {
      id: `char_${Date.now()}`,
      name: "New Presenter",
      role: "Educator",
      headShape: "circle",
      eyes: "expressive",
      hair: "neat",
      clothing: "tshirt",
      accessory: "pointer",
      strokeColor: "#0F172A",
      accentColor: "#2563EB",
      clothingColor: "#334155",
      lineWidth: 4.5,
      voiceName: "Zephyr",
      voiceDirection: DEFAULT_VOICE_DIRECTION,
      locked: false,
    };
    onSaveCharacter(next);
    setSelectedId(next.id);
  };

  if (!activeChar) return null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Character Library List */}
      <aside className="lg:col-span-3 bg-white border border-[#e3e4df] rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-base font-display font-bold text-[#121316]">
            Character Library
          </h1>
          <button
            type="button"
            onClick={handleCreateCharacter}
            className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-[#121316] hover:bg-[#26282e] rounded-lg cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>New</span>
          </button>
        </div>

        <div className="space-y-2">
          {characters.map((char) => {
            const selected = char.id === activeChar.id;
            return (
              <div
                key={char.id}
                className={`p-3 rounded-lg border transition-colors flex items-center justify-between gap-2 ${
                  selected
                    ? "border-[#15803d] bg-[#ecfdf5]/40"
                    : "border-[#e3e4df] hover:border-[#cdd0c8]"
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedId(char.id)}
                  className="flex-1 text-left min-w-0 cursor-pointer"
                >
                  <div className="text-sm font-semibold text-[#121316] truncate flex items-center gap-1.5">
                    <span>{char.name}</span>
                    {char.locked && (
                      <Lock
                        className="w-3 h-3 text-[#6e737d] shrink-0"
                        aria-label="Locked"
                      />
                    )}
                  </div>
                  <div className="text-xs text-[#6e737d] truncate">
                    {char.role} · {char.voiceName}
                  </div>
                </button>
                {characters.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onDeleteCharacter(char.id)}
                    aria-label={`Delete ${char.name}`}
                    className="p-1 text-[#6e737d] hover:text-[#b91c1c] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </aside>

      {/* Live Pose Sheet Canvas */}
      <section className="lg:col-span-5 bg-white border border-[#e3e4df] rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-display font-semibold text-[#121316]">
              Reference Pose Sheet
            </h2>
            <p className="text-xs text-[#6e737d]">
              Preview consistent character rig across poses
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onSaveCharacter({ ...activeChar, locked: !activeChar.locked })
            }
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
              activeChar.locked
                ? "border-amber-300 bg-amber-50 text-amber-800"
                : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
            }`}
          >
            {activeChar.locked ? (
              <>
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Appearance Locked</span>
              </>
            ) : (
              <>
                <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Lock Appearance</span>
              </>
            )}
          </button>
        </div>

        <div className="aspect-square bg-slate-50 border border-slate-200 rounded-lg overflow-hidden">
          <canvas
            ref={canvasRef}
            width={480}
            height={480}
            className="w-full h-full block"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {POSE_PREVIEW_LIST.map((pose, idx) => (
            <button
              key={pose.label}
              type="button"
              onClick={() => setPreviewPoseIdx(idx)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                previewPoseIdx === idx
                  ? "border-blue-600 bg-blue-50 text-blue-700"
                  : "border-slate-200 text-slate-600 hover:text-slate-900"
              }`}
            >
              {pose.label}
            </button>
          ))}
        </div>
      </section>

      {/* Character Attributes Editor */}
      <section className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <h2 className="text-base font-display font-semibold text-slate-900">
          Character Attributes
        </h2>
        {activeChar.locked && (
          <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            Unlock appearance above to modify proportions, clothing, or colors.
          </p>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Name
            </label>
            <input
              type="text"
              disabled={activeChar.locked}
              value={activeChar.name}
              onChange={(e) => handlePatch({ name: e.target.value })}
              className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Role
            </label>
            <input
              type="text"
              disabled={activeChar.locked}
              value={activeChar.role}
              onChange={(e) => handlePatch({ role: e.target.value })}
              className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Head Shape
            </label>
            <select
              disabled={activeChar.locked}
              value={activeChar.headShape}
              onChange={(e) =>
                handlePatch({
                  headShape: e.target.value as StickmanCharacter["headShape"],
                })
              }
              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg disabled:bg-slate-50"
            >
              <option value="circle">Classic Circle</option>
              <option value="rounded_square">Rounded Square</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Eyes
            </label>
            <select
              disabled={activeChar.locked}
              value={activeChar.eyes}
              onChange={(e) =>
                handlePatch({
                  eyes: e.target.value as StickmanCharacter["eyes"],
                })
              }
              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg disabled:bg-slate-50"
            >
              <option value="expressive">Expressive</option>
              <option value="dot">Minimal Dot</option>
              <option value="glasses">Glasses</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Hair
            </label>
            <select
              disabled={activeChar.locked}
              value={activeChar.hair}
              onChange={(e) =>
                handlePatch({
                  hair: e.target.value as StickmanCharacter["hair"],
                })
              }
              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg disabled:bg-slate-50"
            >
              <option value="spiky">Spiky</option>
              <option value="neat">Neat</option>
              <option value="curly">Curly</option>
              <option value="ponytail">Ponytail</option>
              <option value="none">Bald / Clean</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Clothing
            </label>
            <select
              disabled={activeChar.locked}
              value={activeChar.clothing}
              onChange={(e) =>
                handlePatch({
                  clothing: e.target.value as StickmanCharacter["clothing"],
                })
              }
              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg disabled:bg-slate-50"
            >
              <option value="overshirt">Overshirt</option>
              <option value="lab_coat">Lab Coat</option>
              <option value="hoodie">Hoodie</option>
              <option value="tshirt">T-Shirt</option>
              <option value="none">Classic Stick</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Accessory
            </label>
            <select
              disabled={activeChar.locked}
              value={activeChar.accessory}
              onChange={(e) =>
                handlePatch({
                  accessory: e.target.value as StickmanCharacter["accessory"],
                })
              }
              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg disabled:bg-slate-50"
            >
              <option value="pointer">Educator Pointer</option>
              <option value="multimeter">Multimeter</option>
              <option value="none">None</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Default Voice
            </label>
            <select
              disabled={activeChar.locked}
              value={activeChar.voiceName}
              onChange={(e) =>
                handlePatch({ voiceName: e.target.value as VoiceName })
              }
              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg disabled:bg-slate-50"
            >
              <option value="Puck">Puck (Energetic)</option>
              <option value="Fenrir">Fenrir (Confident)</option>
              <option value="Charon">Charon (Grounded)</option>
              <option value="Kore">Kore (Bright)</option>
              <option value="Zephyr">Zephyr (Clear)</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 pt-2">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Ink Stroke
            </label>
            <input
              type="color"
              disabled={activeChar.locked}
              value={activeChar.strokeColor}
              onChange={(e) => handlePatch({ strokeColor: e.target.value })}
              className="w-full h-9 rounded border border-slate-200 cursor-pointer"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Accent
            </label>
            <input
              type="color"
              disabled={activeChar.locked}
              value={activeChar.accentColor}
              onChange={(e) => handlePatch({ accentColor: e.target.value })}
              className="w-full h-9 rounded border border-slate-200 cursor-pointer"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Clothing
            </label>
            <input
              type="color"
              disabled={activeChar.locked}
              value={activeChar.clothingColor}
              onChange={(e) => handlePatch({ clothingColor: e.target.value })}
              className="w-full h-9 rounded border border-slate-200 cursor-pointer"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            Voice Direction
          </label>
          <textarea
            rows={4}
            disabled={activeChar.locked}
            value={activeChar.voiceDirection}
            onChange={(e) => handlePatch({ voiceDirection: e.target.value })}
            className="w-full px-3 py-2 text-xs leading-relaxed border border-slate-200 rounded-lg disabled:bg-slate-50"
          />
        </div>
      </section>
    </div>
  );
}
