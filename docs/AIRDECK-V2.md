# AIRDECK V2 specification · Revision 2.1

This is the delivery contract. Release targets require measured evidence before sign-off.

## 1. Product

Perform a set using locally uploaded music. Manage four synchronized stems with hand poses or manual controls, change songs without restarting the camera and inspect model behavior. Keep the demo usable without Python or a gesture model.

## 2. Interface

Preserve the Swiss editorial poster aesthetic, hard 50/50 desktop split above 1024px, mirrored grayscale camera at 125% contrast, black #000000, silver #C4C5C7, warm white #F7F5EE and white #FFFFFF. Use Rubik Bubbles display text, Space Mono controls, crisp 1px outlines, pill and organic forms, spring feedback, no shadows, gradients, blur, glow or color accents. Stack the mobile camera, transport and mixer with 44px touch targets. Respect reduced motion and provide fullscreen. Opening the library, queue, settings or engineering view keeps the performance alive.

## 3. Music library and switching

Support multi-file selection and drag-and-drop MP3/WAV. Validate, hash, deduplicate, retain originals locally, extract title and artist, estimate beats and BPM, separate four stems, generate peaks and index results. One persistent worker advances queued → analyzing → separating → finalizing → ready or failed. Show real state, allow retry, search, sort, rename, confirmed deletion and storage review. Import valid cached V1 metadata. Never commit personal assets.

Persist the paused selection, queue and history. Provide Play, Play Next, Add, reorder, remove, clear, shuffle, repeat off/track/queue, Previous, Next and seek. Prepare a successor while playback continues. Use two groups of sources on one AudioContext, equal-power curves, default 4 seconds with 0/2/4/8/12 second options. Preserve master FX, reset incoming stem settings and loops, apply gestures to the incoming deck, release outgoing buffers. Skip stale loads, keep playback when replacement fails and keep paused switches paused. Use sequential loading when the memory budget excludes preloading. Automatic tempo matching comes later.

## 4. Gesture navigation

Left pinch solos vocals, fist mutes drums, palm height sweeps the filter and peace toggles one bar. Right palm controls bass, thumb resets the mix and tilt controls reverb. Optional right-palm swipes default off. Mirrored left advances, right returns. Require a held open palm, 25% horizontal displacement in 150–500 ms, at most 12% vertical movement, 80% direction consistency and 70% confidence. Suppress bass while moving, cancel on tracking loss, require neutral and two seconds of cooldown. Show song and transition feedback. Keyboard controls are listed in the README.

## 5. Audio mixer

### 5.1 Channels

Four 0–150% vertical gain controls with percent and dB, waveform, RMS, peak, mute, solo, keyboard adjustments and double-click reset. Momentary gesture overrides preserve manual mix settings.

### 5.2 Core FX

Ship LPF–neutral–HPF master filter, wet/dry reverb, master volume, limiter and reset. Defer beat-synced delay, echo and three-band EQ to V2.5 stretch.

### 5.3 Timeline

Display waveform, playhead, elapsed/total time, beats, bars, loop and transition regions. Offer ¼, ½, 1, 2, 4 and 8 bar loops with a usable beat grid. Disable unsupported quantized actions.

### 5.4 Recording · V2.5 stretch

Capture authorized master audio including transitions and FX through an AudioWorklet. Provide start, pause, stop, elapsed time, local WAV export and a discard warning. Recording does not gate V2.0–V2.4.

## 6. Visualization

Draw four cross-seam paths. Use sustained vocals, percussive drum transients, low-frequency bass movement and detailed instrumental contours. Respond to measured levels, solo, mute, filters, reverb and crossfade. Keep the skeleton legible above ribbons. Include an idle record, compact live wordmark, camera framing, wrist labels and tracking-loss feedback.

## 7. Machine learning

### 7.1 Collector

Record one hand with Space, show pose guides and counts, persist takes in IndexedDB and support undo, deletion, session identification, pseudonyms, conditions and CSV export. Keep raw camera images out of the dataset.

### 7.2 Dataset milestones

V2.0 targets **1,500–2,000 static samples across at least three independent sessions**. Collect all seven poses in every session, approximately 215–285 rows per class overall. Vary lighting, distance and orientation. Use session-grouped train/validation/test splits. Allocate one whole session per partition with three sessions. Never separate adjacent frames from a session across partitions. Report single-user limitations. Collect temporal swipe and non-swipe examples separately.

After V2.4, expand to 7,000+ examples from at least five consenting participants with participant-held-out evaluation. This expansion does not gate training, evaluation, export or dashboard delivery.

