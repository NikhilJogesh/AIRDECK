import io, time
import numpy as np
import pytest
import soundfile as sf
from ml.train import classes, partition


def test_groups():
    rows = [
        dict(label=label, session=str(session), participant="P1")
        for session in range(3)
        for label in classes
        for _ in range(4)
    ]
    parts, split = partition(rows)
    assert split["group"] == "session"
    assert len(set(sum(parts, []))) == len(rows)
    assert all(len({rows[i]["session"] for i in group}) == 1 for group in parts)
    with pytest.raises(ValueError):
        partition(rows[:-4])
    with pytest.raises(ValueError):
        partition(rows[:56])
    many = [{**r, "participant": p} for p in ("a", "b", "c", "d", "e") for r in rows]
    parts, split = partition(many)
    assert split["group"] == "participant"
    assert sum(len(set(many[i]["participant"] for i in group)) for group in parts) == 5


def test_library(tmp_path, monkeypatch):
    monkeypatch.setenv("AIRDECK_HOME", str(tmp_path))
    from backend import main
    from fastapi.testclient import TestClient

    assert main.cache.parent == tmp_path

    def fake(src, out, key):
        return dict(id=key, duration=1, bpm=120, stems={}, beats=[0, 0.5])

    monkeypatch.setattr(main, "separate", fake)
    data = io.BytesIO()
    sf.write(data, np.zeros(8000), 8000, format="WAV")
    files = {"file": ("song.wav", data.getvalue())}
    with TestClient(main.app) as client:
        assert (
            client.post(
                "/api/tracks", files={"file": ("bad.wav", b"invalid")}
            ).status_code
            == 422
        )
        r = client.post("/api/tracks", files=files)
        assert r.status_code == 202
        key = r.json()["id"]
        assert client.post("/api/tracks", files=files).json()["id"] == key
        for _ in range(100):
            if client.get("/api/jobs/" + key).json()["status"] == "ready":
                break
            time.sleep(0.03)
        url = "/api/tracks/" + key
        assert client.get(url).json()["status"] == "ready"
        assert client.get(url + "/waveform").is_success
        assert client.patch(url, json={"title": "Change"}).json()["title"] == "Change"
        main.lib.initialize()
        tracks = client.get("/api/tracks").json()
        assert len(tracks) == 1 and tracks[0]["title"] == "Change"
        assert client.delete(url).is_success
        assert client.get(url).status_code == 404
