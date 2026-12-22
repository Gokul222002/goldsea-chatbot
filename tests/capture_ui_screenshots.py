"""
Playwright UI/UX test & screenshot suite for GoldSea AI redesign.
Supports: --mode before | after
Viewports: 320x640, 360x800, 390x844, 430x932, 768x1024, 1280x800
"""
import argparse
import asyncio
import json
import sys
import threading
import time
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

import uvicorn
from playwright.async_api import async_playwright

from backend.main import app

VIEWPORTS = [
    ("320x640", 320, 640),
    ("360x800", 360, 800),
    ("390x844", 390, 844),
    ("430x932", 430, 932),
    ("768x1024", 768, 1024),
    ("1280x800", 1280, 800),
]

PORT = 8794


def start_server():
    uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="warning")


async def run(mode: str):
    out_dir = ROOT_DIR / "tests" / "ui_redesign_screenshots" / mode
    out_dir.mkdir(parents=True, exist_ok=True)
    report = {"mode": mode, "checks": [], "errors": []}

    t = threading.Thread(target=start_server, daemon=True)
    t.start()
    time.sleep(1.5)

    base = f"http://127.0.0.1:{PORT}"
    async with async_playwright() as p:
        browser = await p.chromium.launch()

        for vp_label, vw, vh in VIEWPORTS:
            ctx = await browser.new_context(viewport={"width": vw, "height": vh})
            page = await ctx.new_page()
            await page.goto(base, wait_until="networkidle")

            # Dismiss auth modal via guest button or hide
            guest_btn = page.locator("#guest-continue-btn")
            if await guest_btn.is_visible():
                await guest_btn.click()
                await page.wait_for_timeout(700)
            await page.evaluate("document.getElementById('auth-view')?.classList.add('hidden')")
            await page.wait_for_timeout(250)

            # Check horizontal overflow
            overflow = await page.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1")
            check = {"viewport": vp_label, "overflow": overflow}
            if overflow:
                report["errors"].append(f"{vp_label}: horizontal overflow detected on home")

            # Check composer placeholder visibility
            if mode == "after":
                chat_input = page.locator("#chat-input")
                ibox = await chat_input.bounding_box()
                check["composer_input_width"] = round(ibox["width"], 1) if ibox else 0
                if not ibox or ibox["width"] < 200:
                    report["errors"].append(f"{vp_label}: composer textarea too narrow ({ibox})")

                # Check tap targets >= 44px on primary controls
                for sel in ["#send-btn", "#attach-file-btn", "#voice-input-btn", "#live-voice-btn"]:
                    if await page.locator(sel).count() > 0:
                        b = await page.locator(sel).bounding_box()
                        if b and (b["width"] < 43.5 or b["height"] < 43.5):
                            report["errors"].append(f"{vp_label}: {sel} tap target too small ({b['width']:.1f}x{b['height']:.1f})")

                # Check composer toolbar button overlap
                rects = await page.evaluate("""() => {
                    const ids = ['attach-file-btn', 'web-search-toggle-btn', 'voice-input-btn', 'live-voice-btn', 'send-btn'];
                    return ids.map(id => {
                        const el = document.getElementById(id);
                        if (!el) return null;
                        const r = el.getBoundingClientRect();
                        return { id, l: r.left, r: r.right, t: r.top, b: r.bottom };
                    }).filter(Boolean);
                }""")
                for i in range(len(rects)):
                    for j in range(i + 1, len(rects)):
                        a, b = rects[i], rects[j]
                        if a["r"] > b["l"] + 1 and b["r"] > a["l"] + 1 and a["b"] > b["t"] + 1 and b["b"] > a["t"] + 1:
                            report["errors"].append(f"{vp_label}: overlap between {a['id']} and {b['id']}")

                # Ensure composer stays visible inside viewport without scrolling
                dock_box = await page.locator("#input-dock").bounding_box()
                if dock_box and dock_box["y"] + dock_box["height"] > vh + 2:
                    report["errors"].append(f"{vp_label}: input dock clipped below viewport")

            report["checks"].append(check)

            # Save key home screenshots
            if vp_label in ("320x640", "390x844", "1280x800"):
                await page.screenshot(path=str(out_dir / f"home_{vp_label}.png"))

            # Detailed scenario captures on 390x844 and 1280x800
            if vp_label in ("390x844", "1280x800"):
                # 1. Sidebar open with grouped + pinned + voice chats
                await page.evaluate("""() => {
                    const now = Date.now();
                    const fakeConvs = [
                        { id: 'c_pin', title: 'Pinned: Project Architecture', updated_at: new Date(now - 3600*1000).toISOString() },
                        { id: 'c_voice1', title: 'Voice Call', updated_at: new Date(now - 1200*1000).toISOString() },
                        { id: 'c_voice2', title: 'Voice Call', updated_at: new Date(now - 5400*1000).toISOString() },
                        { id: 'c_yday', title: 'GTA VI PS5 release status', updated_at: new Date(now - 26*3600*1000).toISOString() },
                        { id: 'c_week', title: 'Python FastAPI async tips', updated_at: new Date(now - 4*86400*1000).toISOString() },
                        { id: 'c_old', title: 'Chennai weekend travel plan', updated_at: new Date(now - 20*86400*1000).toISOString() }
                    ];
                    if (window.localStorage) {
                        localStorage.setItem('goldsea_pinned_convs', JSON.stringify(['c_pin']));
                    }
                    if (typeof window.__goldseaTestLoadConvs === 'function') {
                        window.__goldseaTestLoadConvs(fakeConvs);
                    }
                    if (window.innerWidth < 768) {
                        document.getElementById('sidebar')?.classList.remove('-translate-x-full');
                        document.getElementById('sidebar-backdrop')?.classList.remove('hidden');
                    }
                }""")
                await page.wait_for_timeout(250)
                await page.screenshot(path=str(out_dir / f"sidebar_{vp_label}.png"))
                await page.evaluate("""() => {
                    if (window.innerWidth < 768) {
                        document.getElementById('sidebar')?.classList.add('-translate-x-full');
                        document.getElementById('sidebar-backdrop')?.classList.add('hidden');
                    }
                }""")

                # 2. Long chat with code block + composer with long text & attachment
                await page.evaluate("""() => {
                    document.getElementById('welcome-view')?.classList.add('hidden');
                    const list = document.getElementById('messages-list');
                    if (list) {
                        list.innerHTML = `
                            <div class="flex flex-col items-end space-y-1 w-full">
                                <div class="max-w-[85%] rounded-2xl rounded-tr-sm bg-gradient-to-r from-emerald-600/25 to-spider-500/25 border border-spider-500/35 px-4 py-2.5 text-sm text-slate-100">
                                    Write a clean Python function to check if a word is a palindrome.
                                </div>
                            </div>
                            <div class="flex flex-col items-start space-y-1.5 w-full">
                                <div class="max-w-[92%] md:max-w-2xl rounded-2xl rounded-tl-sm bg-dark-900 border border-spider-500/15 p-4 w-full">
                                    <div class="flex items-center gap-2 mb-2 pb-2 border-b border-spider-500/10">
                                        <img src="/static/images/spider-avatar.png" class="w-5 h-5 rounded-full spider-avatar object-cover">
                                        <span class="text-xs font-semibold text-spider-400">GoldSea AI</span>
                                    </div>
                                    <div class="prose max-w-none text-slate-200">
                                        <p>Here is a clean, case-insensitive palindrome checker:</p>
                                        <pre><code class="language-python">def is_palindrome(text: str) -> bool:
    cleaned = "".join(c.lower() for c in text if c.isalnum())
    return cleaned == cleaned[::-1]

print(is_palindrome("RaceCar"))  # True</code></pre>
                                        <p>It strips punctuation and spaces before comparing the string to its reverse.</p>
                                    </div>
                                </div>
                            </div>`;
                        if (window.__goldseaEnhanceCodeBlocks) window.__goldseaEnhanceCodeBlocks(list);
                        if (window.hljs) list.querySelectorAll('pre code').forEach(b => hljs.highlightElement(b));
                    }
                    const inp = document.getElementById('chat-input');
                    if (inp) {
                        inp.value = 'This is a longer multi-line message to test the auto-growing composer area and verify nothing overlaps or gets clipped on small mobile screens.';
                        inp.dispatchEvent(new Event('input'));
                    }
                    const att = document.getElementById('attachments-container');
                    if (att) {
                        att.classList.remove('hidden');
                        att.innerHTML = `<div class="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-dark-800 border border-spider-500/25 text-xs text-slate-200">
                            <span>notes_2026.pdf</span><button type="button" class="text-slate-400">×</button>
                        </div>`;
                    }
                }""")
                await page.wait_for_timeout(300)
                await page.screenshot(path=str(out_dir / f"chat_composer_{vp_label}.png"))

                # 3. Voice screen states
                await page.evaluate("document.getElementById('voice-mode-overlay')?.classList.remove('hidden')")
                states_to_shot = ["listening", "thinking", "speaking", "muted"] if vp_label == "390x844" else ["listening", "speaking"]
                for st in states_to_shot:
                    await page.evaluate(f"""() => {{
                        if (window.GoldSeaVoice && window.GoldSeaVoice.__setTestState) {{
                            window.GoldSeaVoice.__setTestState('{st}');
                        }} else {{
                            const ov = document.getElementById('voice-mode-overlay');
                            if (ov) ov.dataset.voiceState = '{st}';
                            const lbl = document.getElementById('voice-state-label');
                            if (lbl) lbl.textContent = '{st.capitalize()}';
                        }}
                    }}""")
                    await page.wait_for_timeout(200)
                    await page.screenshot(path=str(out_dir / f"voice_{st}_{vp_label}.png"))

                # Error state + Voice picker on 390x844
                if vp_label == "390x844":
                    await page.evaluate("""() => {
                        if (window.GoldSeaVoice && window.GoldSeaVoice.__setTestState) {
                            window.GoldSeaVoice.__setTestState('error');
                        }
                    }""")
                    await page.wait_for_timeout(200)
                    await page.screenshot(path=str(out_dir / f"voice_error_{vp_label}.png"))

                    await page.evaluate("""() => {
                        if (window.GoldSeaVoice && window.GoldSeaVoice.__setTestState) {
                            window.GoldSeaVoice.__setTestState('listening');
                        }
                        const panel = document.getElementById('voice-settings-panel');
                        if (panel) panel.classList.remove('hidden');
                        const list = document.getElementById('voice-picker-list');
                        if (list && !list.children.length) {
                            list.innerHTML = [
                                { id: 'Kore', name: 'Maya', gender: 'female', tone: 'Warm', description: 'Warm, clear, and expressive', color: '#22c55e' },
                                { id: 'Aoede', name: 'Aria', gender: 'female', tone: 'Calm', description: 'Calm, soothing, relaxed', color: '#14b8a6' },
                                { id: 'Leda', name: 'Nila', gender: 'female', tone: 'Energetic', description: 'Bright, cheerful, friendly', color: '#84cc16' },
                                { id: 'Orus', name: 'Arjun', gender: 'male', tone: 'Deep', description: 'Deep, steady, reassuring', color: '#10b981' },
                                { id: 'Puck', name: 'Rohan', gender: 'male', tone: 'Friendly', description: 'Upbeat, warm, conversational', color: '#06b6d4' }
                            ].map((v, i) => `
                              <div class="voice-card ${i===0?'voice-card-selected':''}" data-voice-id="${v.id}" style="--voice-accent:${v.color}">
                                <div class="voice-card-avatar">${v.name[0]}</div>
                                <div class="min-w-0 flex-1">
                                  <div class="flex items-center gap-1.5">
                                    <span class="text-xs font-bold text-white">${v.name}</span>
                                    <span class="text-[10px] px-1.5 py-0.5 rounded bg-white/5 text-slate-300">${v.tone}</span>
                                  </div>
                                  <p class="text-[11px] text-slate-400 truncate">${v.description}</p>
                                </div>
                                <button type="button" class="voice-sample-btn min-w-[44px] min-h-[44px]">▶</button>
                              </div>`).join('');
                        }
                    }""")
                    await page.wait_for_timeout(200)
                    await page.screenshot(path=str(out_dir / f"voice_picker_{vp_label}.png"))

            await ctx.close()

        await browser.close()

    (out_dir / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"MODE={mode} | checks={len(report['checks'])} | errors={len(report['errors'])}")
    for e in report["errors"]:
        print("  ERROR:", e)
    return 0 if not report["errors"] else 1


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", choices=["before", "after"], required=True)
    args = parser.parse_args()
    raise SystemExit(asyncio.run(run(args.mode)))
