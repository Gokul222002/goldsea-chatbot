import asyncio
import base64
import hashlib
import hmac
import io
import json
import secrets
import time
import uuid
import wave
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import websockets
from fastapi import WebSocket, WebSocketDisconnect

from backend.config import (
    BASE_DIR,
    GEMINI_API_KEY,
    GEMINI_LIVE_MODEL,
    SECRET_KEY,
    VOICE_CATALOG,
    VOICE_IDLE_TIMEOUT_SECONDS,
    VOICE_LANGUAGES,
    VOICE_MAX_SESSION_SECONDS,
    VOICE_MINUTES_PER_DAY,
    VOICE_TICKET_TTL_SECONDS,
)
from backend.database import (
    User,
    create_conversation,
    get_all_memories,
    get_conversation,
    get_user_voice_usage_today_seconds,
    record_voice_usage,
    save_message,
)
from backend.memory_engine import extract_and_save_memories
from backend.prompt_engine import build_voice_system_prompt, get_current_datetime_context
from backend.search_tool import perform_web_search

VALID_VOICE_IDS = {v["id"] for v in VOICE_CATALOG}
VALID_LANGUAGE_IDS = {l["id"] for l in VOICE_LANGUAGES}

SAMPLES_DIR = BASE_DIR / "data" / "voice_samples"
SAMPLES_DIR.mkdir(parents=True, exist_ok=True)

# Single-use nonce store for voice session tickets: nonce -> expiry unix timestamp
_USED_TICKET_NONCES: Dict[str, float] = {}

SAMPLE_PHRASES = {
    "en": "Hey! I'm {name}, your GoldSea AI voice companion. How's your day going?",
    "ta": "வணக்கம்! நான் {name}, உங்க GoldSea AI குரல் நண்பன். இன்னைக்கு உங்களுக்கு எப்படி உதவலாம்?",
    "hi": "नमस्ते! मैं {name} हूँ, आपकी GoldSea AI वॉइस साथी। आज मैं आपकी क्या मदद कर सकती हूँ?",
    "auto": "Hey! I'm {name}, your GoldSea AI voice companion. Feel free to talk in English, Tamil, or Hindi.",
}

SAMPLE_PHRASES_MALE = {
    "en": "Hey! I'm {name}, your GoldSea AI voice companion. How can I help today?",
    "ta": "வணக்கம்! நான் {name}, உங்க GoldSea AI குரல் நண்பன். இன்னைக்கு என்ன பண்ணலாம்?",
    "hi": "नमस्ते! मैं {name} हूँ, आपका GoldSea AI वॉइस साथी। आज मैं आपकी क्या मदद कर सकता हूँ?",
    "auto": "Hey! I'm {name}, your GoldSea AI voice companion. Talk to me in English, Tamil, or Hindi!",
}


def get_voice_meta(voice_id: str) -> Dict[str, str]:
    for v in VOICE_CATALOG:
        if v["id"] == voice_id:
            return v
    return VOICE_CATALOG[0]


def get_live_model_candidates() -> List[str]:
    ordered = [
        GEMINI_LIVE_MODEL,
        "gemini-3.1-flash-live-preview",
        "gemini-4-live",
        "gemini-3.8-live",
        "gemini-2.5-flash-native-audio-latest",
    ]
    seen = set()
    res = []
    for m in ordered:
        clean = (m or "").strip().removeprefix("models/")
        if clean and clean not in seen:
            seen.add(clean)
            res.append(f"models/{clean}")
    return res


def gemini_live_ws_url() -> str:
    return (
        "wss://generativelanguage.googleapis.com/ws/"
        f"google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key={GEMINI_API_KEY}"
    )


def _prune_used_nonces() -> None:
    now = time.time()
    expired = [k for k, exp in _USED_TICKET_NONCES.items() if exp <= now]
    for k in expired:
        _USED_TICKET_NONCES.pop(k, None)


