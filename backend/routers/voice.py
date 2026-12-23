import re
import uuid
from typing import Optional
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, Response, UploadFile, WebSocket, status
from fastapi.responses import Response as RawResponse

from backend.config import (
    GEMINI_API_KEY,
    GEMINI_LIVE_MODEL,
    GROQ_API_KEY,
    OPENAI_API_KEY,
    OPENROUTER_API_KEY,
    VOICE_CATALOG,
    VOICE_IDLE_TIMEOUT_SECONDS,
    VOICE_LANGUAGES,
    VOICE_MAX_SESSION_SECONDS,
    VOICE_MINUTES_PER_DAY,
)
from backend.database import (
    User,
    create_conversation,
    get_conversation,
    get_session_and_user,
    get_user_by_id,
    get_user_voice_settings,
    get_user_voice_usage_today_seconds,
    save_message,
    save_user_voice_settings,
)
from backend.dependencies import get_current_user
from backend.llm_service import generate_chat_response, transcribe_audio
from backend.models import VoiceSessionRequest, VoiceSettingsUpdateRequest
from backend.security import (
    SESSION_COOKIE_NAME,
    check_rate_limit,
    hash_session_token,
    verify_csrf,
)
from backend.voice_service import (
    VALID_LANGUAGE_IDS,
    VALID_VOICE_IDS,
    consume_voice_ticket,
    issue_voice_ticket,
    run_voice_proxy_session,
    synthesize_voice_sample,
)

router = APIRouter(prefix="/api/voice", tags=["Voice"])


def _usage_summary(user_id: str) -> dict:
    used_seconds = get_user_voice_usage_today_seconds(user_id)
    if VOICE_MINUTES_PER_DAY <= 0:
        return {
            "unlimited": True,
            "minutes_per_day": 0,
            "used_seconds_today": used_seconds,
            "remaining_seconds_today": None,
            "max_session_seconds": VOICE_MAX_SESSION_SECONDS,
            "idle_timeout_seconds": VOICE_IDLE_TIMEOUT_SECONDS,
        }
    limit_seconds = VOICE_MINUTES_PER_DAY * 60
    remaining_seconds = max(0, limit_seconds - used_seconds)
    return {
        "unlimited": False,
        "minutes_per_day": VOICE_MINUTES_PER_DAY,
        "used_seconds_today": used_seconds,
        "remaining_seconds_today": remaining_seconds,
        "max_session_seconds": VOICE_MAX_SESSION_SECONDS,
        "idle_timeout_seconds": VOICE_IDLE_TIMEOUT_SECONDS,
    }


def _has_any_fallback_llm() -> bool:
    return bool(GEMINI_API_KEY or GROQ_API_KEY or OPENAI_API_KEY or OPENROUTER_API_KEY)


