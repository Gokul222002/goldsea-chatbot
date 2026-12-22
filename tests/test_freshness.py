import asyncio
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient

from backend.main import app
from backend.prompt_engine import build_system_prompt, get_current_datetime_context
from backend.search_tool import is_pure_datetime_query, should_trigger_search, is_news_query, perform_web_search
from backend.llm_service import _extract_gemini_text, _build_gemini_candidate_models, generate_chat_response
from backend.memory_engine import extract_and_save_memories
from backend.database import get_all_memories, clear_all_memories, create_user, delete_user_account
from backend.security import hash_password, clear_rate_limits
import uuid


def test_health_includes_server_time_utc():
    client = TestClient(app)
    res = client.get("/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "healthy"
    assert "server_time_utc" in data
    parsed = datetime.strptime(data["server_time_utc"], "%Y-%m-%dT%H:%M:%SZ")
    assert parsed.year >= 2026


def test_system_prompt_injects_live_datetime_and_timezone():
    dt_ist = get_current_datetime_context("Asia/Kolkata")
    assert dt_ist["timezone"] == "Asia/Kolkata"
    assert "UTC+05:30" in dt_ist["utc_offset"]

    prompt_ist = build_system_prompt(user_name="Gokul", user_timezone="Asia/Kolkata")
    assert dt_ist["full_date"] in prompt_ist
    assert dt_ist["iso_date"] in prompt_ist
    assert "Asia/Kolkata" in prompt_ist
    assert "Authoritative Current Date & Time" in prompt_ist

    # Invalid timezone must safely fall back to UTC without crashing
    dt_bad = get_current_datetime_context("Invalid/Zone_XYZ")
    assert dt_bad["timezone"] == "UTC"


def test_search_trigger_and_datetime_exclusion():
    # Pure local clock/date questions should NOT trigger web search
    for q in [
        "what date is today?",
        "What is today's date",
        "what day is it today?",
        "What time is it right now?",
        "what year is it?",
        "tell me today's date please",
        "What date and day is today, and what time is it?",
    ]:
        assert is_pure_datetime_query(q), f"Expected pure datetime query: {q}"
        assert not should_trigger_search(q), f"Should not search for pure datetime query: {q}"

    # Freshness, news, weather, markets, future years SHOULD trigger search
    for q in [
        "latest world news today",
        "what is the weather in Chennai today?",
        "Bitcoin price right now",
        "USD to INR exchange rate",
        "who won the IPL match yesterday?",
        "who is the current CEO of OpenAI?",
        "upcoming tech events in 2028",
        "Python latest version release notes",
    ]:
        assert should_trigger_search(q), f"Expected web search trigger for: {q}"

    assert is_news_query("latest world news today")
    assert is_news_query("who won the match yesterday")


def test_extract_gemini_text_skips_thought_parts():
    payload = {
        "candidates": [
            {
                "content": {
                    "parts": [
                        {"text": "internal reasoning...", "thought": True},
                        {"text": "Tuesday, December 22, 2026."},
                    ]
                }
            }
        ]
    }
    assert _extract_gemini_text(payload) == "Tuesday, December 22, 2026."

    models = _build_gemini_candidate_models()
    assert len(models) == len(set(models))
    assert "gemini-flash-lite-latest" in models


def test_memory_engine_ignores_lowercase_false_names():
    email = f"mem_guard_{uuid.uuid4().hex[:6]}@example.com"
    user = create_user(email=email, password_hash=hash_password("SecurePass123!"), name="Tester", email_verified=True)
    try:
        assert extract_and_save_memories("please call me back tomorrow", user_id=user.id) == []
        assert extract_and_save_memories("call me later when done", user_id=user.id) == []
        assert extract_and_save_memories("my name is cool", user_id=user.id) == []

        saved = extract_and_save_memories("My name is Aarav and I prefer concise replies", user_id=user.id)
        assert any(m["key"] == "user_name" and m["value"] == "Aarav" for m in saved)
    finally:
        clear_all_memories(user.id)
        delete_user_account(user.id)


def test_live_ddgs_search_returns_fresh_results():
    context, sources = asyncio.run(perform_web_search("latest world news today", max_results=4))
    assert len(sources) > 0, "Live ddgs search returned no sources"
    assert all(s["url"].startswith(("http://", "https://")) for s in sources)
    assert "Grounded Live Web Search Findings" in context


def test_live_llm_answers_exact_today_date():
    expected = datetime.now(timezone.utc).astimezone(ZoneInfo("Asia/Kolkata"))
    res = asyncio.run(
        generate_chat_response(
            query="What is today's exact date and day of the week?",
            user_name="Gokul",
            enable_search=True,
            user_timezone="Asia/Kolkata",
        )
    )
    assert not res["error"], f"LLM failed: {res['text']}"
    text = res["text"]
    assert str(expected.year) in text, f"Missing year {expected.year} in: {text}"
    assert expected.strftime("%B") in text or expected.strftime("%b") in text, f"Missing month in: {text}"
    assert str(expected.day) in text, f"Missing day {expected.day} in: {text}"
    assert expected.strftime("%A") in text, f"Missing weekday {expected.strftime('%A')} in: {text}"
    # Pure date query should not waste bandwidth on web sources
    assert res["sources"] == []
