import asyncio
import email.utils
import logging
import re
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

try:
    from ddgs import DDGS
except ImportError:  # pragma: no cover - fallback for legacy environments
    from duckduckgo_search import DDGS  # type: ignore

import httpx

from backend.config import BRAVE_SEARCH_API_KEY, TAVILY_API_KEY

logger = logging.getLogger("goldsea.search")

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

# Explicit timeless patterns (math, coding help, definitions) to keep fast
TIMELESS_PATTERNS = [
    re.compile(r"^\s*(?:calculate|compute|solve|evaluate|what is)\s+[\d\s+\-*/^().%=]+\s*[?!.]*\s*$", re.IGNORECASE),
    re.compile(r"^\s*(?:write|create|build|implement|fix|debug|refactor|explain)\s+(?:a|an|the|this)?\s*(?:python|javascript|typescript|java|c\+\+|sql|html|css|bash|regex|function|class|script|loop|algorithm|code|query)\b", re.IGNORECASE),
    re.compile(r"^\s*define\s+[a-zA-Z\s-]{2,40}[?.!]*$", re.IGNORECASE),
    re.compile(r"^\s*what\s+(?:is|are)\s+(?:a|an)\s+[a-zA-Z\s-]{2,40}[?.!]*$", re.IGNORECASE),
]

SEARCH_TRIGGER_PATTERNS = [
    # Freshness / relative time
    r"\b(latest|newest|recent|recently|news|headline|headlines|breaking|current|currently|nowadays|now|right now|as of|so far|today|today's|yesterday|tonight|this week|this month|this year|next year|last year|upcoming|trending|happening|update|updates|updated|out yet|released yet|available yet|still out|not out)\b",
    # Prices, markets, currencies
    r"\b(price|prices|stock|stocks|share price|market|valuation|cost|rates?|gold rate|silver rate|exchange rate|currency|crypto|bitcoin|btc|ethereum|eth|nifty|sensex|nasdaq|dow jones|s&p|usd to|inr to|eur to|gbp to)\b",
    # Weather & live conditions
    r"\b(weather|temperature|forecast|rain|rainfall|humidity|aqi|air quality|cyclone|storm|outage|down right now)\b",
    # Software, games, movies, hardware releases & versions
    r"\b(version|versions|release|releases|release date|released|launch|launched|delay|delayed|changelog|roadmap|deprecated|deprecation|latest model|new model|newest .* model|patch notes|trailer|box office|sequel|coming out)\b",
    # Politics, leadership, sports, entertainment, rankings
    r"\b(who won|who wins|winner|who is currently|who is the current|who is the present|current ceo|ceo of|cto of|president|prime minister|pm of|governor of|minister|election|elections|olympics|world cup|ipl|fifa|nba|nfl|f1|formula 1|premier league|champions league|sports score|live score|scores?|match|results?|standings?|champion|population of|richest|tallest)\b",
    # Major fast-moving companies, AI labs, consoles, games, devices
    r"\b(gta\s*(?:6|vi)|grand theft auto|ps5|playstation|xbox|nintendo|switch\s*2|artemis|spacex|nasa|gemini|openai|chatgpt|gpt-\d|anthropic|claude|deepseek|llama|mistral|nvidia|apple|iphone|ipad|macbook|ios|android|samsung|galaxy|pixel|google|meta|microsoft|windows|amazon|tesla|ai model|ai models|llm|movie releases|new movies|new games)\b",
    # Any year from 2020 through 2099
    r"\b20[2-9]\d\b",
]

# Follow-up / dispute phrases that should re-trigger search using prior conversation context
FOLLOWUP_DISPUTE_PATTERNS = [
    re.compile(r"\b(are you sure|you sure|wrong|incorrect|actually|no it(?:'s| is| isn't| wasn't)|not even|didn't it|hasn't it|isn't it|already out|released already|check again|verify|search again|look it up|google it|fact check)\b", re.IGNORECASE),
    re.compile(r"^\s*(?:what about|how about|and on|and in|and for|even on|even in|not on|not in|on\s+(?:ps5|xbox|pc|switch|ios|android|india))\b", re.IGNORECASE),
]