### 7.3–7.5 Evaluation

Compare geometry, random forest, SVM and PyTorch MLP using validation macro F1. Export the best compatible learned model and check ONNX parity. Reserve test groups for final results. Report precision, recall, F1, confusion matrix, model size, inference time, activation delay and false activations. Evaluate temporal models when sufficient sequences exist.

Targets on real hardware include macro F1 ≥0.90, ONNX P95 <5 ms, rendering near 60 FPS, vision P95 <25 ms, continuous latency P95 <100 ms, discrete activation P95 <200 ms, fewer than one false activation per minute and zero accidental skips in 30 minutes.

## 8. Engineering dashboard

Show render and vision FPS independently, classifier mode, per-class scores when available, signal smoothing, swipe trajectory, recent gesture events, audio diagnostics and timing percentiles. Export CSV and JSON. Distinguish processing times from measured end-to-end response.

## 9. Architecture

Next.js, TypeScript, Tailwind, Zustand, IndexedDB, Canvas, Web Audio and a vision worker with MediaPipe and ONNX Runtime Web. FastAPI serves a local single-user SQLite library. Use SQLAlchemy create_all() and a schema_version table. Apply future upgrades explicitly in transactions and reject unknown versions. No Alembic scaffolding. Use Mutagen, SoundFile, librosa and Demucs with one processing worker.

## 10. API and storage

GET/POST /api/tracks lists or queues tracks. GET/PATCH/DELETE /api/tracks/{id} reads, edits or removes one. GET /api/tracks/{id}/waveform returns peaks. GET /api/jobs/{id} and POST /api/jobs/{id}/retry use the track hash. GET /api/storage and /api/health provide diagnostics. Keep POST /api/process-track for synchronous V1 clients. Store original files and SQLite under backend/storage and derived stems under backend/cache. Keep both private.

## 11. Onboarding and settings

Provide skippable camera and pose guidance, manual controls, demo or library selection, optional swipe setup, camera and tracking preferences, motion quality, classifier mode, shortcuts, storage management and persisted defaults.

## 12. Acceptance

Automate audio timing, loop, queue, crossfade, gesture, persistence, corrupt file, retry, model parity, UI and fallback checks. Validate at least five authorized tracks, repeat switching, cached reload, varied BPM and length, camera denial and failed uploads. Test physical poses and continuous playback for 30 minutes. Measure frame times, memory, inference and leaks. Check queue/settings restoration. For V2.5 verify recordings include the intended master mix and effects.

## 13. Delivery

Keep the private V1 baseline tagged v1.0.0 and integrate V2 on codex/v2. Run CI and review before merging to main. Keep personal music, private data and generated models out of source control.

## 14. Implementation roadmap

| Phase | Deliverable | Days | Priority |
|---|---|---:|---|
| 0 | V1 baseline, architecture and tests | 1 | Critical |
| 1 | Persistent library, SQLite and processing queue | 2–3 | Critical |
| 2 | Song switching, playback queue and crossfade | 2–3 | Critical |
| 3 | UI redesign, four-channel mixer, timeline and core FX | 3–4 | Critical |
| 4 | Collector and initial grouped dataset | 1–3 | Critical |
| 5 | Training, comparison, evaluation and ONNX deployment | 2–4 | Critical |
| 6 | Engineering dashboard and benchmarking | 2 | Critical |
| 7 | Audio-reactive ribbons and camera interactions | 2–3 | High |
| 8 | Swipe navigation and gesture improvements | 2 | High |
| 9 | Testing, optimization, deployment and documentation | 3–4 | Critical |
| 10 | Extended FX and WAV recording | 2–3 | Stretch |
| 11 | Multi-user expansion and generalization evaluation | 3–7 | Enhancement |

| Milestone | Phases | Outcome |
|---|---|---|
| V2.0 | 0–4 | Library, mixer, collector and initial dataset |
| V2.1 | 5 | Evaluated classifier and browser deployment |
| V2.2 | 6 | Engineering dashboard and benchmark reports |
| V2.3 | 7–8 | Visual feedback and swipe controls |
| V2.4 | 9 | Validated portfolio release |
| V2.5 | 10 | Optional effects and recording |
| After V2.4 | 11 | Independent multi-user evaluation |

## 15. Portfolio evidence

Include local setup, architecture, methodology, evaluation reports, hardware benchmarks, automated checks, an authorized 60–90 second performance video and evidence-backed resume claims. Keep unmet targets visible.
