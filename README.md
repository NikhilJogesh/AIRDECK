# AIRDECK

## Local deck

Use desktop Chromium on localhost. Tested with Node 26 on Apple Silicon.

```sh
cd frontend
npm ci
npm run dev
```

Open http://localhost:3000 and press Start Airdeck. Allow camera access for hand control. Audio and manual controls work without a camera. Reload to retry camera permissions. The install script copies the vision and ONNX runtime files into public/vision. The bundled [MediaPipe hand landmark model](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task) runs locally.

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

Upload sends a multipart file field to POST /api/process-track. Use mono or stereo MP3/WAV up to 100 MB and ten minutes. The first request downloads htdemucs weights. CPU separation can take several minutes. Completed results persist under backend/cache by content hash. The response contains id, duration in seconds, bpm, beats and stems keyed by instrument with server-relative WAV URLs. Keep this service on localhost. To change the API origin copy frontend/.env.example to frontend/.env.local and rebuild.

At /collect enable the camera, select a label, show one hand and hold Space. Record varied samples for all seven classes, including both hands where appropriate. Export before leaving the page. Training requires at least ten rows per class. Use many more across independent sessions for meaningful evaluation. Adjacent frames can inflate the random split score.

```sh
.venv/bin/python ml/train.py ~/Downloads/gestures_dataset.csv
```

Find metrics.json and confusion_matrix.png under ml. Restart Next and reload to use frontend/public/models/gesture_model.onnx. Missing or incompatible models fall back to geometry.

## Verification

Run npm test and npm run build in frontend. Start the production server with npm start. In a second frontend terminal run npx playwright install chromium and node tests/browser.mjs for simulated camera checks. From the root run .venv/bin/python smoke.py for synthetic training, ONNX parity and a real Demucs separation/cache check. This populates the local track cache. Verify physical poses, timing and sound on target hardware separately.