NEWS_INTENT_PATTERN = re.compile(
    r"\b(news|headline|headlines|breaking|latest|today|today's|yesterday|tonight|this week|happening|trending|live score|sports score|match result|election result|who won|stock news)\b",
    re.IGNORECASE,
)

TIME_SENSITIVE_MONTH_PATTERN = re.compile(r"\b(this month|last month|past month|recent|recently)\b", re.IGNORECASE)
TIME_SENSITIVE_WEEK_PATTERN = re.compile(r"\b(today|today's|yesterday|tonight|this week|breaking|live score|top news)\b", re.IGNORECASE)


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


def is_followup_or_dispute(query: str) -> bool:
    """Detects short follow-ups ('not even in ps5', 'what about PC?') or user disputes ('are you sure?')."""
    if not query:
        return False
    q = query.strip()
    if len(q) > 120:
        return False
    return any(pat.search(q) for pat in FOLLOWUP_DISPUTE_PATTERNS)


def is_timeless_query(query: str) -> bool:
    q = (query or "").strip()
    return any(pat.match(q) for pat in TIMELESS_PATTERNS)


def should_trigger_search(query: str, history_messages: Optional[List[Dict[str, Any]]] = None) -> bool:
    if not query or not query.strip():
        return False
    if is_pure_datetime_query(query):
        return False
    q_lower = query.lower()

    # Check explicit freshness / entity triggers FIRST (even inside coding/question framing like 'latest Python version')
    for pat in SEARCH_TRIGGER_PATTERNS:
        if re.search(pat, q_lower):
            return True

    # If user disputes a previous answer or asks a short follow-up on a time-sensitive topic, re-search!
    if history_messages and is_followup_or_dispute(query):
        last_user = next(
            (m.get("content", "") for m in reversed(history_messages) if m.get("role") == "user" and m.get("content")),
            "",
        )
        if last_user and (should_trigger_search(last_user) or len(last_user) < 120):
            return True

    if is_timeless_query(query):
        return False

    return False


_QUERY_STOPWORDS = {
    "is", "are", "was", "were", "the", "a", "an", "in", "on", "at", "for", "of", "to", "and", "or",
    "not", "even", "yet", "still", "already", "just", "about", "what", "how", "why", "who", "when",
    "where", "you", "sure", "really", "actually", "check", "again", "verify", "please", "me", "my",
    "it", "its", "this", "that", "there", "been", "has", "have", "had", "did", "didn't", "hasn't",
    "isn't", "out", "can", "could", "would", "do", "does", "no", "yes", "released",
}


def _extract_topic_keywords(text: str, max_words: int = 4) -> str:
    cleaned = clean_query_for_search(text)
    words = re.findall(r"[a-zA-Z0-9+.#-]+", cleaned)
    kept = [w for w in words if w.lower() not in _QUERY_STOPWORDS]
    return " ".join(kept[:max_words]) if kept else cleaned[:60]