def issue_voice_ticket(
    user_id: str,
    voice_id: str,
    language: str,
    conversation_id: str,
    user_timezone: str = "UTC",
) -> str:
    """Issues a short-lived, single-use HMAC-signed ticket so the API key never leaves the server."""
    exp = int(time.time()) + VOICE_TICKET_TTL_SECONDS
    payload = {
        "uid": user_id,
        "vid": voice_id if voice_id in VALID_VOICE_IDS else "Kore",
        "lang": language if language in VALID_LANGUAGE_IDS else "auto",
        "cid": conversation_id,
        "tz": (user_timezone or "UTC")[:64],
        "exp": exp,
        "nonce": secrets.token_urlsafe(12),
    }
    raw = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    b64_payload = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")
    sig = hmac.new(SECRET_KEY.encode("utf-8"), b64_payload.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{b64_payload}.{sig}"


def consume_voice_ticket(ticket: str) -> Optional[Dict[str, Any]]:
    """Validates signature, expiry, and single-use nonce of a voice session ticket."""
    if not ticket or "." not in ticket:
        return None
    _prune_used_nonces()
    try:
        b64_payload, sig = ticket.split(".", 1)
        expected_sig = hmac.new(SECRET_KEY.encode("utf-8"), b64_payload.encode("ascii"), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected_sig):
            return None
        padded = b64_payload + "=" * (-len(b64_payload) % 4)
        payload = json.loads(base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8"))
        exp = float(payload.get("exp", 0))
        nonce = str(payload.get("nonce", ""))
        if not nonce or exp < time.time():
            return None
        if nonce in _USED_TICKET_NONCES:
            return None
        _USED_TICKET_NONCES[nonce] = exp
        return payload
    except Exception:
        return None


def pcm24k_to_wav_bytes(pcm_bytes: bytes, sample_rate: int = 24000) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)  # 16-bit signed linear PCM
        wf.setframerate(sample_rate)
        wf.writeframes(pcm_bytes)
    return buf.getvalue()


async def synthesize_voice_sample(voice_id: str, language: str = "en") -> Tuple[Optional[bytes], Optional[str]]:
    """Synthesizes and caches a short WAV preview for the selected voice and language."""
    if voice_id not in VALID_VOICE_IDS:
        return None, "Unknown voice_id"
    lang = language if language in VALID_LANGUAGE_IDS else "en"
    cache_path = SAMPLES_DIR / f"{voice_id}_{lang}.wav"
    if cache_path.exists() and cache_path.stat().st_size > 1000:
        return cache_path.read_bytes(), None

    if not GEMINI_API_KEY:
        return None, "GEMINI_API_KEY not configured"

    meta = get_voice_meta(voice_id)
    templates = SAMPLE_PHRASES_MALE if meta["gender"] == "male" else SAMPLE_PHRASES
    phrase = templates.get(lang, templates["en"]).format(name=meta["name"])

    lang_hint = {
        "en": "Speak this warmly in natural English:",
        "ta": "Speak this warmly in native Tamil with an authentic Tamil accent:",
        "hi": "Speak this warmly in native Hindi with an authentic Hindi accent:",
        "auto": "Speak this warmly in natural English:",
    }.get(lang, "Speak this warmly:")

    pcm_chunks: List[bytes] = []
    last_err = None
    for model in get_live_model_candidates():
        try:
            async with websockets.connect(gemini_live_ws_url(), open_timeout=8) as ws:
                setup = {
                    "setup": {
                        "model": model,
                        "generationConfig": {
                            "responseModalities": ["AUDIO"],
                            "speechConfig": {
                                "voiceConfig": {
                                    "prebuiltVoiceConfig": {"voiceName": voice_id}
                                }
                            },
                        },
                        "systemInstruction": {
                            "parts": [
                                {
                                    "text": (
                                        "You are recording a short voice preview sample. "
                                        "Read ONLY the exact sentence provided, nothing extra, warmly and naturally."
                                    )
                                }
                            ]
                        },
                    }
                }
                await ws.send(json.dumps(setup))
                await asyncio.wait_for(ws.recv(), timeout=6)
                await ws.send(
                    json.dumps(
                        {
                            "clientContent": {
                                "turns": [{"role": "user", "parts": [{"text": f"{lang_hint} \"{phrase}\""}]}],
                                "turnComplete": True,
                            }
                        }
                    )
                )
                for _ in range(120):
                    raw = await asyncio.wait_for(ws.recv(), timeout=8)
                    msg = json.loads(raw)
                    sc = msg.get("serverContent", {})
                    for part in sc.get("modelTurn", {}).get("parts", []):
                        inline = part.get("inlineData")
                        if inline and inline.get("data"):
                            pcm_chunks.append(base64.b64decode(inline["data"]))
                    if sc.get("turnComplete"):
                        break
            if pcm_chunks:
                wav_bytes = pcm24k_to_wav_bytes(b"".join(pcm_chunks), 24000)
                cache_path.write_bytes(wav_bytes)
                return wav_bytes, None
        except Exception as e:
            last_err = str(e)
            continue

    return None, last_err or "Failed to synthesize voice sample"


WEB_SEARCH_TOOL_DECLARATION = {
    "functionDeclarations": [
        {
            "name": "web_search",
            "description": (
                "Search the live web and news for current information such as today's news, weather, "
                "stock or crypto prices, exchange rates, sports scores, recent releases, or current officeholders."
            ),
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "query": {
                        "type": "STRING",
                        "description": "Concise search query in English for fresh web/news facts.",
                    }
                },
                "required": ["query"],
            },
        }
    ]
}


