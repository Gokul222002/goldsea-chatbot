import re
from typing import List, Dict, Any, Optional
from backend.database import save_memory, get_all_memories
from backend.security import contains_sensitive_data

# (compiled_regex, key_prefix, category)
MEMORY_EXTRACTION_RULES = [
    # Name patterns: strictly capitalized name so phrases like "call me back" never match
    (re.compile(r"(?i:\b(?:my name is|call me)\s+)([A-Z][a-zA-Z]{1,20}(?:\s+[A-Z][a-zA-Z]{1,20})?)\b"), "user_name", "profile"),
    # Direct preference statements
    (re.compile(r"(?:i prefer|my preference is)\s+([^.,;\n]{3,80})", re.I), "preference", "preference"),
    (re.compile(r"(?:i always want|always give me|please always)\s+([^.,;\n]{3,80})", re.I), "formatting_rule", "preference"),
    # Tone & style preferences
    (re.compile(r"(?:keep replies short|i like short answers|be concise|concise replies only)", re.I), "reply_length", "concise"),
    (re.compile(r"(?:i code in|my main programming language is|favorite language is)\s+([a-zA-Z#+]{1,20})", re.I), "preferred_language", "preference"),
    (re.compile(r"(?:i work as a?|my job is a?)\s+([a-zA-Z\s]{3,40})", re.I), "profession", "profile"),
]

BLOCKED_NAME_WORDS = {"back", "later", "soon", "tomorrow", "today", "now", "here", "there", "maybe", "okay", "ok", "yes", "no", "not"}


def extract_and_save_memories(message: str, user_id: Optional[str] = None) -> List[Dict[str, str]]:
    if not user_id:
        return []

    # Filter out sensitive credentials, payment cards, SSNs
    if contains_sensitive_data(message):
        return []

    saved = []
    text = message.strip()

    for pattern, key_prefix, category in MEMORY_EXTRACTION_RULES:
        match = pattern.search(text)
        if match:
            if category == "concise":
                key = "reply_style"
                val = "concise and direct"
            elif match.groups():
                captured = match.group(1).strip()
                # Clean captured value
                captured = re.sub(r"^(to|that)\s+", "", captured, flags=re.I)
                if key_prefix == "user_name" and captured.lower() in BLOCKED_NAME_WORDS:
                    continue
                if contains_sensitive_data(captured):
                    continue
                key = key_prefix
                if key == "preference":
                    key = f"pref_{captured[:20].lower().replace(' ', '_')}"
                val = captured
            else:
                continue

            save_memory(user_id=user_id, key=key, value=val, category=category)
            saved.append({"key": key, "value": val, "category": category})

    return saved
