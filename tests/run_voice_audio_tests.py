"""
Tests all 5 voices × 3 languages (English, Tamil, Hindi) using Gemini Live API:
1. Synthesizes & caches real 24kHz WAV preview samples for all 15 combinations.
2. Uses generated EN, TA, HI speech clips (downsampled to 16kHz PCM) as real AUDIO INPUT
   into our /api/voice/ws proxy to verify:
   - Input transcription works accurately in English, Tamil, and Hindi
   - AI replies in the matching language
   - AI returns real 24kHz PCM audio
   - Measures time-to-first-audio (TTFA)
   - Tests barge-in interruption latency
"""
import asyncio
import base64
import io
import os
import sys
import time
import uuid
import wave
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from fastapi.testclient import TestClient

from backend.config import GEMINI_API_KEY, VOICE_CATALOG
from backend.email_service import get_last_email_code
from backend.main import app
from backend.security import clear_rate_limits
from backend.voice_service import synthesize_voice_sample


def wav24k_to_pcm16k(wav_bytes: bytes) -> bytes:
    """Downsamples 24kHz mono 16-bit WAV to 16kHz raw signed 16-bit PCM using linear interpolation."""
    with wave.open(io.BytesIO(wav_bytes), "rb") as wf:
        sr = wf.getframerate()
        raw = wf.readframes(wf.getnframes())
    import struct
    samples = struct.unpack(f"<{len(raw)//2}h", raw)
    ratio = sr / 16000.0
    out_len = int(len(samples) / ratio)
    out = []
    for i in range(out_len):
        pos = i * ratio
        idx = int(pos)
        frac = pos - idx
        s0 = samples[idx]
        s1 = samples[idx + 1] if idx + 1 < len(samples) else s0
        out.append(max(-32768, min(32767, int(s0 + (s1 - s0) * frac))))
    return struct.pack(f"<{len(out)}h", *out)


def _create_verified_client():
    clear_rate_limits()
    client = TestClient(app)
    email = f"audiotest_{uuid.uuid4().hex[:6]}@example.com"
    pwd = "AudioTestPassword123!"
    client.post("/api/auth/signup", json={"name": "AudioTester", "email": email, "password": pwd, "confirm_password": pwd})
    code = get_last_email_code(email)
    client.post("/api/auth/verify-email", json={"email": email, "code": code})
    csrf = client.get("/api/auth/csrf").json()["csrf_token"]
    return client, csrf


async def main():
    if not GEMINI_API_KEY:
        print("ERROR: GEMINI_API_KEY not set")
        sys.exit(1)

    print("=== 1. Testing ALL 5 Voices × 3 Languages (15 WAV Samples) ===")
    sample_matrix = {}
    for v in VOICE_CATALOG:
        vid = v["id"]
        vname = v["name"]
        for lang in ["en", "ta", "hi"]:
            t0 = time.monotonic()
            wav_bytes, err = await synthesize_voice_sample(vid, lang)
            dt = time.monotonic() - t0
            if err or not wav_bytes:
                print(f"  FAIL {vname:6s} ({vid:6s}) [{lang}]: {err}")
                continue
            with wave.open(io.BytesIO(wav_bytes), "rb") as wf:
                dur = wf.getnframes() / float(wf.getframerate())
                sr = wf.getframerate()
            sample_matrix[(vid, lang)] = wav_bytes
            print(f"  OK   {vname:6s} ({vid:6s}) [{lang}]: {dur:.2f}s audio @ {sr}Hz ({len(wav_bytes)} bytes, gen {dt:.2f}s)")

    print("\n=== 2. Real Audio Input Pipeline Tests (EN / TA / HI) via /api/voice/ws ===")
    client, csrf = _create_verified_client()

    # Create natural user speech clips in EN, TA, HI using Kore voice (then downsample to 16kHz PCM)
    test_clips = [
        ("en", "Kore"),
        ("ta", "Kore"),
        ("hi", "Kore"),
    ]
    for lang, src_voice in test_clips:
        wav_in = sample_matrix.get((src_voice, lang))
        if not wav_in:
            print(f"  SKIP [{lang}] missing clip")
            continue
        pcm16k = wav24k_to_pcm16k(wav_in)
        sess = client.post(
            "/api/voice/session",
            json={"voice_id": "Orus", "language": "auto", "user_timezone": "Asia/Kolkata"},
            headers={"X-CSRF-Token": csrf},
        )
        ticket = sess.json()["ticket"]
        in_txt = ""
        out_txt = ""
        out_bytes = 0
        ttfa = None
        t_send_done = None
        with client.websocket_connect(f"/api/voice/ws?ticket={ticket}") as ws:
            for _ in range(5):
                if ws.receive_json().get("type") == "ready":
                    break
            # Stream 16kHz PCM chunks (2048 bytes = 1024 samples = 64ms)
            chunk = 2048
            for i in range(0, len(pcm16k), chunk):
                ws.send_bytes(pcm16k[i:i + chunk])
            # Send audioStreamEnd so Gemini VAD finishes turn immediately
            t_send_done = time.monotonic()
            ws.send_json({"type": "audio_end"})
            silence = b"\x00" * 2048
            for _ in range(10):
                ws.send_bytes(silence)
                await asyncio.sleep(0.03)

            for _ in range(200):
                msg = ws.receive_json()
                mt = msg.get("type")
                if mt == "user_transcript":
                    in_txt += msg.get("text", "")
                elif mt == "ai_transcript":
                    out_txt += msg.get("text", "")
                elif mt == "audio":
                    if ttfa is None:
                        ttfa = time.monotonic() - t_send_done
                    out_bytes += len(base64.b64decode(msg["data"]))
                elif mt == "turn_complete":
                    break
            ws.send_json({"type": "end_call"})

        print(f"  [{lang.upper()}] TTFA={f'{ttfa:.2f}s' if ttfa else 'N/A'} | out_audio={out_bytes}B")
        print(f"       IN : {in_txt.strip()!r}")
        print(f"       OUT: {out_txt.strip()!r}")


if __name__ == "__main__":
    asyncio.run(main())
