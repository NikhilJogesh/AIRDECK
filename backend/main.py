from pathlib import Path
import json, threading, time
from contextlib import asynccontextmanager
from . import library as lib
from pydantic import BaseModel, Field
from functools import lru_cache
import numpy as np
import soundfile as sf
import torch, librosa
from demucs.apply import apply_model
from demucs.pretrained import get_model
from fastapi import FastAPI, UploadFile, HTTPException
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware


@asynccontextmanager
async def lifespan(app):
    stop = threading.Event()
    thread = threading.Thread(target=lib.worker, args=(stop, separate), daemon=True)
    thread.start()
    yield
    stop.set()
    lib.wake.set()
    thread.join()


app = FastAPI(lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_methods=["POST", "GET", "PATCH", "DELETE"],
    allow_headers=["*"],
)
cache = lib.cache
cache.mkdir(exist_ok=True)
app.mount("/tracks", StaticFiles(directory=cache), name="tracks")


@lru_cache
def model():
    return get_model("htdemucs").eval()


@torch.inference_mode()
def separate(src, out, key):
    try:
        info = sf.info(src)
        if (
            info.format not in ("WAV", "MP3", "WAVEX")
            or not 0 < info.duration <= 600
            or info.channels > 2
        ):
            raise ValueError()
        audio, sr = librosa.load(src, sr=44100, mono=False)
    except (ValueError, RuntimeError, EOFError) as e:
        raise HTTPException(
            422, "Expected mono/stereo MP3 or WAV up to ten minutes"
        ) from e
    mix = torch.from_numpy(np.atleast_2d(audio)).expand(2, -1)
    mono = mix.mean(0)
    std = mono.std().clamp_min(1e-6)
    net = model()
    stems = (
        apply_model(
            net, ((mix - mono.mean()) / std)[None], shifts=0, split=True, device="cpu"
        )[0]
        * std
        + mono.mean()
    )
    tempo, beats = librosa.beat.beat_track(y=mono.numpy(), sr=sr, units="time")
    urls = {}
    for name, stem in zip(net.sources, stems):
        sf.write(out / f"{name}.wav", stem.T.numpy(), sr, subtype="FLOAT")
        urls[name] = f"/tracks/{key}/{name}.wav"
    return dict(
        id=key,
        duration=mix.shape[-1] / sr,
        bpm=float(np.asarray(tempo).item()),
        beats=beats.tolist(),
        stems=urls,
    )


@app.get("/api/health")
def health():
    return {"ok": True}


@app.get("/api/storage")
def usage():
    return {
        "bytes": sum(
            p.stat().st_size
            for folder in (cache, lib.storage)
            for p in folder.rglob("*")
            if p.is_file()
        )
    }


@app.get("/api/tracks")
def tracks():
    with lib.Session() as db:
        return [
            t.public()
            for t in db.scalars(lib.select(lib.Track).order_by(lib.Track.added.desc()))
        ]


@app.post("/api/tracks", status_code=202)
def upload(file: UploadFile):
    return lib.enqueue(file)


@app.get("/api/tracks/{key}")
@app.get("/api/jobs/{key}")
def track(key: str):
    with lib.Session() as db:
        return lib.get(db, key).public()


@app.post("/api/jobs/{key}/retry")
def retry(key: str):
    if track(key)["status"] != "failed":
        raise HTTPException(409, "Job has not failed")
    lib.update(key, status="queued", error="")
    lib.wake.set()
    return track(key)


class Edit(BaseModel):
    title: str = Field(min_length=1, max_length=256)
    artist: str = Field(default="", max_length=256)


@app.patch("/api/tracks/{key}")
def rename(key: str, edit: Edit):
    lib.update(key, **edit.model_dump())
    return track(key)


@app.delete("/api/tracks/{key}")
def delete(key: str):
    return lib.remove(key)


@app.get("/api/tracks/{key}/waveform")
def peaks(key: str):
    if track(key)["status"] != "ready":
        raise HTTPException(409, "Not ready")
    path = cache / key / "waveform.json"
    if not path.exists():
        return lib.waveform(path.parent / "other.wav")
    return json.loads(path.read_text())


@app.post("/api/process-track")
def process(file: UploadFile):
    job = lib.enqueue(file)
    while job["status"] in lib.active:
        time.sleep(0.25)
        job = track(job["id"])
    if job["status"] != "ready":
        raise HTTPException(422, job["error"])
    return job