def build_contextual_search_query(
    query: str,
    history_messages: Optional[List[Dict[str, Any]]] = None,
    current_year: Optional[int] = None,
) -> str:
    """Combines short follow-ups or disputes (e.g. 'not even in ps5') with the prior topic for accurate live search."""
    base_clean = clean_query_for_search(query)
    if history_messages and (is_followup_or_dispute(query) or len(query.split()) <= 5):
        prev_user = next(
            (
                m.get("content", "").strip()
                for m in reversed(history_messages)
                if m.get("role") == "user" and (m.get("content") or "").strip() and m.get("content", "").strip() != query.strip()
            ),
            "",
        )
        if prev_user:
            prev_kw = _extract_topic_keywords(prev_user, max_words=4)
            follow_kw = _extract_topic_keywords(base_clean, max_words=4)
            if is_followup_or_dispute(query) and not any(
                w.lower() in follow_kw.lower() for w in prev_kw.split() if len(w) > 2
            ):
                parts = [prev_kw, follow_kw]
                if "release" not in " ".join(parts).lower() and re.search(r"\b(gta|game|ps5|xbox|pc|switch|movie|iphone|out)\b", " ".join(parts), re.I):
                    parts.append("release")
                combined = " ".join(p for p in parts if p).strip()
                if current_year and str(current_year) not in combined:
                    combined = f"{combined} {current_year}"
                return combined

    # Append current year for release/status/latest queries when no year is given
    if current_year and not re.search(r"\b20\d\d\b", base_clean):
        if re.search(r"\b(gta\s*(?:6|vi)|release|released|latest|newest|upcoming|top news)\b", base_clean, re.I):
            return f"{base_clean} {current_year}"
    return base_clean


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
        r"^(?:what is|what's|who is|tell me about|can you search for|search for|look up|find|what are|is|are|current)\s+",
        "",
        query.strip(),
        flags=re.IGNORECASE,
    )
    cleaned = re.sub(r"^(?:the|a|an)\s+", "", cleaned.strip(), flags=re.IGNORECASE)
    cleaned = re.sub(r"\s+(?:right now|at the moment)\b", "", cleaned, flags=re.IGNORECASE)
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
    entry: Dict[str, str] = {"title": clean_title, "url": url, "snippet": clean_body}
    if clean_date:
        entry["date"] = clean_date
    return entry, snippet_line


async def _search_tavily(query: str, max_results: int) -> List[Dict[str, Any]]:
    if not TAVILY_API_KEY:
        return []
    async with httpx.AsyncClient(timeout=10.0) as client:
        r = await client.post(
            "https://api.tavily.com/search",
            json={
                "api_key": TAVILY_API_KEY,
                "query": query,
                "max_results": max_results,
                "search_depth": "basic",
                "include_answer": False,
            },
        )
        if r.status_code != 200:
            logger.warning("[SEARCH ERROR] Tavily HTTP %s: %s", r.status_code, r.text[:160])
            return []
        return [
            {
                "title": item.get("title", "Source"),
                "url": item.get("url", ""),
                "body": item.get("content", ""),
                "date": item.get("published_date", ""),
            }
            for item in r.json().get("results", [])
        ]


async def _search_brave(query: str, max_results: int) -> List[Dict[str, Any]]:
    if not BRAVE_SEARCH_API_KEY:
        return []
    async with httpx.AsyncClient(timeout=10.0) as client:
        r = await client.get(
            "https://api.search.brave.com/res/v1/web/search",
            headers={"X-Subscription-Token": BRAVE_SEARCH_API_KEY, "Accept": "application/json"},
            params={"q": query, "count": max_results},
        )
        if r.status_code != 200:
            logger.warning("[SEARCH ERROR] Brave HTTP %s: %s", r.status_code, r.text[:160])
            return []
        results = r.json().get("web", {}).get("results", [])
        return [
            {
                "title": item.get("title", "Source"),
                "url": item.get("url", ""),
                "body": item.get("description", ""),
                "date": item.get("age", ""),
            }
            for item in results
        ]


async def _search_google_news_rss(query: str, max_results: int) -> List[Dict[str, Any]]:
    """Fetches fresh dated headlines via Google News RSS (zero API key, fast, reliable on cloud IPs)."""
    async with httpx.AsyncClient(timeout=8.0, headers={"User-Agent": "GoldSeaAI/2.1 (https://goldsea-chatbot.onrender.com)"}) as client:
        r = await client.get(
            "https://news.google.com/rss/search",
            params={"q": query, "hl": "en-US", "gl": "US", "ceid": "US:en"},
        )
        if r.status_code != 200:
            logger.warning("[SEARCH ERROR] Google News RSS HTTP %s for %r", r.status_code, query)
            return []
        root = ET.fromstring(r.content)
        items = []
        for it in root.findall("./channel/item")[:max_results]:
            title = (it.findtext("title") or "").strip()
            link = (it.findtext("link") or "").strip()
            pub_raw = (it.findtext("pubDate") or "").strip()
            source = (it.findtext("source") or "").strip()
            desc_raw = (it.findtext("description") or "").strip()
            desc = re.sub(r"<[^>]+>", " ", desc_raw)
            desc = re.sub(r"\s+", " ", desc).strip()
            iso_date = ""
            if pub_raw:
                try:
                    dt = email.utils.parsedate_to_datetime(pub_raw)
                    iso_date = dt.strftime("%Y-%m-%d")
                except Exception:
                    iso_date = pub_raw[:16]
            if title and link:
                items.append({
                    "title": title,
                    "url": link,
                    "body": desc or title,
                    "date": iso_date,
                    "source": source,
                })
        return items


