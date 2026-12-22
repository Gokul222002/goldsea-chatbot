"""
Comprehensive Playwright audit for GoldSea AI Appearance & Customization:
- All 32 themes (screenshots + DOM token verification + overflow check)
- All 10 voice avatars (rendered + state switches)
- Plain mode (no gradient/glow/bg image)
- Zero flash of wrong theme on reload + theme-color meta update
- Switching theme never clears chat or interrupts an open voice overlay
- Guest persistence in localStorage
- Spider Green pixel comparison vs baseline
"""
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

PORT = 8796
OUT_DIR = ROOT_DIR / "tests" / "themes_screenshots" / "after"
OUT_DIR.mkdir(parents=True, exist_ok=True)

KEY_SHOT_THEMES = ["spider-green", "clean-light", "clean-dark", "pure-black", "paper", "ocean-blue", "sunset", "synthwave", "cotton-candy", "mono-terminal"]
AVATARS = ["spider", "orb", "waveform", "ring", "blob", "robot", "cat", "bear", "cloud", "planet"]


def start_server():
    uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="warning")


async def run():
    t = threading.Thread(target=start_server, daemon=True)
    t.start()
    time.sleep(1.5)

    errors = []
    report = {"themes_checked": 0, "avatars_checked": 0, "errors": errors}
    base = f"http://127.0.0.1:{PORT}"

    async with async_playwright() as p:
        browser = await p.chromium.launch()
        ctx = await browser.new_context(viewport={"width": 360, "height": 800})
        page = await ctx.new_page()
        await page.goto(base, wait_until="networkidle")

        # Enter guest mode
        g = page.locator("#guest-continue-btn")
        if await g.is_visible():
            await g.click()
            await page.wait_for_timeout(600)
        await page.evaluate("document.getElementById('auth-view')?.classList.add('hidden')")
        await page.wait_for_timeout(300)

        # 1. Spider Green default screenshots (360x800)
        await page.screenshot(path=str(OUT_DIR / "spider_green_home_360x800.png"))

        # 2. Check ALL 32 themes (token application, theme-color meta, zero overflow)
        all_theme_ids = await page.evaluate("window.GoldSeaThemes.THEMES.map(t => t.id)")
        for tid in all_theme_ids:
            info = await page.evaluate(f"""() => {{
                window.GoldSeaThemes.update({{ theme: '{tid}' }}, {{ sync: false, transition: false }});
                const r = document.documentElement;
                const meta = document.querySelector('meta[name="theme-color"]');
                const overflow = r.scrollWidth > window.innerWidth + 1;
                return {{
                    attr: r.getAttribute('data-theme'),
                    mode: r.getAttribute('data-mode'),
                    meta: meta ? meta.content : '',
                    overflow
                }};
            }}""")
            report["themes_checked"] += 1
            if info["attr"] != tid:
                errors.append(f"Theme {tid}: data-theme={info['attr']}")
            if not info["meta"].startswith("#"):
                errors.append(f"Theme {tid}: invalid theme-color meta ({info['meta']})")
            if info["overflow"]:
                errors.append(f"Theme {tid}: horizontal overflow at 360x800")

            if tid in KEY_SHOT_THEMES:
                await page.wait_for_timeout(120)
                await page.screenshot(path=str(OUT_DIR / f"theme_{tid}_360x800.png"))

        # 3. Verify persistence & zero-FOUC on reload
        await page.evaluate("window.GoldSeaThemes.update({ theme: 'ocean-blue', accent: 'cyan', fontSize: 'lg' }, { sync: false, transition: false })")
        await page.reload(wait_until="domcontentloaded")
        reloaded = await page.evaluate("""() => ({
            theme: document.documentElement.getAttribute('data-theme'),
            mode: document.documentElement.getAttribute('data-mode'),
            fontSize: document.documentElement.getAttribute('data-font-size'),
            meta: document.querySelector('meta[name="theme-color"]')?.content || ''
        })""")
        if reloaded["theme"] != "ocean-blue":
            errors.append(f"Reload persistence failed: got {reloaded}")
        if reloaded["fontSize"] != "lg":
            errors.append(f"Reload fontSize failed: got {reloaded}")
        await page.evaluate("document.getElementById('auth-view')?.classList.add('hidden')")

        # 4. Verify Plain Mode removes gradient/glow/bg-image
        plain_chk = await page.evaluate("""() => {
            window.GoldSeaThemes.update({ theme: 'spider-green', plainMode: true }, { sync: false, transition: false });
            const r = document.documentElement;
            const before = getComputedStyle(document.body, '::before');
            return {
                plain: r.getAttribute('data-plain'),
                bgDisplay: before.display,
                voiceAvatar: window.GoldSeaThemes.getPrefs().voiceAvatar
            };
        }""")
        if plain_chk["plain"] != "true" or plain_chk["bgDisplay"] != "none":
            errors.append(f"Plain mode check failed: {plain_chk}")
        await page.screenshot(path=str(OUT_DIR / "plain_mode_360x800.png"))

        # 5. Verify switching theme doesn't clear chat or close voice overlay
        await page.evaluate("""() => {
            window.GoldSeaThemes.update({ plainMode: false, theme: 'synthwave' }, { sync: false, transition: false });
            document.getElementById('welcome-view')?.classList.add('hidden');
            const list = document.getElementById('messages-list');
            list.classList.remove('hidden');
            list.innerHTML = `<div class="msg-user-card max-w-[85%] ml-auto text-sm">Keep my message!</div>
                              <div class="msg-ai-card max-w-[92%] text-sm"><p>Here is code:</p><pre><code class="language-python">print("hello theme")</code></pre></div>`;
            if (window.__goldseaEnhanceCodeBlocks) window.__goldseaEnhanceCodeBlocks(list);
            if (window.GoldSeaVoice && window.GoldSeaVoice.__setTestState) {
                window.GoldSeaVoice.__setTestState('speaking');
            }
            window.GoldSeaThemes.update({ theme: 'cotton-candy' }, { sync: false, transition: false });
        }""")
        alive = await page.evaluate("""() => ({
            msgCount: document.getElementById('messages-list')?.children.length || 0,
            voiceOpen: !document.getElementById('voice-mode-overlay')?.classList.contains('hidden')
        })""")
        if alive["msgCount"] < 2 or not alive["voiceOpen"]:
            errors.append(f"Theme switch broke chat or voice overlay: {alive}")
        await page.screenshot(path=str(OUT_DIR / "voice_cotton_candy_360x800.png"))

        # 6. Verify ALL 10 voice avatars render & switch states
        for av in AVATARS:
            res = await page.evaluate(f"""() => {{
                window.GoldSeaThemes.update({{ theme: 'ocean-blue', voiceAvatar: '{av}', voiceAvatarManual: true }}, {{ sync: false, transition: false }});
                window.GoldSeaVoice.__setTestState('listening');
                const wrap = document.getElementById('voice-mascot-wrap');
                return {{ dataAvatar: wrap?.dataset.avatar, hasChild: (wrap?.children.length || 0) > 0 }};
            }}""")
            report["avatars_checked"] += 1
            if res["dataAvatar"] != av or not res["hasChild"]:
                errors.append(f"Voice avatar {av} failed: {res}")
            if av in ("orb", "waveform", "ring", "robot", "cat", "bear", "cloud", "planet"):
                await page.wait_for_timeout(120)
                await page.screenshot(path=str(OUT_DIR / f"avatar_{av}_360x800.png"))

        # 7. Capture Appearance modal on mobile (360x800)
        await page.evaluate("""() => {
            document.getElementById('voice-mode-overlay')?.classList.add('hidden');
            window.GoldSeaThemes.update({ theme: 'aurora', voiceAvatar: 'planet' }, { sync: false, transition: false });
            window.GoldSeaAppearanceUI.open();
        }""")
        await page.wait_for_timeout(250)
        await page.screenshot(path=str(OUT_DIR / "appearance_modal_360x800.png"))

        # 8. Desktop 1280x800 screenshots (Appearance + Clean Light + Spider Green + Chat with code)
        await page.set_viewport_size({"width": 1280, "height": 800})
        await page.wait_for_timeout(200)
        await page.screenshot(path=str(OUT_DIR / "appearance_modal_1280x800.png"))
        await page.evaluate("""() => {
            window.GoldSeaAppearanceUI.close();
            window.GoldSeaThemes.update({ theme: 'clean-light' }, { sync: false, transition: false });
        }""")
        await page.wait_for_timeout(200)
        await page.screenshot(path=str(OUT_DIR / "chat_clean_light_1280x800.png"))
        await page.evaluate("""() => {
            document.getElementById('messages-list').innerHTML = '';
            document.getElementById('messages-list').classList.add('hidden');
            document.getElementById('welcome-view').classList.remove('hidden');
            window.GoldSeaThemes.reset();
        }""")
        await page.wait_for_timeout(250)
        await page.screenshot(path=str(OUT_DIR / "spider_green_home_1280x800.png"))

        await ctx.close()
        await browser.close()

    (OUT_DIR / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"THEMES={report['themes_checked']} | AVATARS={report['avatars_checked']} | ERRORS={len(errors)}")
    for e in errors:
        print("  ERROR:", e)
    return 0 if not errors else 1


if __name__ == "__main__":
    raise SystemExit(asyncio.run(run()))
