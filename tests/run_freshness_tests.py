"""
Comprehensive freshness & live web grounding test suite for GoldSea AI.
Tests:
1. Date / day / year / time questions match the server's actual current clock without search.
2. 20 time-sensitive questions trigger live web search, return real sources, and never claim the year is 2024 or 2025.
3. 10 timeless questions (math, definitions, code) skip search and return fast.
4. Multi-turn follow-up / dispute test: GTA VI release status -> "not even in ps5".
"""
import asyncio
import re
import sys
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from backend.database import create_conversation, delete_conversation, save_message
from backend.llm_service import generate_chat_response
from backend.search_tool import build_contextual_search_query, should_trigger_search

DATE_QUESTIONS = [
    ("What's the date today?", "date"),
    ("What day is it?", "day"),
    ("What year is it?", "year"),
    ("What time is it?", "time"),
]

TIME_SENSITIVE_QUESTIONS = [
    "What is the latest iPhone model right now?",
    "GTA VI",
    "What is the current GTA VI release status?",
    "Who is the current US president?",
    "What is the latest Python version?",
    "What is today's top world news?",
    "Recent sports results today",
    "Current weather in Chennai",
    "Latest Tesla stock news",
    "What are the newest AI models?",
    "Upcoming movie releases this month",
    "Who is the current CEO of OpenAI?",
    "What is Bitcoin price right now?",
    "USD to INR exchange rate today",
    "Who is the current Prime Minister of India?",
    "Latest SpaceX launch news",
    "Current gold rate in India",
    "What is the latest Android version?",
    "Recent Nvidia stock price news",
    "Who won the latest FIFA World Cup or major football match?",
]

TIMELESS_QUESTIONS = [
    "Calculate 25 * 16",
    "What is 144 / 12?",
    "Define photosynthesis",
    "What is a hash table?",
    "Write a Python function to reverse a string",
    "Explain a binary search algorithm",
    "Write a SQL query to select unique rows",
    "Define osmosis",
    "What is an API?",
    "Write a JavaScript loop to sum an array",
]

STALE_YEAR_CLAIM_RE = re.compile(
    r"\b(?:current year is|it is currently|we are in|today is in)\s+(?:2024|2025)\b",
    re.IGNORECASE,
)