async def _search_wikipedia(query: str, max_results: int) -> List[Dict[str, Any]]:
    wiki_query = re.sub(r"\s+\b20[2-9]\d\b$", "", query).strip() or query
    async with httpx.AsyncClient(
        timeout=8.0,
        headers={"User-Agent": "GoldSeaAI/2.1 (https://goldsea-chatbot.onrender.com; contact: goldsea@example.com)"},
    ) as client:
        wres = await client.get(
            "https://en.wikipedia.org/w/api.php",
            params={
                "action": "query",
                "list": "search",
                "srsearch": wiki_query,
                "srlimit": min(max_results, 3),
                "format": "json",
            },
        )
        if wres.status_code != 200:
            logger.warning("[SEARCH ERROR] Wikipedia HTTP %s for %r", wres.status_code, wiki_query)
            return []
        hits = wres.json().get("query", {}).get("search", [])
        results = []
        for h in hits:
            title = str(h.get("title", "")).strip()
            if not title:
                continue
            slug = title.replace(" ", "_")
            url = f"https://en.wikipedia.org/wiki/{slug}"
            snippet = re.sub(r"<[^>]+>", "", str(h.get("snippet", ""))).strip()
            results.append({"title": f"{title} - Wikipedia", "url": url, "body": snippet})
        return results


