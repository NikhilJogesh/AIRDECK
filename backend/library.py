"""Local library. Run one server worker per data directory."""

import json, os, re, threading, shutil, tempfile, time, hashlib
from pathlib import Path
from sqlalchemy import create_engine, Integer, String, JSON, select
from sqlalchemy.orm import DeclarativeBase, mapped_column, sessionmaker
from fastapi import HTTPException
from mutagen import File
import soundfile as sf
import numpy as np

root = Path(os.getenv("AIRDECK_HOME", Path(__file__).parent))
storage = root / "storage"
cache = root / "cache"
for folder in (cache, storage):
    folder.mkdir(parents=True, exist_ok=True)


class Base(DeclarativeBase):
    pass


class Version(Base):
    __tablename__ = "schema_version"
    id = mapped_column(Integer, primary_key=True)
    version = mapped_column(Integer, nullable=False)


class Track(Base):
    __tablename__ = "tracks"
    id = mapped_column(String, primary_key=True)
    title = mapped_column(String)
    artist = mapped_column(String, default="")
    filename = mapped_column(String, default="")
    added = mapped_column(Integer, default=lambda: int(time.time() * 1000))
    status = mapped_column(String)
    error = mapped_column(String, default="")
    info = mapped_column(JSON, default=dict)

    def public(self):
        return {
            **self.info,
            **{
                k: getattr(self, k)
                for k in (
                    "id",
                    "title",
                    "artist",
                    "filename",
                    "added",
                    "status",
                    "error",
                )
            },
        }


engine = create_engine("sqlite:///" + str(storage / "library.db"))
Session = sessionmaker(engine, expire_on_commit=False)
guard = threading.RLock()
wake = threading.Event()
active = ("queued", "analyzing", "separating", "finalizing")


def initialize():
    Base.metadata.create_all(engine)
    with Session.begin() as db:
        v = db.get(Version, 1)
        if not v:
            db.add(Version(id=1, version=1))
        elif v.version != 1:
            raise RuntimeError("Unsupported AIRDECK schema")
        for t in db.scalars(select(Track).where(Track.status.in_(active))):
            t.status = "queued"
        for path in cache.glob("*/metadata.json"):
            key = path.parent.name
            if not re.fullmatch("[a-f0-9]{64}", key) or db.get(Track, key):
                continue
            try:
                data = json.loads(path.read_text())
                if data["id"] == key and all(
                    (path.parent / (s + ".wav")).is_file()
                    for s in ("vocals", "drums", "bass", "other")
                ):
                    db.add(
                        Track(
                            id=key,
                            title="Imported " + key[:8],
                            info=data,
                            status="ready",
                        )
                    )
            except (ValueError, KeyError, OSError, TypeError):
                continue


initialize()


def get(db, key):
    track = db.get(Track, key)
    if not track:
        raise HTTPException(404, "Unknown track")
    return track


def enqueue(file):
    name = Path(file.filename or "").name
    ext = Path(name).suffix.lower()
    if ext not in (".mp3", ".wav"):
        raise HTTPException(415, "Use MP3 or WAV")
    digest = hashlib.sha256()
    with tempfile.TemporaryDirectory(dir=storage) as tmp:
        src = Path(tmp) / ("source" + ext)
        with src.open("wb") as out:
            while chunk := file.file.read(1024**2):
                if out.tell() + len(chunk) > 100 * 1024**2:
                    raise HTTPException(413, "100 MB limit")
                digest.update(chunk)
                out.write(chunk)
        key = digest.hexdigest()
        with guard, Session.begin() as db:
            if old := db.get(Track, key):
                return old.public()
            try:
                audio = sf.info(src)
                if (
                    audio.format not in ("WAV", "WAVEX", "MP3")
                    or not 0 < audio.duration <= 600
                    or audio.channels > 2
                ):
                    raise ValueError()
            except (ValueError, RuntimeError) as exc:
                raise HTTPException(422, "Invalid track or exceeds 10 minutes") from exc
            tags = {}
            try:
                tags = File(src, easy=True) or {}
            except Exception:
                pass
            track = Track(
                id=key,
                title=str(tags.get("title", [Path(name).stem])[0]),
                artist=str(tags.get("artist", [""])[0]),
                filename=name,
                status="queued",
                info={"duration": audio.duration},
            )
            src.replace(storage / (key + ext))
            db.add(track)
            db.flush()
    wake.set()
    return track.public()


def update(key, **values):
    with Session.begin() as db:
        track = get(db, key)
        for k, v in values.items():
            setattr(track, k, v)


def waveform(path):
    with sf.SoundFile(path) as f:
        return [
            round(float(np.max(np.abs(block))), 4)
            for block in f.blocks(
                blocksize=max(1, (len(f) + 511) // 512), dtype="float32"
            )
        ]


def worker(stop, separate):
    while not stop.is_set():
        wake.clear()
        with Session.begin() as db:
            t = db.scalar(
                select(Track).where(Track.status == "queued").order_by(Track.added)
            )
            if t:
                t.status = "analyzing"
        if not t:
            wake.wait(1)
            continue
        key = t.id
        try:
            dest = cache / key
            if dest.exists():
                info = json.loads((dest / "metadata.json").read_text())
            else:
                src = storage / (key + Path(t.filename).suffix.lower())
                peaks = waveform(src)
                update(key, status="separating")
                with tempfile.TemporaryDirectory(dir=storage) as tmp:
                    out = Path(tmp) / "track"
                    out.mkdir()
                    info = separate(src, out, key)
                    update(key, status="finalizing")
                    (out / "metadata.json").write_text(json.dumps(info))
                    (out / "waveform.json").write_text(json.dumps(peaks))
                    out.rename(dest)
            update(key, status="ready", info=info, error="")
        except Exception as e:
            update(key, status="failed", error=str(e)[:200])


def remove(key):
    with guard, Session.begin() as db:
        t = get(db, key)
        if t.status in active:
            raise HTTPException(409, "Processing in progress")
        if (cache / key).is_dir():
            shutil.rmtree(cache / key)
        for ext in (".mp3", ".wav"):
            (storage / (key + ext)).unlink(missing_ok=True)
        db.delete(t)
    return {"removed": key}
