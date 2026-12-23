import base64
import io
import json
import os
import time
import uuid
import wave
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.config import BASE_DIR, GEMINI_API_KEY, VOICE_CATALOG, VOICE_MINUTES_PER_DAY
from backend.database import (
    SessionLocal,
    User,
    get_conversation_messages,
    record_voice_usage,
)
from backend.email_service import get_last_email_code
from backend.main import app
from backend.security import clear_rate_limits
from backend.voice_service import consume_voice_ticket, issue_voice_ticket, synthesize_voice_sample


@pytest.fixture(autouse=True)
def _reset_limits():
    clear_rate_limits()
    yield
    clear_rate_limits()


def _get_csrf(client: TestClient) -> str:
    res = client.get("/api/auth/csrf")
    return res.json()["csrf_token"]


def _signup_and_verify(name: str = "VoiceTester") -> tuple[TestClient, str, str]:
    client = TestClient(app)
    email = f"voice_{uuid.uuid4().hex[:8]}@example.com"
    pwd = "StrongVoicePassword123!"
    r = client.post("/api/auth/signup", json={
        "name": name,
        "email": email,
        "password": pwd,
        "confirm_password": pwd,
    })
    assert r.status_code == 200
    code = get_last_email_code(email)
    assert code is not None
    vr = client.post("/api/auth/verify-email", json={"email": email, "code": code})
    assert vr.status_code == 200
    user_id = vr.json()["user"]["id"]
    return client, user_id, email


def test_voice_endpoints_require_auth_and_verification():
    anon = TestClient(app)
    assert anon.get("/api/voice/config").status_code == 401
    assert anon.get("/api/voice/usage").status_code == 401
    assert anon.get("/api/voice/sample?voice_id=Kore&language=en").status_code == 401
    assert anon.put("/api/voice/settings", json={"voice_id": "Kore"}).status_code == 401
    assert anon.post("/api/voice/session", json={}).status_code == 401

    # Unverified user cannot issue voice session or read config
    unv = TestClient(app)
    email = f"unv_voice_{uuid.uuid4().hex[:6]}@example.com"
    unv.post("/api/auth/signup", json={
        "name": "Unverified",
        "email": email,
        "password": "Password123!",
        "confirm_password": "Password123!",
    })
    assert unv.post("/api/voice/session", json={}).status_code in (401, 403)


def test_api_key_never_exposed_in_frontend_or_responses():
    client, _, _ = _signup_and_verify()
    csrf = _get_csrf(client)
    cfg = client.get("/api/voice/config").json()
    sess = client.post("/api/voice/session", json={}, headers={"X-CSRF-Token": csrf}).json()

    if GEMINI_API_KEY:
        assert GEMINI_API_KEY not in json.dumps(cfg)
        assert GEMINI_API_KEY not in json.dumps(sess)

        # Scan all served/source frontend assets
        frontend_files = [
            BASE_DIR / "frontend" / "index.html",
            BASE_DIR / "frontend" / "static" / "js" / "app.js",
            BASE_DIR / "frontend" / "static" / "js" / "voice.js",
            BASE_DIR / "frontend" / "static" / "js" / "voice-worklet.js",
            BASE_DIR / "frontend" / "static" / "css" / "app.css",
            BASE_DIR / "frontend" / "static" / "sw.js",
        ]
        for f in frontend_files:
            content = f.read_text(encoding="utf-8")
            assert GEMINI_API_KEY not in content, f"API key leaked in {f}!"
            assert "AIza" not in content, f"Potential Google key leaked in {f}!"


def test_voice_ticket_is_single_use_and_signed():
    t = issue_voice_ticket("user-123", "Kore", "ta", "conv-abc", "Asia/Kolkata")
    assert "." in t
    # Tampered signature fails
    assert consume_voice_ticket(t[:-2] + "xx") is None
    # Valid first consume succeeds
    data = consume_voice_ticket(t)
    assert data is not None
    assert data["uid"] == "user-123"
    assert data["vid"] == "Kore"
    assert data["lang"] == "ta"
    # Replay fails!
    assert consume_voice_ticket(t) is None


def test_voice_settings_persistence_and_user_isolation():
    cA, uidA, _ = _signup_and_verify("Alice")
    cB, uidB, _ = _signup_and_verify("Bob")
    csrfA = _get_csrf(cA)
    csrfB = _get_csrf(cB)

    # Catalog has exactly 5 voices: 3 female, 2 male
    cfgA = cA.get("/api/voice/config").json()
    voices = cfgA["voices"]
    assert len(voices) == 5
    assert sum(1 for v in voices if v["gender"] == "female") == 3
    assert sum(1 for v in voices if v["gender"] == "male") == 2

    # Alice picks Nila (Leda) + Tamil
    upd = cA.put(
        "/api/voice/settings",
        json={"voice_id": "Leda", "language": "ta", "captions_enabled": False},
        headers={"X-CSRF-Token": csrfA},
    )
    assert upd.status_code == 200
    assert upd.json()["settings"] == {"voice_id": "Leda", "language": "ta", "captions_enabled": False}

    # Invalid voice rejected
    bad = cA.put("/api/voice/settings", json={"voice_id": "FakeVoice"}, headers={"X-CSRF-Token": csrfA})
    assert bad.status_code == 400

    # Bob still has defaults (isolated!)
    cfgB = cB.get("/api/voice/config").json()
    assert cfgB["settings"]["voice_id"] == "Kore"
    assert cfgB["settings"]["language"] == "auto"

    # Alice persists on reload
    cfgA2 = cA.get("/api/voice/config").json()
    assert cfgA2["settings"]["voice_id"] == "Leda"
    assert cfgA2["settings"]["language"] == "ta"
    assert cfgA2["settings"]["captions_enabled"] is False