def _strip_for_speech(text: str) -> str:
    """Cleans markdown, code fences, URLs, and symbols so fallback TTS sounds natural."""
    if not text:
        return ""
    s = re.sub(r"```[\s\S]*?```", " I put the code in your chat history. ", text)
    s = re.sub(r"`([^`]+)`", r"\1", s)
    s = re.sub(r"\[([^\]]+)\]\([^\)]+\)", r"\1", s)
    s = re.sub(r"https?://\S+", "", s)
    s = re.sub(r"[#*_~>|]+", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


@router.get("/config")
async def get_voice_config(current_user: User = Depends(get_current_user)):
    """Returns curated voices, supported languages, saved user preferences, and remaining daily quota."""
    prefs = get_user_voice_settings(current_user.id)
    has_live = bool(GEMINI_API_KEY)
    has_fallback = _has_any_fallback_llm()
    return {
        "enabled": has_live or has_fallback,
        "fallback_enabled": has_fallback,
        "mode": "gemini_live" if has_live else "fallback",
        "model": GEMINI_LIVE_MODEL,
        "voices": VOICE_CATALOG,
        "languages": VOICE_LANGUAGES,
        "settings": prefs,
        "limits": _usage_summary(current_user.id),
    }


@router.put("/settings")
async def update_voice_settings(
    req: VoiceSettingsUpdateRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
):
    """Persists the user's selected voice, language, and captions preference."""
    verify_csrf(request)
    if req.voice_id is not None and req.voice_id not in VALID_VOICE_IDS:
        raise HTTPException(status_code=400, detail="Invalid voice selection.")
    if req.language is not None and req.language not in VALID_LANGUAGE_IDS:
        raise HTTPException(status_code=400, detail="Invalid language selection.")

    updated = save_user_voice_settings(
        user_id=current_user.id,
        voice_id=req.voice_id,
        language=req.language,
        captions_enabled=req.captions_enabled,
    )
    return {"success": True, "settings": updated}


@router.get("/usage")
async def get_voice_usage(current_user: User = Depends(get_current_user)):
    return _usage_summary(current_user.id)


@router.get("/sample")
async def get_voice_sample(
    voice_id: str = Query("Kore"),
    language: str = Query("en"),
    current_user: User = Depends(get_current_user),
):
    """Returns a cached 24kHz WAV preview clip for the requested voice and language."""
    if voice_id not in VALID_VOICE_IDS:
        raise HTTPException(status_code=400, detail="Unknown voice_id.")
    lang = language if language in VALID_LANGUAGE_IDS else "en"

    allowed, retry_after = check_rate_limit(f"voice_sample:{current_user.id}", max_requests=30, window_seconds=300)
    if not allowed:
        raise HTTPException(status_code=429, detail=f"Too many sample requests. Wait {retry_after}s.")

    wav_bytes, err = await synthesize_voice_sample(voice_id, lang)
    if err or not wav_bytes:
        raise HTTPException(status_code=503, detail=err or "Voice sample unavailable.")

    return RawResponse(
        content=wav_bytes,
        media_type="audio/wav",
        headers={"Cache-Control": "private, max-age=86400"},
    )


@router.post("/session")
async def create_voice_session(
    req: VoiceSessionRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
):
    """
    Issues a short-lived, single-use signed ticket for opening the authenticated live voice WebSocket.
    Never exposes GEMINI_API_KEY to the browser.
    """
    verify_csrf(request)

    if not GEMINI_API_KEY:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Live voice is not configured yet (missing GEMINI_API_KEY).",
        )

    allowed, retry_after = check_rate_limit(f"voice_session:{current_user.id}", max_requests=20, window_seconds=3600)
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many voice sessions started. Please try again in {retry_after // 60 + 1} minute(s).",
        )

    usage = _usage_summary(current_user.id)
    if not usage.get("unlimited") and (usage["remaining_seconds_today"] or 0) <= 0:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Daily voice limit ({VOICE_MINUTES_PER_DAY} minutes) reached.",
        )

    prefs = get_user_voice_settings(current_user.id)
    voice_id = req.voice_id if (req.voice_id in VALID_VOICE_IDS) else prefs["voice_id"]
    language = req.language if (req.language in VALID_LANGUAGE_IDS) else prefs["language"]

    # Ensure conversation belongs to user (or create a fresh one)
    conv_id = req.conversation_id
    if conv_id:
        existing = get_conversation(conv_id, user_id=current_user.id)
        if not existing:
            conv_id = f"conv_{uuid.uuid4().hex[:12]}"
            create_conversation(conv_id, user_id=current_user.id, title="Voice Call")
    else:
        conv_id = f"conv_{uuid.uuid4().hex[:12]}"
        create_conversation(conv_id, user_id=current_user.id, title="Voice Call")

    ticket = issue_voice_ticket(
        user_id=current_user.id,
        voice_id=voice_id,
        language=language,
        conversation_id=conv_id,
        user_timezone=req.user_timezone or "UTC",
    )

    return {
        "ticket": ticket,
        "ws_path": "/api/voice/ws",
        "conversation_id": conv_id,
        "voice_id": voice_id,
        "language": language,
        "limits": usage,
    }


