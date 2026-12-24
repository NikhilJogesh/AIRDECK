# AIRDECK V2

[Specification and release roadmap](docs/AIRDECK-V2.md#14-implementation-roadmap) · Local development build. Physical gesture evaluation and the multi-track endurance run are pending.

## Local deck

Use desktop Chromium on localhost. Tested with Node 26 on Apple Silicon.

```sh
cd frontend
npm ci
npm run dev
```

Open http://localhost:3000 and press Start Airdeck. Allow camera access for hand control. Audio and manual controls work without a camera. Use Settings to restart the camera or disable it for manual mixing. The install script copies the vision and ONNX runtime files into public/vision. The bundled [MediaPipe hand landmark model](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task) runs locally.

The procedural demo loops eight bars at 120 BPM. To override it, put vocals, drums, bass and other in frontend/public/demo-tracks with lowercase .wav or .mp3 extensions. Include metadata.json with numeric bpm and beats (ascending seconds, starting on a downbeat). Use matching durations. Restart the server after adding public assets. Without beat metadata a 120 BPM grid is assumed.

- Left pinch ducks accompaniment, fist cuts drums. Release to restore. Raise the open palm to sweep from low-pass through neutral to high-pass. Peace toggles one bar.
- Right open palm raises bass with height. Tilt the open hand sideways to set reverb. Thumb up resets. Hold poses steady for at least 85 ms. Heuristic scores reflect distance from rule thresholds and are uncalibrated.
- Loop buttons use groups of four beats. For uploaded tracks the first detected beat serves as the downbeat. Raw and Filtered switch the active continuous control signal. The HUD plots both and emphasizes the selection in black. FPS counts rendered frames.

## Optional local separation and training

From the repository root in another terminal, install Python 3.11 using uv.

```sh
uv venv --python 3.11
uv pip install -r backend/requirements.txt -r ml/requirements.txt
.venv/bin/python -m uvicorn backend.main:app
```

## Library and playback

Run one local backend worker. Library accepts MP3 and WAV files up to 100 MB and ten minutes each. The first separation downloads Demucs weights and may take several minutes. The queue processes one file at a time. Keep the API on localhost. The backend stores originals and SQLite in backend/storage and separated audio in backend/cache. Set AIRDECK_HOME to relocate both. For a different API origin copy frontend/.env.example to frontend/.env.local and rebuild.

1. Add files in Library. Wait for Ready, then choose Play, Play next or + Queue.
2. Open Queue to reorder upcoming tracks, shuffle or cycle repeat mode. Your browser retains selection and queue after refresh. Press Play to resume audio.
3. Set the crossfade in Settings. The default is four seconds. Very short tracks use shorter fades. Long tracks may load sequentially to limit memory. An active beat loop holds the current track until released.
4. Enable optional swipes in Settings. Hold the right palm open, move left for Next or right for Previous in mirrored view, then relax the hand.
5. Press E for live diagnostics during playback. Start a benchmark, stop it, then download CSV or JSON. The screen uses a rolling sample window. ONNX timing only appears on hands with model predictions. Audio base latency excludes the camera and processing pipeline.

| Keyboard | Action |
|---|---|
| Space | Play / pause |
| Shift + arrows | Previous / next |
| Left / right | Seek five seconds |
| 1–4 | Toggle mute |
| L / R | Loop / reset |
| B / Q / E | Library / queue / engineering |
| G / F / Esc | Gestures / fullscreen / close panel |

## Collect and train

At /collect enable the camera, set a pseudonym and collection conditions, choose a pose and hold Space with one hand visible. Release to save each take to IndexedDB. Use New session between independent setups. Record every pose in each session. Aim for about 80 frames per pose in each of three sessions (1,680 total). Vary lighting, distance and orientation. Export the CSV after all sessions. Legacy rows without session IDs are rejected.

```sh
.venv/bin/python ml/train.py ~/Downloads/gestures_dataset.csv
```

The trainer compares heuristic, random forest, SVM and MLP validation results, selects a learned model and verifies ONNX parity before installing it. With one participant it holds out complete sessions. With at least three identified participants it holds out people. See ml/metrics.json for split IDs, validation scores, selected model, held-out classification report and CPU timing. See ml/confusion_matrix.png for test errors. Both are local outputs. Restart Next after adding frontend/public/models/gesture_model.onnx and reload the camera. The live deck falls back to geometry on missing or incompatible models. A single-user result cannot establish generalization to new performers.

## Verification

From the repository root run:

```sh
.venv/bin/python -m pytest tests
.venv/bin/python smoke.py
cd frontend
npm test
npm run build
npm start
```

From a second frontend terminal run `npx playwright install chromium`, then `node tests/browser.mjs`. To validate a local ONNX file in the browser worker run `node tests/runtime.mjs public/models/gesture_model.onnx`. Tests use isolated fixtures, including a silent WAV for browser transitions. The Python smoke test uses temporary data and real Demucs weights. Synthetic scores are not evidence of gesture accuracy.

Before release, use five authorized tracks and a physical camera for a 30-minute set. Check skips, missed gestures, sync, memory, frame rate and end-to-end latency against the specification. Delay, echo, three-band EQ, WAV recording and expanded multi-user evaluation are deferred.