async def _connect_gemini_live(
    voice_id: str,
    system_prompt: str,
) -> Tuple[Any, str]:
    """Connects to the best available Gemini Live native-audio model and completes setup handshake."""
    last_err: Optional[Exception] = None
    for model in get_live_model_candidates():
        try:
            ws = await websockets.connect(
                gemini_live_ws_url(),
                open_timeout=10,
                ping_interval=20,
                ping_timeout=20,
                max_size=8 * 1024 * 1024,
            )
            setup = {
                "setup": {
                    "model": model,
                    "generationConfig": {
                        "responseModalities": ["AUDIO"],
                        "speechConfig": {
                            "voiceConfig": {
                                "prebuiltVoiceConfig": {"voiceName": voice_id}
                            }
                        },
                    },
                    "systemInstruction": {"parts": [{"text": system_prompt}]},
                    "inputAudioTranscription": {},
                    "outputAudioTranscription": {},
                    "tools": [WEB_SEARCH_TOOL_DECLARATION],
                    "realtimeInputConfig": {
                        "automaticActivityDetection": {
                            "disabled": False,
                            "silenceDurationMs": 500,
                        }
                    },
                }
            }
            await ws.send(json.dumps(setup))
            raw = await asyncio.wait_for(ws.recv(), timeout=8)
            ack = json.loads(raw)
            if "setupComplete" in ack:
                return ws, model
            await ws.close()
        except Exception as e:
            last_err = e
            continue
    raise RuntimeError(f"Unable to connect to Gemini Live API: {last_err}")


async def _safe_send_json(ws: WebSocket, payload: Dict[str, Any]) -> None:
    try:
        await ws.send_json(payload)
    except Exception:
        pass


