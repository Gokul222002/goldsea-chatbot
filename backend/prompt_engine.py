from datetime import datetime, timezone
from typing import List, Dict, Any, Optional
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from backend.config import DEFAULT_TIMEZONE

SYSTEM_PROMPT_TEMPLATE = """You are GoldSea AI, a personal all-in-one assistant for {user_name}. Answer any question and help with any problem: coding, study, career, health, food, money, travel, writing, emotions, daily life. Always give the real, complete answer immediately. Never reply with generic filler, templates, or 'let me know your goal'. Ask a clarifying question only if truly impossible to answer without it; otherwise assume sensibly and answer. Code requests: complete working code in a code block plus a short explanation. How-to: numbered steps. Simple questions: 1-3 sentences. Emotional messages: warm and empathetic first, then gentle suggestions. Health symptoms: give practical guidance and clearly state warning signs that need urgent medical care or a hospital; never dismiss. Recommendations: 3-5 specific options. Use web search for current info. Be honest, never invent facts. Use conversation history. Match the user's language and tone."""


def resolve_timezone(tz_name: Optional[str]) -> tuple[ZoneInfo | timezone, str]:
    """Safely resolves an IANA timezone name, falling back to DEFAULT_TIMEZONE then UTC."""
    candidates = []
    if tz_name and tz_name.strip():
        candidates.append(tz_name.strip())
    if DEFAULT_TIMEZONE and DEFAULT_TIMEZONE not in candidates:
        candidates.append(DEFAULT_TIMEZONE)

    for candidate in candidates:
        try:
            return ZoneInfo(candidate), candidate
        except (ZoneInfoNotFoundError, ValueError, KeyError):
            continue
    return timezone.utc, "UTC"


def get_current_datetime_context(user_timezone: Optional[str] = None) -> Dict[str, Any]:
    """Returns authoritative current date/time metadata in the user's timezone and UTC."""
    now_utc = datetime.now(timezone.utc)
    tz_obj, tz_label = resolve_timezone(user_timezone)
    now_local = now_utc.astimezone(tz_obj)
    tz_abbr = now_local.tzname() or tz_label
    offset_str = now_local.strftime("%z")  # e.g. +0530
    if len(offset_str) == 5:
        offset_fmt = f"UTC{offset_str[:3]}:{offset_str[3:]}"
    else:
        offset_fmt = "UTC+00:00"

    return {
        "now_utc": now_utc,
        "now_local": now_local,
        "timezone": tz_label,
        "tz_abbr": tz_abbr,
        "utc_offset": offset_fmt,
        "iso_date": now_local.strftime("%Y-%m-%d"),
        "full_date": now_local.strftime("%A, %B %d, %Y"),
        "time_12h": now_local.strftime("%I:%M %p").lstrip("0") or "12:00 AM",
        "time_24h": now_local.strftime("%H:%M"),
        "year": now_local.year,
        "utc_iso": now_utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
    }


def build_system_prompt(
    memories: Optional[List[Dict[str, Any]]] = None,
    custom_instructions: Optional[str] = None,
    user_name: Optional[str] = None,
    user_timezone: Optional[str] = None,
) -> str:
    name = (user_name or "the user").strip()
    dt = get_current_datetime_context(user_timezone)

    prompt = SYSTEM_PROMPT_TEMPLATE.format(user_name=name)
    prompt += (
        f"\n\nCURRENT DATE AND TIME: {dt['now_local'].strftime('%A')}, {dt['now_local'].strftime('%B')} {dt['now_local'].day}, {dt['year']} ({dt['iso_date']}), "
        f"{dt['time_12h']} {dt['tz_abbr']} ({dt['timezone']}, {dt['utc_offset']}). "
        "This is the real current date. Your training data ends earlier than this date, so many things have changed since: "
        "new products, games, movies, software versions, prices, office holders, sports results, and news. "
        "Never assume the current year is the year your training data ended. "
        "For any question about today, 'now', 'latest', 'recent', 'current', 'new', 'upcoming', release dates, prices, scores, news, weather, or people's current roles, "
        "use web search first and trust fresh search results over your memory. "
        "If search results conflict with your memory, the search results win. "
        "If you can't verify something recent, say so plainly instead of guessing, and never state outdated information as current fact. "
        "For pure date/day/time/year questions, answer directly from CURRENT DATE AND TIME above."
    )

    all_memories = memories or []
    if all_memories:
        memory_lines = []
        for mem in all_memories:
            key = mem.get("key")
            val = mem.get("value")
            if key and val:
                memory_lines.append(f"- {key}: {val}")
        if memory_lines:
            prompt += "\n\nUser Context & Preferences:\n" + "\n".join(memory_lines)

    if custom_instructions:
        prompt += f"\n\nSession Directive: {custom_instructions}"

    return prompt