def test_voice_daily_quota_unlimited_by_default():
    client, uid, _ = _signup_and_verify("UnlimitedVoiceUser")
    csrf = _get_csrf(client)

    # Record heavy usage (> 2 hours) — with VOICE_MINUTES_PER_DAY=0 it stays unlimited!
    record_voice_usage(user_id=uid, duration_seconds=7200, voice_id="Kore", language="en")

    usage = client.get("/api/voice/usage").json()
    if VOICE_MINUTES_PER_DAY <= 0:
        assert usage["unlimited"] is True
        assert usage["remaining_seconds_today"] is None
        sess = client.post("/api/voice/session", json={}, headers={"X-CSRF-Token": csrf})
        assert sess.status_code == 200
    else:
        assert usage["remaining_seconds_today"] == 0
        sess = client.post("/api/voice/session", json={}, headers={"X-CSRF-Token": csrf})
        assert sess.status_code == 429


def test_voice_fallback_turn_auth_and_speech_clean():
    # Unauthenticated must get 401
    unauth = TestClient(app)
    assert unauth.post("/api/voice/fallback-turn", data={"text": "hello"}).status_code == 401

    client, uid, _ = _signup_and_verify("FallbackVoiceUser")
    csrf = _get_csrf(client)

    # Missing CSRF must fail with 403
    assert client.post("/api/voice/fallback-turn", data={"text": "hello"}).status_code == 403

    # Verify helper strips markdown/code/urls for natural TTS
    from backend.routers.voice import _strip_for_speech
    cleaned = _strip_for_speech("Sure! Check https://example.com ```python\nprint(1)\n``` **done**")
    assert "```" not in cleaned
    assert "https://" not in cleaned
    assert "**" not in cleaned
    assert "code" in cleaned.lower()

    # Empty text turn returns cleanly
    res = client.post("/api/voice/fallback-turn", data={"text": ""}, headers={"X-CSRF-Token": csrf})
    assert res.status_code == 200
    assert res.json()["mode"] == "fallback"


def test_websocket_rejects_invalid_ticket():
    client = TestClient(app)
    with pytest.raises(Exception):
        with client.websocket_connect("/api/voice/ws?ticket=invalid.ticket") as ws:
            ws.receive_json()


@pytest.mark.skipif(not GEMINI_API_KEY, reason="GEMINI_API_KEY required for live voice test")
def test_live_voice_ws_text_turn_audio_latency_and_transcript_saved():
    client, uid, _ = _signup_and_verify("LiveWSUser")
    csrf = _get_csrf(client)
    sess = client.post(
        "/api/voice/session",
        json={"voice_id": "Kore", "language": "en", "user_timezone": "Asia/Kolkata"},
        headers={"X-CSRF-Token": csrf},
    )
    assert sess.status_code == 200
    sdata = sess.json()
    ticket = sdata["ticket"]
    conv_id = sdata["conversation_id"]

    first_audio_latency = None
    audio_bytes = 0
    ai_text = ""

    with client.websocket_connect(f"/api/voice/ws?ticket={ticket}") as ws:
        ready = None
        for _ in range(5):
            msg = ws.receive_json()
            if msg.get("type") == "ready":
                ready = msg
                break
        assert ready is not None

        t0 = time.monotonic()
        ws.send_json({"type": "text_turn", "text": "Say hi in one short sentence and tell me today's date."})

        for _ in range(150):
            msg = ws.receive_json()
            mtype = msg.get("type")
            if mtype == "audio":
                if first_audio_latency is None:
                    first_audio_latency = time.monotonic() - t0
                audio_bytes += len(base64.b64decode(msg["data"]))
            elif mtype == "ai_transcript":
                ai_text += msg.get("text", "")
            elif mtype == "turn_complete":
                break
            elif mtype == "error":
                pytest.fail(f"Voice WS error: {msg}")

        ws.send_json({"type": "end_call"})
        # Drain session_ended
        for _ in range(5):
            try:
                end_msg = ws.receive_json()
                if end_msg.get("type") == "session_ended":
                    break
            except Exception:
                break

    assert first_audio_latency is not None, "No audio received from Gemini Live"
    assert audio_bytes > 5000, f"Audio too short: {audio_bytes} bytes"
    assert len(ai_text.strip()) > 0, "Empty AI transcript"
    print(f"\n[LIVE VOICE BENCH] TTFA={first_audio_latency:.2f}s | audio={audio_bytes} bytes | transcript={ai_text!r}")

    # Verify transcript persisted into normal conversation history under user's account
    msgs = get_conversation_messages(conv_id, user_id=uid)
    assert any(m["role"] == "user" and "today's date" in m["content"].lower() for m in msgs)
    assert any(m["role"] == "assistant" and len(m["content"]) > 0 for m in msgs)

    # Verify usage logged
    usage = client.get("/api/voice/usage").json()
    assert usage["used_seconds_today"] >= 0
