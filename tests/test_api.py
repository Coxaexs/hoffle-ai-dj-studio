"""Integration tests for FastAPI REST endpoints and live WebSocket streams."""

import time
from pathlib import Path

from fastapi.testclient import TestClient

from backend import config, server
from tests.test_engine import make_beat_track


def test_api_full_lifecycle(tmp_path: Path, monkeypatch):
    data_dir = tmp_path / "api_data"
    monkeypatch.setattr(config, "DATA_DIR", data_dir)
    monkeypatch.setattr(config, "BRAIN_DIR", data_dir / "dj_brain")
    monkeypatch.setattr(config, "STEMS_CACHE_DIR", data_dir / "stems_cache")
    monkeypatch.setattr(config, "LOOPS_DIR", data_dir / "loops")
    monkeypatch.setattr(config, "LYRICS_DIR", data_dir / "lyrics")
    monkeypatch.setattr(config, "RECORDINGS_DIR", data_dir / "recordings")
    monkeypatch.setattr(config, "REPOS_DIR", data_dir / "repos")
    monkeypatch.setattr(config, "MODELS_DIR", data_dir / "models")
    monkeypatch.setattr(config, "SETTINGS_PATH", data_dir / "settings.json")
    monkeypatch.setattr(config, "LIBRARY_PATH", data_dir / "library.json")
    config.reload_settings()

    t1 = make_beat_track(tmp_path / "Song One.mp3", bpm=124.0, seconds=10.0)
    t2 = make_beat_track(tmp_path / "Song Two.wav", bpm=125.0, seconds=10.0)

    with TestClient(server.app) as client:
        # 1. Health & capabilities
        r = client.get("/api/health")
        assert r.status_code == 200 and r.json()["ok"] is True

        caps = client.get("/api/system/capabilities").json()
        assert caps["tools"]["ffmpeg"]["installed"] is True

        # 2. Import local MP3 + WAV paths
        imp = client.post(
            "/api/library/import-paths",
            json={"paths": [str(t1), str(t2)], "enqueue": True, "auto_prep": False},
        )
        assert imp.status_code == 200
        tracks = imp.json()["imported"]
        assert len(tracks) == 2

        # 3. Load Deck A & Deck B via booth command
        r = client.post("/api/booth/command", json={"op": "load_track", "deck": "A", "track_id": tracks[0]["id"], "play": True})
        assert r.status_code == 200
        r = client.post("/api/booth/command", json={"op": "load_track", "deck": "B", "track_id": tracks[1]["id"]})
        assert r.status_code == 200

        # Wait briefly for background decode & analysis
        for _ in range(40):
            st = client.get("/api/booth/state?full=true").json()
            if st["decks"]["A"]["loaded"] and st["decks"]["B"]["loaded"]:
                break
            time.sleep(0.15)

        st = client.get("/api/booth/state?full=true").json()
        assert st["decks"]["A"]["loaded"] is True
        assert st["decks"]["B"]["loaded"] is True
        assert st["decks"]["A"]["wave"] is not None

        # 4. Trigger FX, Sampler, and Live Mix
        assert client.post("/api/booth/command", json={"op": "sample", "name": "horn"}).status_code == 200
        assert client.post("/api/booth/command", json={"op": "mix", "to": "B", "style": "blend", "beats": 8, "now": True}).status_code == 200

        # 5. Live WebSocket state & audio PCM stream
        with client.websocket_connect("/ws/state") as ws_s:
            frame = ws_s.receive_json()
            assert "decks" in frame and "lights" in frame

        with client.websocket_connect("/ws/audio") as ws_a:
            pcm_chunk = ws_a.receive_bytes()
            assert len(pcm_chunk) == 3840  # 960 stereo int16 samples (20ms @ 48kHz)

        # 6. Start & stop live set recording
        rec = client.post("/api/recordings/start", json={"format": "wav", "name": "test-set"})
        assert rec.status_code == 200 and rec.json()["recording"] is True
        time.sleep(0.25)
        stopped = client.post("/api/recordings/stop").json()
        assert stopped["stopped"]["size_bytes"] > 1000