async def perform_web_search(
    query: str,
    max_results: int = 5,
    current_date_str: Optional[str] = None,
) -> Tuple[str, List[Dict[str, str]]]:
    """
    Performs live web/news search using (1) Tavily if key set, (2) Brave if key set,
    (3) free DuckDuckGo ddgs engine (news + text), (4) DuckDuckGo instant answer API.
    Logs every tool call and failure server-side.
    """
    search_query = clean_query_for_search(query)
    wants_news = is_news_query(query)
    timelimit = infer_timelimit(query)
    sources: List[Dict[str, str]] = []
    snippets: List[str] = []
    seen_urls = set()
    provider_used = "none"

    raw_results: List[Dict[str, Any]] = []

    # 1. Optional Tavily Search API
    if TAVILY_API_KEY:
        try:
            raw_results = await _search_tavily(search_query, max_results)
            if raw_results:
                provider_used = "tavily"
        except Exception as e:
            logger.error("[SEARCH ERROR] Tavily exception for %r: %s", search_query, e)

    # 2. Optional Brave Search API
    if not raw_results and BRAVE_SEARCH_API_KEY:
        try:
            raw_results = await _search_brave(search_query, max_results)
            if raw_results:
                provider_used = "brave"
        except Exception as e:
            logger.error("[SEARCH ERROR] Brave exception for %r: %s", search_query, e)

    # 3. Free live search via ddgs with multi-engine failover (news-first for news/today, then auto -> bing -> yahoo -> brave)
    if not raw_results:
        def _run_ddgs() -> List[Dict[str, Any]]:
            collected: List[Dict[str, Any]] = []
            try:
                with DDGS(timeout=8) as ddgs:
                    if wants_news:
                        try:
                            news_items = list(
                                ddgs.news(
                                    search_query,
                                    region="us-en",
                                    safesearch="moderate",
                                    timelimit=timelimit or "w",
                                    max_results=max_results,
                                )
                            )
                            for r in news_items:
                                collected.append({"_kind": "news", **r})
                        except Exception as e:
                            logger.warning("[SEARCH ERROR] ddgs.news failed for %r: %s", search_query, e)

                    if len(collected) < max_results:
                        needed = max_results - len(collected)
                        query_variants = [search_query]
                        stripped_q = re.sub(r"\s+\b20[2-9]\d\b$", "", search_query).strip()
                        if stripped_q and stripped_q != search_query:
                            query_variants.append(stripped_q)

                        backends = ["bing", "duckduckgo", "yahoo", "brave"]
                        text_items: List[Dict[str, Any]] = []
                        for qv in query_variants:
                            for be in backends:
                                try:
                                    res = list(
                                        ddgs.text(
                                            qv,
                                            region="us-en",
                                            backend=be,
                                            safesearch="moderate",
                                            max_results=needed,
                                        )
                                    )
                                    if res:
                                        text_items = res
                                        break
                                except Exception as e:
                                    logger.warning("[SEARCH ERROR] ddgs.%s failed for %r: %s", be, qv, e)
                            if text_items:
                                break
                        # If all engines returned empty during a burst, retry bing once with a fresh short query
                        if not text_items:
                            short_q = " ".join(query_variants[-1].split()[:3])
                            if short_q and short_q not in query_variants:
                                try:
                                    text_items = list(
                                        ddgs.text(short_q, region="us-en", backend="bing", safesearch="moderate", max_results=needed)
                                    )
                                except Exception as e:
                                    logger.warning("[SEARCH ERROR] ddgs.bing short retry failed for %r: %s", short_q, e)
                        for r in text_items:
                            collected.append({"_kind": "text", **r})
            except Exception as e:
                logger.error("[SEARCH ERROR] DDGS outer error for %r: %s", search_query, e)
            return collected

        raw_results = await asyncio.to_thread(_run_ddgs)
        if raw_results:
            provider_used = "ddgs"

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

    # 4. Google News RSS (fast, zero-key, dated live news — reliable even when scrapers throttle cloud IPs)
    if not sources:
        try:
            gnews_items = await _search_google_news_rss(search_query, max_results)
            for item in gnews_items:
                url = item["url"]
                if url and url not in seen_urls:
                    seen_urls.add(url)
                    date_meta = " · ".join(x for x in [item.get("source", ""), item.get("date", "")] if x)
                    src_obj, snippet_line = _format_source_entry(item["title"], url, item["body"], date_meta)
                    sources.append(src_obj)
                    snippets.append(snippet_line)
            if sources:
                provider_used = "google_news_rss"
        except Exception as e:
            logger.error("[SEARCH ERROR] Google News RSS failed for %r: %s", search_query, e)

    # 5. Wikipedia API fallback (official, descriptive User-Agent)
    if not sources:
        try:
            wiki_items = await _search_wikipedia(search_query, max_results)
            for item in wiki_items:
                url = item["url"]
                if url and url not in seen_urls:
                    seen_urls.add(url)
                    src_obj, snippet_line = _format_source_entry(item["title"], url, item["body"])
                    sources.append(src_obj)
                    snippets.append(snippet_line)
            if sources:
                provider_used = "wikipedia"
        except Exception as e:
            logger.error("[SEARCH ERROR] Wikipedia API failed for %r: %s", search_query, e)

    # 6. DuckDuckGo Instant Answer API fallback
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
                        provider_used = "ddg_instant"
        except Exception as e:
            logger.error("[SEARCH ERROR] DDG instant API failed for %r: %s", search_query, e)

    logger.info("[SEARCH] provider=%s query=%r results=%d", provider_used, search_query, len(sources))
    print(f"[SEARCH] provider={provider_used} query={search_query!r} results={len(sources)}", flush=True)

    context_text = ""
    if sources:
        stamp = current_date_str or datetime.now(timezone.utc).strftime("%Y-%m-%d")
        context_text = (
            f"\n### Grounded Live Web Search Findings (retrieved {stamp} via {provider_used}):\n"
            + "\n".join(snippets)
            + "\n\n(IMPORTANT: These are LIVE web results retrieved RIGHT NOW. Trust them OVER your training memory whenever they conflict. "
            "Prefer the most recent dated facts, state exact dates accurately, and cite sources with markdown links [Title](URL).)"
        )

    return context_text, sources