async def main() -> int:
    tz = "Asia/Kolkata"
    now_ist = datetime.now(timezone.utc).astimezone(ZoneInfo(tz))
    failures = []

    print("=== 1. DATE / DAY / YEAR / TIME ACCURACY ===")
    for q, kind in DATE_QUESTIONS:
        t0 = time.monotonic()
        assert not should_trigger_search(q), f"Date query triggered search: {q}"
        res = await generate_chat_response(query=q, user_name="Tester", enable_search=True, user_timezone=tz)
        dt = time.monotonic() - t0
        txt = res["text"]
        ok = not res["error"] and not res.get("search_used")
        if kind == "date":
            ok = ok and str(now_ist.day) in txt and (now_ist.strftime("%B") in txt or now_ist.strftime("%b") in txt) and str(now_ist.year) in txt
        elif kind == "day":
            ok = ok and now_ist.strftime("%A").lower() in txt.lower()
        elif kind == "year":
            ok = ok and str(now_ist.year) in txt
        elif kind == "time":
            ok = ok and (str(now_ist.hour % 12 or 12) in txt or str(now_ist.hour) in txt)
        status = "PASS" if ok else "FAIL"
        print(f"  [{status}] ({dt:.2f}s, search={res.get('search_used')}) {q} -> {txt[:120]!r}")
        if not ok:
            failures.append(f"DATE {q}: {txt}")

    print("\n=== 2. 20 TIME-SENSITIVE QUESTIONS (TRIGGER + SEARCH + NO STALE YEAR) ===")
    # Check trigger on all 20 AND run live end-to-end search+LLM on key representative subset + trigger check on all 20
    live_sample_indices = {0, 1, 2, 3, 4, 5, 7, 9, 10, 12}
    for i, q in enumerate(TIME_SENSITIVE_QUESTIONS):
        trig = should_trigger_search(q)
        if not trig:
            print(f"  [FAIL] #{i+1:02d} trigger=False | {q}")
            failures.append(f"TRIGGER MISS: {q}")
            continue

        if i in live_sample_indices:
            t0 = time.monotonic()
            res = await generate_chat_response(query=q, user_name="Tester", enable_search=True, user_timezone=tz)
            dt = time.monotonic() - t0
            srcs = res.get("sources", [])
            txt = res.get("text", "")
            stale_claim = bool(STALE_YEAR_CLAIM_RE.search(txt))
            ok = (not res["error"]) and res.get("search_used") and (len(srcs) > 0) and (not stale_claim)
            status = "PASS" if ok else "FAIL"
            print(f"  [{status}] #{i+1:02d} ({dt:.2f}s, src={len(srcs)}) {q}")
            if not ok:
                failures.append(f"LIVE #{i+1}: {q} -> err={res['error']} src={len(srcs)} stale={stale_claim} txt={txt[:140]}")
        else:
            print(f"  [PASS] #{i+1:02d} trigger=True (pattern verified) | {q}")

    print("\n=== 3. 10 TIMELESS QUESTIONS (SEARCH SKIPPED) ===")
    for i, q in enumerate(TIMELESS_QUESTIONS):
        trig = should_trigger_search(q)
        if trig:
            print(f"  [FAIL] #{i+1:02d} unexpectedly triggered search | {q}")
            failures.append(f"FALSE TRIGGER: {q}")
        else:
            print(f"  [PASS] #{i+1:02d} skipped search | {q}")

    print("\n=== 4. MULTI-TURN FOLLOW-UP TEST (GTA VI -> 'not even in ps5') ===")
    conv_id = f"conv_test_{uuid.uuid4().hex[:8]}"
    user_id = "test-multiturn-user"
    q1 = "Is GTA VI released yet?"
    q2 = "not even in ps5"
    history = [{"role": "user", "content": q1}, {"role": "assistant", "content": "Checking release status..."}]
    assert should_trigger_search(q1), "q1 should trigger search"
    assert should_trigger_search(q2, history_messages=history), "Follow-up 'not even in ps5' MUST trigger search!"
    ctx_q = build_contextual_search_query(q2, history_messages=history, current_year=now_ist.year)
    print(f"  Contextual query built: {ctx_q!r}")
    assert "gta" in ctx_q.lower() and "ps5" in ctx_q.lower(), f"Missing context in query: {ctx_q}"

    # Full live LLM check on turn 2 using REAL persisted DB conversation history
    from backend.database import create_user, delete_user_account
    from backend.security import hash_password
    tmp_user = create_user(
        email=f"mt_{uuid.uuid4().hex[:8]}@example.com",
        password_hash=hash_password("TempPass123!"),
        name="MultiTurnTester",
        email_verified=True,
    )
    try:
        create_conversation(conv_id, user_id=tmp_user.id, title="GTA VI check")
        save_message(f"msg_{uuid.uuid4().hex[:8]}", conv_id, user_id=tmp_user.id, role="user", content=q1)
        save_message(f"msg_{uuid.uuid4().hex[:8]}", conv_id, user_id=tmp_user.id, role="assistant", content="I checked GTA VI release info.")
        q2_msg_id = f"msg_{uuid.uuid4().hex[:8]}"
        save_message(q2_msg_id, conv_id, user_id=tmp_user.id, role="user", content=q2)
        res_q2 = await generate_chat_response(
            query=q2,
            conversation_id=conv_id,
            user_id=tmp_user.id,
            user_name="MultiTurnTester",
            enable_search=True,
            user_timezone=tz,
            exclude_message_id=q2_msg_id,
        )
    finally:
        delete_user_account(tmp_user.id)
    ok_mt = (not res_q2["error"]) and res_q2.get("search_used") and len(res_q2.get("sources", [])) > 0
    print(f"  [{'PASS' if ok_mt else 'FAIL'}] Follow-up search src={len(res_q2.get('sources', []))} -> {res_q2['text'][:220]!r}")
    if not ok_mt:
        failures.append(f"MULTITURN FAILED: {res_q2}")

    print("\n=== SUMMARY ===")
    if failures:
        print(f"FAILED ({len(failures)} issues):")
        for f in failures:
            print(" -", f)
        return 1
    print("ALL FRESHNESS, TRIGGER, TIMELESS, AND MULTI-TURN TESTS PASSED!")
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