@router.post("/fallback-turn")
async def voice_fallback_turn(
    request: Request,
    text: Optional[str] = Form(default=None),
    conversation_id: Optional[str] = Form(default=None),
    language: Optional[str] = Form(default="auto"),
    user_timezone: Optional[str] = Form(default="UTC"),
    audio: Optional[UploadFile] = File(default=None),
    current_user: User = Depends(get_current_user),
):
    """
    Backup voice pipeline: STT (Gemini/Groq Whisper/OpenAI) -> LLM failover chain
    (Gemini -> Groq -> OpenAI -> OpenRouter) -> clean spoken reply text for client TTS.
    Used automatically whenever Gemini Live WebSocket hits quota/errors or is unavailable.
    """
    verify_csrf(request)
    if not _has_any_fallback_llm():
        raise HTTPException(status_code=503, detail="No AI provider keys configured for voice fallback.")

    user_text = (text or "").strip()
    if not user_text and audio is not None:
        audio_bytes = await audio.read()
        if len(audio_bytes) > 500:
            transcript, t_err = await transcribe_audio(audio_bytes, mime_type=audio.content_type or "audio/webm")
            if transcript:
                user_text = transcript.strip()
            elif t_err:
                raise HTTPException(status_code=502, detail=t_err)

    if not user_text:
        return {"user_text": "", "ai_text": "", "speech_text": "", "conversation_id": conversation_id, "mode": "fallback"}

    conv_id = conversation_id
    if not conv_id or not get_conversation(conv_id, user_id=current_user.id):
        conv_id = f"conv_{uuid.uuid4().hex[:12]}"
        create_conversation(conv_id, user_id=current_user.id, title="Voice Call")

    lang_instruction = {
        "en": "Reply in natural spoken English.",
        "ta": "Reply in natural spoken Tamil (தமிழ்) using simple conversational phrasing.",
        "hi": "Reply in natural spoken Hindi (हिन्दी) using simple conversational phrasing.",
        "auto": "Reply in the exact same language the user just spoke (English, Tamil, Hindi, Tanglish, or Hinglish).",
    }.get(language or "auto", "Reply in the same language the user spoke.")

    voice_instruction = (
        "You are on a live voice call (backup mode). Keep your reply short and conversational "
        "(1 to 3 sentences), warm and friendly. Never output markdown bullets, asterisks, emojis, "
        f"or raw URLs. {lang_instruction}"
    )

    save_message(
        msg_id=f"msg_{uuid.uuid4().hex[:10]}",
        conv_id=conv_id,
        user_id=current_user.id,
        role="user",
        content=user_text,
    )

    res = await generate_chat_response(
        query=user_text,
        conversation_id=conv_id,
        user_id=current_user.id,
        user_name=current_user.name,
        custom_instruction=voice_instruction,
        enable_search=True,
        user_timezone=user_timezone or "UTC",
    )
    ai_text = (res.get("text") or "").strip()
    if ai_text and not res.get("error"):
        save_message(
            msg_id=f"msg_{uuid.uuid4().hex[:10]}",
            conv_id=conv_id,
            user_id=current_user.id,
            role="assistant",
            content=ai_text,
            sources=res.get("sources") or [],
        )

    return {
        "user_text": user_text,
        "ai_text": ai_text,
        "speech_text": _strip_for_speech(ai_text),
        "conversation_id": conv_id,
        "sources": res.get("sources") or [],
        "mode": "fallback",
        "error": bool(res.get("error")),
    }


@router.websocket("/ws")
async def voice_websocket_endpoint(websocket: WebSocket, ticket: str = Query("")):
    """Authenticated bidirectional WebSocket proxy to Gemini Live API."""
    ticket_data = consume_voice_ticket(ticket)
    if not ticket_data:
        await websocket.close(code=1008)
        return

    user_id = ticket_data.get("uid", "")
    # If the browser sent a session cookie, verify it matches the ticket owner
    cookie_token = websocket.cookies.get(SESSION_COOKIE_NAME)
    if cookie_token:
        res = get_session_and_user(hash_session_token(cookie_token))
        if not res or res[1].id != user_id:
            await websocket.close(code=1008)
            return

    user = get_user_by_id(user_id)
    if not user or not user.email_verified:
        await websocket.close(code=1008)
        return

    await websocket.accept()
    await run_voice_proxy_session(websocket, user, ticket_data)
