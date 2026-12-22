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
        f"\n\n[Authoritative Current Date & Time]:\n"
        f"- Today's date: {dt['full_date']} ({dt['iso_date']})\n"
        f"- Current time: {dt['time_12h']} {dt['tz_abbr']} ({dt['utc_offset']}, 24h: {dt['time_24h']})\n"
        f"- Timezone: {dt['timezone']} | UTC: {dt['utc_iso']}\n"
        f"- Current year: {dt['year']}\n"
        f"Always trust this exact date and time for questions about today, tomorrow, yesterday, day of the week, current month/year, current time, or age/deadline calculations. Never claim you do not know today's date."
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
