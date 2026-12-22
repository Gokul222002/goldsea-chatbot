import re
import asyncio
from datetime import datetime, timezone
from typing import List, Dict, Any, Tuple, Optional

try:
    from ddgs import DDGS
except ImportError:  # pragma: no cover - fallback for legacy environments
    from duckduckgo_search import DDGS  # type: ignore

import httpx

# Pure clock/calendar queries should be answered directly from the authoritative system clock
PURE_DATETIME_SUBJECT = re.compile(
    r"\b(date|day|weekday|time|month|year)\b",
    re.IGNORECASE,
)
PURE_DATETIME_NOISE = re.compile(
    r"\b(news|headline|headlines|weather|temperature|forecast|rain|stock|price|cost|rate|score|match|movie|release|born|birthday|holiday|festival|election|event|events|happened|history|who|why|how|in\s+(?!my\b|this\b|the\b|local\b|ist\b|utc\b)[a-z]{3,})\b",
    re.IGNORECASE,
)
PURE_DATETIME_QUESTION_PREFIX = re.compile(
    r"^\s*(?:please\s+|hey\s+|hi\s+|can you\s+|could you\s+|tell me\s+|give me\s+)*"
    r"(?:what(?:'s| is| are)?\s+|which\s+|when\s+is\s+)?",
    re.IGNORECASE,
)
PURE_DATETIME_ALLOWED_WORDS = re.compile(
    r"^(?:today|today's|todays|tomorrow|tomorrow's|yesterday|yesterday's|current|exact|the|is|are|it|we|in|of|and|or|what|what's|which|date|day|days|weekday|week|month|year|time|clock|now|right|here|my|local|timezone|please|this|aaj|ki|kya|hai|kal|on|at)+$",
    re.IGNORECASE,
)

SEARCH_TRIGGER_PATTERNS = [
    # Freshness / relative time
    r"\b(latest|recent|recently|news|headline|headlines|breaking|current|currently|nowadays|right now|as of|so far|today|yesterday|tonight|this week|this month|this year|next year|last year|upcoming|trending|happening|update|updates|updated)\b",
    # Prices, markets, currencies
    r"\b(price|prices|stock|stocks|share price|market|valuation|cost|rates?|gold rate|silver rate|exchange rate|currency|crypto|bitcoin|btc|ethereum|eth|nifty|sensex|nasdaq|dow jones|s&p|usd to|inr to|eur to|gbp to)\b",
    # Weather & live conditions
    r"\b(weather|temperature|forecast|rain|rainfall|humidity|aqi|air quality|cyclone|storm|outage|down right now)\b",
    # Software / tech releases & versions
    r"\b(version|release|release date|released|changelog|roadmap|deprecated|deprecation|latest model|new model|patch notes)\b",
    # Politics, leadership, sports, entertainment, rankings
    r"\b(who won|who wins|winner|who is currently|who is the current|who is the present|current ceo|ceo of|president of|prime minister|pm of|governor of|election|elections|olympics|world cup|ipl|fifa|nba|nfl|f1|sports score|live score|scores?|match|results?|standings?|box office|trailer|population of|richest)\b",
    # Major fast-moving companies, AI labs, and products
    r"\b(artemis|spacex|nasa|gemini|openai|chatgpt|anthropic|claude|deepseek|llama|mistral|nvidia|apple|iphone|ios|android|google|meta|microsoft|windows|amazon|tesla)\b",
    # Any year from 2020 through 2099
    r"\b20[2-9]\d\b",
]

NEWS_INTENT_PATTERN = re.compile(
    r"\b(news|headline|headlines|breaking|latest|today|yesterday|tonight|this week|happening|trending|live score|sports score|match result|election result|who won)\b",
    re.IGNORECASE,
)

TIME_SENSITIVE_MONTH_PATTERN = re.compile(r"\b(this month|last month|past month|recent|recently)\b", re.IGNORECASE)
TIME_SENSITIVE_WEEK_PATTERN = re.compile(r"\b(today|yesterday|tonight|this week|breaking|live score)\b", re.IGNORECASE)


def is_pure_datetime_query(query: str) -> bool:
    """Returns True when the user is only asking for today's date, day, month, year, or local time."""
    if not query:
        return False
    q = query.strip()
    if len(q) > 80:
        return False
    if not PURE_DATETIME_SUBJECT.search(q):
        return False
    if PURE_DATETIME_NOISE.search(q):
        return False
    remainder = PURE_DATETIME_QUESTION_PREFIX.sub("", q)
    words = re.findall(r"[a-zA-Z']+", remainder)
    if not words:
        return False
    return all(PURE_DATETIME_ALLOWED_WORDS.match(w) for w in words)


def should_trigger_search(query: str) -> bool:
    if not query or not query.strip():
        return False
    if is_pure_datetime_query(query):
        return False
    q = query.lower()
    for pat in SEARCH_TRIGGER_PATTERNS:
        if re.search(pat, q):
            return True
    return False


def is_news_query(query: str) -> bool:
    return bool(NEWS_INTENT_PATTERN.search(query or ""))