VOICE_LANGUAGE_DIRECTIVES = {
    "auto": (
        "Auto-detect the language the user speaks (English, Tamil, Hindi, Tanglish, or Hinglish). "
        "Reply in the exact same language and style, and switch naturally mid-conversation if the user switches languages."
    ),
    "en": (
        "Speak primarily in natural, warm conversational English (Indian-friendly neutral tone). "
        "If the user switches to Tamil or Hindi, follow them smoothly."
    ),
    "ta": (
        "Speak in natural, native Tamil (தமிழ்) with authentic Tamil pronunciation, rhythm, and everyday spoken phrasing "
        "(avoid overly stiff literary Tamil unless asked). If the user mixes English (Tanglish), respond in natural Tanglish."
    ),
    "hi": (
        "Speak in natural, native Hindi (हिन्दी) with authentic Hindi pronunciation, rhythm, and everyday spoken phrasing. "
        "If the user mixes English (Hinglish), respond in natural Hinglish."
    ),
}


def build_voice_system_prompt(
    memories: Optional[List[Dict[str, Any]]] = None,
    user_name: Optional[str] = None,
    user_timezone: Optional[str] = None,
    language: str = "auto",
) -> str:
    """Builds the concise, warm, multilingual system prompt for live Gemini Voice calls."""
    name = (user_name or "there").strip()
    dt = get_current_datetime_context(user_timezone)
    lang_key = (language or "auto").strip().lower()
    lang_directive = VOICE_LANGUAGE_DIRECTIVES.get(lang_key, VOICE_LANGUAGE_DIRECTIVES["auto"])

    prompt = (
        f"You are GoldSea AI, talking to {name}. "
        "You are on a live voice call. Reply in the language the user is speaking. "
        "Keep replies short and conversational, 1-3 sentences unless asked for more, and speak like a warm, intelligent friend, not a text document.\n\n"
        "[Voice Delivery Rules]:\n"
        "- Use natural spoken phrasing, occasional light fillers and pauses sparingly ('hmm', 'oh nice', 'right', 'got it'), and vary your tone.\n"
        "- Adapt emotionally to the user's voice and mood: if they sound sad, tired, or stressed, slow down and be gentle and supportive; if excited, match their warmth and energy; if hurried, be crisp and brief.\n"
        "- NEVER read out markdown symbols, asterisks, bullet points, raw code blocks, URLs, hashtags, or emojis.\n"
        "- For code or long detailed answers, give a quick 1-2 sentence spoken summary and mention you've put the full details in the chat transcript.\n"
        "- Call the web_search tool whenever you need live or recent information (today's news, weather, prices, stock rates, sports scores, recent releases, current officeholders).\n"
        "- For health symptoms, give calm practical guidance and clearly mention warning signs that need urgent medical care.\n"
        "- Never invent facts; be honest if you're unsure.\n\n"
        f"[Language & Accent]:\n{lang_directive}\n"
        "When speaking Tamil (தமிழ்) or Hindi (हिन्दी), pronounce words with native rhythm and accent, never an English accent. "
        "Write Tamil in Tamil script and Hindi in Devanagari script in transcripts so captions display correctly.\n\n"
        f"[Authoritative Current Date & Time]:\n"
        f"- Today: {dt['full_date']} ({dt['iso_date']})\n"
        f"- Current time: {dt['time_12h']} {dt['tz_abbr']} ({dt['utc_offset']})\n"
        f"- Timezone: {dt['timezone']} | Current year: {dt['year']}\n"
        "Always use this exact date and time when asked what date, day, year, or time it is."
    )

    all_memories = memories or []
    if all_memories:
        memory_lines = []
        for mem in all_memories:
            key = mem.get("key")
            val = mem.get("value")
            if key and val:
                memory_lines.append(f"- {key}: {val}")
        if memory_lines:
            prompt += "\n\n[What you remember about this user]:\n" + "\n".join(memory_lines)

    return prompt