async def run_voice_proxy_session(
    client_ws: WebSocket,
    user: User,
    ticket_data: Dict[str, Any],
) -> None:
    """Bidirectional authenticated proxy between browser WebSocket and Gemini Live API."""
    if not GEMINI_API_KEY:
        await _safe_send_json(
            client_ws,
            {"type": "error", "code": "no_api_key", "message": "Voice service is not configured yet (missing GEMINI_API_KEY)."},
        )
        await client_ws.close(code=1011)
        return

    voice_id = ticket_data.get("vid", "Kore")
    language = ticket_data.get("lang", "auto")
    user_timezone = ticket_data.get("tz", "UTC")
    conv_id = ticket_data.get("cid") or f"conv_{uuid.uuid4().hex[:12]}"

    # Daily limit (VOICE_MINUTES_PER_DAY <= 0 means unlimited!)
    used_today = get_user_voice_usage_today_seconds(user.id)
    is_unlimited = VOICE_MINUTES_PER_DAY <= 0
    if is_unlimited:
        daily_limit_sec = 0
        remaining_today = None
        max_duration = VOICE_MAX_SESSION_SECONDS
    else:
        daily_limit_sec = VOICE_MINUTES_PER_DAY * 60
        remaining_today = max(0, daily_limit_sec - used_today)
        if remaining_today <= 0:
            await _safe_send_json(
                client_ws,
                {
                    "type": "error",
                    "code": "quota_exceeded",
                    "message": f"You've reached your daily voice limit of {VOICE_MINUTES_PER_DAY} minutes. Switching to backup voice.",
                },
            )
            await client_ws.close(code=1008)
            return
        max_duration = min(VOICE_MAX_SESSION_SECONDS, remaining_today)

    # Ensure conversation exists and belongs to this user
    if not get_conversation(conv_id, user_id=user.id):
        create_conversation(conv_id, user_id=user.id, title="Voice Call")
    memories = get_all_memories(user_id=user.id)
    system_prompt = build_voice_system_prompt(
        memories=memories,
        user_name=user.name,
        user_timezone=user_timezone,
        language=language,
    )

    started_at = datetime.now(timezone.utc)
    started_mono = time.monotonic()
    last_activity = started_mono
    stop_event = asyncio.Event()
    warning_sent = False
    is_muted = False

    user_buf: List[str] = []
    ai_buf: List[str] = []
    pending_sources: List[Dict[str, str]] = []
    first_turn_saved = False

    def flush_user_turn() -> None:
        nonlocal first_turn_saved
        text = "".join(user_buf).strip()
        user_buf.clear()
        if not text:
            return
        try:
            extract_and_save_memories(text, user_id=user.id)
        except Exception:
            pass
        save_message(
            msg_id=f"msg_{uuid.uuid4().hex[:10]}",
            conv_id=conv_id,
            user_id=user.id,
            role="user",
            content=text,
        )
        if not first_turn_saved:
            first_turn_saved = True

    def flush_ai_turn() -> None:
        text = "".join(ai_buf).strip()
        ai_buf.clear()
        srcs = list(pending_sources)
        pending_sources.clear()
        if not text:
            return
        save_message(
            msg_id=f"msg_{uuid.uuid4().hex[:10]}",
            conv_id=conv_id,
            user_id=user.id,
            role="assistant",
            content=text,
            sources=srcs,
        )

    await _safe_send_json(client_ws, {"type": "state", "state": "connecting"})

    try:
        gemini_ws, active_model = await _connect_gemini_live(voice_id=voice_id, system_prompt=system_prompt)
    except Exception as e:
        await _safe_send_json(
            client_ws,
            {"type": "error", "code": "upstream_error", "message": f"Couldn't connect to live voice: {str(e)[:120]}"},
        )
        await client_ws.close(code=1011)
        return

    await _safe_send_json(
        client_ws,
        {
            "type": "ready",
            "model": active_model.removeprefix("models/"),
            "voice_id": voice_id,
            "language": language,
            "conversation_id": conv_id,
            "remaining_seconds": remaining_today,
            "max_session_seconds": max_duration,
            "idle_timeout_seconds": VOICE_IDLE_TIMEOUT_SECONDS,
        },
    )
    await _safe_send_json(client_ws, {"type": "state", "state": "listening"})

    async def client_to_gemini() -> None:
        nonlocal last_activity, is_muted
        try:
            while not stop_event.is_set():
                msg = await client_ws.receive()
                if msg.get("type") == "websocket.disconnect":
                    stop_event.set()
                    break

                # Raw binary PCM16 16kHz audio frame (lowest overhead!)
                if msg.get("bytes") is not None:
                    pcm_bytes = msg["bytes"]
                    if not pcm_bytes or is_muted:
                        continue
                    b64 = base64.b64encode(pcm_bytes).decode("ascii")
                    await gemini_ws.send(
                        json.dumps(
                            {
                                "realtimeInput": {
                                    "audio": {
                                        "mimeType": "audio/pcm;rate=16000",
                                        "data": b64,
                                    }
                                }
                            }
                        )
                    )
                    continue

                raw_text = msg.get("text")
                if not raw_text:
                    continue
                try:
                    data = json.loads(raw_text)
                except Exception:
                    continue

                mtype = data.get("type")
                if mtype == "audio" and data.get("data") and not is_muted:
                    await gemini_ws.send(
                        json.dumps(
                            {
                                "realtimeInput": {
                                    "audio": {
                                        "mimeType": "audio/pcm;rate=16000",
                                        "data": data["data"],
                                    }
                                }
                            }
                        )
                    )
                elif mtype == "audio_end":
                    await gemini_ws.send(json.dumps({"realtimeInput": {"audioStreamEnd": True}}))
                elif mtype == "speech_activity":
                    last_activity = time.monotonic()
                elif mtype == "mute":
                    is_muted = bool(data.get("muted", False))
                elif mtype == "text_turn" and data.get("text"):
                    last_activity = time.monotonic()
                    user_txt = str(data["text"]).strip()
                    if user_txt:
                        user_buf.append(user_txt)
                        flush_user_turn()
                        await _safe_send_json(client_ws, {"type": "user_transcript", "text": user_txt, "final": True})
                        await _safe_send_json(client_ws, {"type": "state", "state": "thinking"})
                        await gemini_ws.send(
                            json.dumps(
                                {
                                    "clientContent": {
                                        "turns": [{"role": "user", "parts": [{"text": user_txt}]}],
                                        "turnComplete": True,
                                    }
                                }
                            )
                        )
                elif mtype == "end_call":
                    stop_event.set()
                    break
                elif mtype == "ping":
                    await _safe_send_json(client_ws, {"type": "pong"})
        except WebSocketDisconnect:
            stop_event.set()
        except Exception:
            stop_event.set()

    async def gemini_to_client() -> None:
        nonlocal last_activity
        try:
            async for raw in gemini_ws:
                if stop_event.is_set():
                    break
                msg = json.loads(raw)

                # Tool call (live web search)
                tool_call = msg.get("toolCall")
                if tool_call:
                    last_activity = time.monotonic()
                    await _safe_send_json(client_ws, {"type": "state", "state": "thinking"})
                    fn_responses = []
                    for fc in tool_call.get("functionCalls", []):
                        call_id = fc.get("id", "")
                        fn_name = fc.get("name", "")
                        args = fc.get("args") or {}
                        if fn_name == "web_search":
                            q = str(args.get("query", "")).strip()
                            dt_ctx = get_current_datetime_context(user_timezone)
                            ctx_text, srcs = await perform_web_search(q, current_date_str=dt_ctx["iso_date"])
                            if srcs:
                                pending_sources.extend(srcs)
                                await _safe_send_json(client_ws, {"type": "sources", "sources": srcs})
                            fn_responses.append(
                                {
                                    "id": call_id,
                                    "name": fn_name,
                                    "response": {"result": ctx_text or "No recent web results found."},
                                }
                            )
                    if fn_responses:
                        await gemini_ws.send(json.dumps({"toolResponse": {"functionResponses": fn_responses}}))
                    continue

                sc = msg.get("serverContent")
                if not sc:
                    continue

                # User live transcription
                in_tr = sc.get("inputTranscription")
                if in_tr and in_tr.get("text"):
                    last_activity = time.monotonic()
                    piece = in_tr["text"]
                    user_buf.append(piece)
                    await _safe_send_json(client_ws, {"type": "user_transcript", "text": piece, "final": False})

                # Barge-in interruption from Gemini VAD
                if sc.get("interrupted"):
                    last_activity = time.monotonic()
                    flush_ai_turn()
                    await _safe_send_json(client_ws, {"type": "interrupted"})
                    await _safe_send_json(client_ws, {"type": "state", "state": "listening"})
                    continue

                # Model audio + text parts
                model_turn = sc.get("modelTurn")
                if model_turn:
                    if user_buf:
                        flush_user_turn()
                    for part in model_turn.get("parts", []):
                        inline = part.get("inlineData")
                        if inline and inline.get("data"):
                            last_activity = time.monotonic()
                            await _safe_send_json(
                                client_ws,
                                {
                                    "type": "audio",
                                    "data": inline["data"],
                                    "sampleRate": 24000,
                                },
                            )

                # AI live output transcription
                out_tr = sc.get("outputTranscription")
                if out_tr and out_tr.get("text"):
                    last_activity = time.monotonic()
                    piece = out_tr["text"]
                    ai_buf.append(piece)
                    await _safe_send_json(client_ws, {"type": "ai_transcript", "text": piece, "final": False})

                if sc.get("turnComplete"):
                    last_activity = time.monotonic()
                    flush_user_turn()
                    flush_ai_turn()
                    await _safe_send_json(client_ws, {"type": "turn_complete"})
                    await _safe_send_json(client_ws, {"type": "state", "state": "listening"})
        except Exception:
            stop_event.set()

    async def watchdog() -> None:
        nonlocal warning_sent
        while not stop_event.is_set():
            await asyncio.sleep(1.0)
            now = time.monotonic()
            elapsed = now - started_mono
            idle = now - last_activity
            left = int(max_duration - elapsed)

            if left <= 60 and left > 0 and not warning_sent:
                warning_sent = True
                await _safe_send_json(
                    client_ws,
                    {"type": "warning", "message": f"Voice session ends in {left} seconds.", "seconds_left": left},
                )
            if elapsed >= max_duration:
                await _safe_send_json(
                    client_ws,
                    {"type": "session_limit", "message": "Voice session time limit reached."},
                )
                stop_event.set()
                break
            if idle >= VOICE_IDLE_TIMEOUT_SECONDS:
                await _safe_send_json(
                    client_ws,
                    {"type": "idle_timeout", "message": "Call ended after 60 seconds of silence."},
                )
                stop_event.set()
                break

    tasks = [
        asyncio.create_task(client_to_gemini()),
        asyncio.create_task(gemini_to_client()),
        asyncio.create_task(watchdog()),
    ]
    try:
        await stop_event.wait()
    finally:
        for t in tasks:
            t.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        try:
            await gemini_ws.close()
        except Exception:
            pass
        flush_user_turn()
        flush_ai_turn()
        duration = int(max(0, round(time.monotonic() - started_mono)))
        record_voice_usage(
            user_id=user.id,
            duration_seconds=duration,
            voice_id=voice_id,
            language=language,
            conversation_id=conv_id,
            started_at=started_at,
            ended_at=datetime.now(timezone.utc),
        )
        await _safe_send_json(
            client_ws,
            {
                "type": "session_ended",
                "duration_seconds": duration,
                "conversation_id": conv_id,
                "remaining_seconds": None if is_unlimited else max(0, daily_limit_sec - (used_today + duration)),
            },
        )
        try:
            await client_ws.close()
        except Exception:
            pass