def infer_timelimit(query: str) -> Optional[str]:
    q = query or ""
    if TIME_SENSITIVE_WEEK_PATTERN.search(q):
        return "w"
    if TIME_SENSITIVE_MONTH_PATTERN.search(q):
        return "m"
    return None


def clean_query_for_search(query: str) -> str:
    cleaned = re.sub(
        r"^(what is|what's|who is|tell me about|can you search for|search for|look up|find|what are the)\s+",
        "",
        query.strip(),
        flags=re.IGNORECASE,
    )
    cleaned = re.sub(r"[?!.,]+$", "", cleaned)
    return cleaned.strip() or query.strip()


def _format_source_entry(title: str, url: str, body: str, date_str: str = "") -> tuple[Dict[str, str], str]:
    clean_title = (title or "Source").strip()
    clean_body = (body or "").strip()
    clean_date = (date_str or "").strip()
    if clean_date:
        snippet_line = f"- [{clean_title}]({url}) ({clean_date}): {clean_body}"
    else:
        snippet_line = f"- [{clean_title}]({url}): {clean_body}"
    return {"title": clean_title, "url": url, "snippet": clean_body, **({"date": clean_date} if clean_date else {})}, snippet_line


async def perform_web_search(
    query: str,
    max_results: int = 5,
    current_date_str: Optional[str] = None,
) -> Tuple[str, List[Dict[str, str]]]:
    """Performs live web/news search using ddgs with instant-answer fallback, returning context and sources."""
    search_query = clean_query_for_search(query)
    wants_news = is_news_query(query)
    timelimit = infer_timelimit(query)
    sources: List[Dict[str, str]] = []
    snippets: List[str] = []
    seen_urls = set()

    def _run_ddgs() -> List[Dict[str, Any]]:
        collected: List[Dict[str, Any]] = []
        try:
            with DDGS(timeout=8) as ddgs:
                # 1. Try news search first for breaking/today/headline queries
                if wants_news:
                    try:
                        news_items = list(
                            ddgs.news(
                                search_query,
                                region="wt-wt",
                                safesearch="moderate",
                                timelimit=timelimit or "w",
                                max_results=max_results,
                            )
                        )
                        for r in news_items:
                            collected.append({"_kind": "news", **r})
                    except Exception:
                        pass

                # 2. Fill or perform general web text search if needed
                if len(collected) < max_results:
                    needed = max_results - len(collected)
                    text_kwargs: Dict[str, Any] = {
                        "region": "wt-wt",
                        "safesearch": "moderate",
                        "max_results": needed,
                    }
                    if timelimit:
                        text_kwargs["timelimit"] = timelimit
                    try:
                        text_items = list(ddgs.text(search_query, **text_kwargs))
                    except Exception:
                        text_items = []
                    # Retry without timelimit if narrow filter returned nothing
                    if not text_items and timelimit:
                        try:
                            text_items = list(
                                ddgs.text(search_query, region="wt-wt", safesearch="moderate", max_results=needed)
                            )
                        except Exception:
                            text_items = []
                    for r in text_items:
                        collected.append({"_kind": "text", **r})
        except Exception:
            pass
        return collected

    raw_results = await asyncio.to_thread(_run_ddgs)

    for item in raw_results:
        url = (item.get("url") or item.get("href") or item.get("link") or "").strip()
        if not url or not url.startswith(("http://", "https://")) or url in seen_urls:
            continue
        seen_urls.add(url)
        title = item.get("title") or "Source"
        body = item.get("body") or item.get("snippet") or ""
        raw_date = str(item.get("date") or "").strip()
        source_name = str(item.get("source") or "").strip()
        date_meta = " · ".join(x for x in [source_name, raw_date[:10] if raw_date else ""] if x)
        src_obj, snippet_line = _format_source_entry(title, url, body, date_meta)
        sources.append(src_obj)
        snippets.append(snippet_line)

    # Fallback to DuckDuckGo instant answer API if no results
    if not sources:
        try:
            async with httpx.AsyncClient(timeout=6.0) as client:
                res = await client.get(
                    "https://api.duckduckgo.com/",
                    params={"q": search_query, "format": "json", "no_html": "1", "skip_disambig": "1"},
                )
                if res.status_code == 200:
                    data = res.json()
                    abstract = data.get("AbstractText")
                    abstract_url = data.get("AbstractURL")
                    if abstract and abstract_url and abstract_url.startswith(("http://", "https://")):
                        src_obj, snippet_line = _format_source_entry(
                            data.get("Heading", "Instant Answer"),
                            abstract_url,
                            abstract,
                        )
                        sources.append(src_obj)
                        snippets.append(snippet_line)
        except Exception:
            pass

    context_text = ""
    if sources:
        stamp = current_date_str or datetime.now(timezone.utc).strftime("%Y-%m-%d")
        context_text = (
            f"\n### Grounded Live Web Search Findings (retrieved {stamp}):\n"
            + "\n".join(snippets)
            + "\n\n(Use these verified live facts, prefer the most recent dated sources, and cite them with markdown links [Title](URL).)"
        )

    return context_text, sources
