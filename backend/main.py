from pathlib import Path
import hashlib, json, tempfile, threading, shutil
from functools import lru_cache
import numpy as np
import soundfile as sf
import torch, librosa
from demucs.apply import apply_model
from demucs.pretrained import get_model
from fastapi import FastAPI, UploadFile, HTTPException
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:3000","http://127.0.0.1:3000"], allow_methods=["POST"], allow_headers=["*"])
cache = Path(__file__).parent / "cache"
cache.mkdir(exist_ok=True)
app.mount("/tracks", StaticFiles(directory=cache), name="tracks")
lock = threading.Lock()

@lru_cache
def model():
    return get_model("htdemucs").eval()

@torch.inference_mode()
def separate(src, out, key):
    try:
        info = sf.info(src)
        if info.format not in ("WAV","MP3","WAVEX") or not 0 < info.duration <= 600 or info.channels > 2:
            raise ValueError()
        audio, sr = librosa.load(src, sr=44100, mono=False)
    except (ValueError, RuntimeError, EOFError) as e:
        raise HTTPException(422,"Expected mono/stereo MP3 or WAV up to ten minutes") from e
    mix = torch.from_numpy(np.atleast_2d(audio)).expand(2,-1)
    mono = mix.mean(0)
    std = mono.std().clamp_min(1e-6)
    net = model()
    stems = apply_model(net, ((mix-mono.mean())/std)[None], shifts=0, split=True, device="cpu")[0]*std+mono.mean()
    tempo, beats = librosa.beat.beat_track(y=mono.numpy(), sr=sr, units="time")
    urls = {}
    for name, stem in zip(net.sources, stems):
        sf.write(out/f"{name}.wav", stem.T.numpy(), sr, subtype="FLOAT")
        urls[name] = f"/tracks/{key}/{name}.wav"
    return dict(id=key, duration=mix.shape[-1]/sr, bpm=float(np.asarray(tempo).item()), beats=beats.tolist(), stems=urls)

@app.post("/api/process-track")
def process(file: UploadFile):
    if Path(file.filename or "").suffix.lower() not in (".mp3",".wav"):
        raise HTTPException(415,"Use MP3 or WAV")
    digest = hashlib.sha256()
    while chunk := file.file.read(1024*1024):
        if file.file.tell() > 100*1024**2:
            raise HTTPException(413,"100 MB limit")
        digest.update(chunk)
    key = digest.hexdigest()
    dest = cache/key
    with lock:
        if not dest.exists():
            with tempfile.TemporaryDirectory(dir=cache.parent) as tmp:
                src = Path(tmp)/("source"+Path(file.filename).suffix)
                file.file.seek(0)
                with src.open("wb") as f:
                    shutil.copyfileobj(file.file,f)
                out = Path(tmp)/"result"
                out.mkdir()
                data = separate(src,out,key)
                (out/"metadata.json").write_text(json.dumps(data))
                out.rename(dest)
        return json.loads((dest/"metadata.json").read_text())
