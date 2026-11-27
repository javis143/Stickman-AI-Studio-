# Stickman AI Studio — Comprehensive Project Overview & Architecture

## 1. What is Stickman AI Studio?
**Stickman AI Studio** is a full-stack web application designed for creating, producing, rendering, and exporting professional educational animated explainer videos featuring stickman presenters, technical vector diagrams, synchronized voiceovers, background music, sound effects, burned-in captions, and multi-language AI translation.

---

## 2. Key Features & Realized Capabilities

### A. AI Research & Storyboard Generation
- **Google Search Grounding (`gemini-4-hydrogen`)**: Researches topics thoroughly in real time to gather factual context, key metrics, and domain-specific concepts.
- **Structured Storyboard Generation**: Automatically plans scenes, character actions, emotions, camera motions, SFX, and on-screen headlines tailored precisely to the topic without relying on generic hardcoded templates.

### B. Tailored Scene Visual Illustration Generator
- **Custom SVG Vector Generation**: Dynamically creates self-contained `800x500` vector SVG illustrations tailored to each scene's topic and narration.
- **Cache-First Strategy**: Caches generated illustrations in memory and project state (`imageCache.ts`) to avoid redundant API calls during multi-step video production.
- **Canvas Rendering Engine**: Crisp canvas rendering with instant UI updates when illustrations load asynchronously.

### C. Multi-Track Video Production & Code Engine (Mode B)
- **Real-Time Canvas Preview**: Smooth 60fps HTML5 Canvas preview synced sample-accurate with Web Audio clock.
- **Voiceover Synthesis (`@google/genai` TTS)**: Generates high-quality narration WAV audio using Gemini TTS models (`gemini-3.8-flash-tts` / `gemini-3.8-flash-lite-tts`) with automatic speech envelope analysis for lip-syncing stickman mouths.
- **Background Music & SFX**: Dynamically mixes background music tracks (technology, calm, inspirational, energetic) with ducking during speech intervals and precise sound effects (`pop`, `whoosh`, `spark`, `ding`, `warning`, `click`).

### D. Server-Side MP4 Rendering Pipeline (FFmpeg + WebCodecs)
- **Robust Rendering**: Captures frames via headless canvas, uploads WebP/JPEG frame streams to Express backend, and encodes real H.264 MP4 videos using FFmpeg with CRF 24 compression.
- **Reliable Export & Download**: Direct native downloads via `Content-Disposition: attachment` headers with robust fallback handling.

### E. Multi-Language AI Localization & Translation
- Translates entire project scripts (narrations, titles, headlines, and diagram labels) into Spanish, French, German, Mandarin Chinese, Japanese, Portuguese, Hindi, and Italian instantly using Gemini.

---

## 3. Technical Architecture & Implementation

### Frontend (`/src`)
- **Framework**: React 18 + Vite + TypeScript + Tailwind CSS.
- **Engine Modules**:
  - `stickmanRenderer.ts`: Handles canvas frame rendering, stickman skeletal animation, speech mouth flaps, and visual diagram types (`custom_illustration`, `character_scene`, `circuit_*`, `water_pipe_analogy`, `formula_board`, `comparison_split`, `diagram_flow`, `cta_card`).
  - `audioMixer.ts`: Web Audio API mixer for background music synthesis, SFX scheduling, and speech envelope calculation.
  - `renderPipeline.ts`: Client-side frame capture and upload orchestrator for server-side MP4 generation.

### Backend (`/server.ts` & `/server/`)
- **Framework**: Node.js + Express.
- **AI Integration**: `@google/genai` SDK (`gemini-4-hydrogen`, `gemini-3.1-flash-lite`, and TTS models) communicating securely via server-side endpoints (`/api/studio/*`, `/api/tts/*`).
- **Storage**: Persistent JSON stores for projects and characters under `/server/storage/`, with vector SVGs stored in `/server/storage/images/` and audio WAVs in `/server/storage/audio/`.
- **FFmpeg Integration**: Server-side binary encoding pipeline that converts uploaded frame streams and audio into MP4 videos with verifiable probes.
