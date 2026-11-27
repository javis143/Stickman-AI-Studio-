export function StudioGuide() {
  return (
    <div className="space-y-6 max-w-4xl">
      <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
        <div className="text-xs font-medium text-slate-500">
          Stickman AI Studio · Production Guide
        </div>
        <h1 className="mt-2 text-2xl sm:text-3xl font-display font-bold text-slate-900 text-balance">
          From topic to verified MP4 stickman video
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-600">
          Inspired by the modular two-engine philosophy of{" "}
          <span className="font-mono text-slate-800">
            kaomei/stickman-video-director
          </span>
          , Stickman AI Studio combines AI script and voice synthesis with a local Code Engine animation pipeline and FFmpeg H.264/AAC muxer.
        </p>

        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-6 pt-6 border-t border-slate-100">
          <div>
            <h2 className="text-sm font-display font-semibold text-slate-900">
              01. Create or Load a Project
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Click <strong>New Video</strong> to enter a topic, paste an article, pick duration and aspect ratio (9:16 Shorts, 16:9 YouTube, or 1:1), or open the preloaded{" "}
              <strong>Why an LED Needs a Resistor</strong> test project.
            </p>
          </div>

          <div>
            <h2 className="text-sm font-display font-semibold text-slate-900">
              02. Lock Your Stickman Character
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              In the <strong>Characters</strong> tab, configure head shape, eyes, hair, clothing, accessories, and voice direction, then lock the character so proportions and colors stay consistent across every scene.
            </p>
          </div>

          <div>
            <h2 className="text-sm font-display font-semibold text-slate-900">
              03. Voiceover &amp; Auto-Sync
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              In <strong>Audio &amp; Voice</strong>, generate narration per scene or for the entire project. Each scene automatically locks its duration to the real spoken WAV file and regenerates timed captions.
            </p>
          </div>

          <div>
            <h2 className="text-sm font-display font-semibold text-slate-900">
              04. Render &amp; QA Verification
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Click <strong>Render MP4</strong> to render crisp frames, mix ducked music and SFX, encode H.264 + AAC via FFmpeg, inspect streams with FFprobe, and download the finished MP4, thumbnail, and SRT/VTT captions.
            </p>
          </div>
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="text-base font-display font-semibold text-slate-900">
          Using on Mobile &amp; API Key Security
        </h2>
        <ul className="mt-3 space-y-2 text-sm text-slate-600 list-disc pl-5">
          <li>
            All Gemini API calls run exclusively on the server using{" "}
            <span className="font-mono text-xs text-slate-800">
              GEMINI_API_KEY
            </span>{" "}
            from AI Studio Secrets.
          </li>
          <li>
            Projects, characters, synthesized WAVs, and rendered MP4s persist on the server so you can start on desktop and preview or download from a phone browser.
          </li>
          <li>
            Mode A (AI Video Model Mode) prepares scene-by-scene visual prompts with character locks for external video generators without claiming an unconfigured video API is connected.
          </li>
        </ul>
      </section>
    </div>
  );
}
