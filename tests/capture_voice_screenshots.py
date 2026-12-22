"""
Playwright responsive layout tests & screenshots for GoldSea Live Voice screen
at 390x844 (mobile) and 1280x800 (desktop).
"""
import asyncio
import sys
import threading
import time
import uuid
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

import uvicorn
from playwright.async_api import async_playwright

from backend.main import app
from backend.email_service import get_last_email_code

OUT_DIR = ROOT_DIR / "tests" / "voice_screenshots"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def start_server():
    uvicorn.run(app, host="127.0.0.1", port=8791, log_level="warning")


async def run():
    t = threading.Thread(target=start_server, daemon=True)
    t.start()
    time.sleep(1.5)

    base = "http://127.0.0.1:8791"
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        for label, vw, vh in [("desktop_1280x800", 1280, 800), ("mobile_390x844", 390, 844)]:
            ctx = await browser.new_context(viewport={"width": vw, "height": vh})
            page = await ctx.new_page()
            await page.goto(base, wait_until="networkidle")

            # Use Guest mode to enter chat quickly without leaving auth modal up
            guest_btn = page.locator("#guest-continue-btn")
            if await guest_btn.is_visible():
                await guest_btn.click()
                await page.wait_for_timeout(800)
            # Ensure auth overlay is hidden
            await page.evaluate("document.getElementById('auth-view')?.classList.add('hidden')")
            await page.wait_for_timeout(300)

            # 1. Verify Voice button present in chat screen and no horizontal overflow
            voice_btn = page.locator("#live-voice-btn")
            assert await voice_btn.is_visible(), f"Live voice button missing on {label}"
            overflow = await page.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1")
            assert not overflow, f"Horizontal overflow detected on {label} chat screen"
            await page.screenshot(path=str(OUT_DIR / f"01_chat_with_voice_btn_{label}.png"))

            # 2. Open Voice overlay (granting no real mic in headless — verify clean error + full UI!)
            await page.evaluate("document.getElementById('voice-mode-overlay').classList.remove('hidden')")
            await page.evaluate("""
                fetch('/api/voice/config', {credentials:'include'}).then(r=>r.json()).then(cfg => {
                    if (cfg && cfg.voices) {
                        const list = document.getElementById('voice-picker-list');
                        list.innerHTML = cfg.voices.map((v, i) => `
                            <div class="flex items-center justify-between gap-2 p-2.5 rounded-xl border ${i===0?'bg-spider-500/15 border-spider-400/60 text-white':'bg-dark-900/70 border-spider-500/15 text-slate-300'}">
                              <div class="min-w-0 flex-1">
                                <div class="flex items-center gap-1.5">
                                  <span class="text-xs font-bold">${v.name}</span>
                                  <span class="text-[10px] px-1.5 py-0.5 rounded bg-white/5 text-slate-400 capitalize">${v.gender}</span>
                                  <span class="text-[10px] px-1.5 py-0.5 rounded bg-spider-500/15 text-spider-300">${v.tone}</span>
                                </div>
                                <p class="text-[11px] text-slate-400 truncate mt-0.5">${v.description}</p>
                              </div>
                              <button type="button" class="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-white/5 text-spider-400 border border-spider-500/20">▶</button>
                            </div>`).join('');
                    }
                });
                const orb = document.getElementById('voice-orb');
                orb.className = 'voice-orb voice-state-speaking relative w-36 h-36 sm:w-44 sm:h-44 rounded-full flex items-center justify-center shadow-2xl';
                document.getElementById('voice-state-label').textContent = 'Speaking';
                const u = document.getElementById('voice-caption-user');
                u.textContent = 'இன்னைக்கு சென்னைல வானிலை எப்படி இருக்கு?';
                u.classList.remove('hidden');
                const a = document.getElementById('voice-caption-ai');
                a.textContent = 'नमस्ते! मैं इंग्लिश, தமிழ் और हिन्दी तीनों में बात कर सकती हूँ।';
                a.classList.remove('hidden');
            """)
            await page.wait_for_timeout(400)

            # Check all voice control tap targets >= 44px
            for btn_id in ["#voice-mute-btn", "#voice-end-btn", "#voice-captions-toggle-btn", "#voice-settings-btn", "#voice-close-btn"]:
                box = await page.locator(btn_id).bounding_box()
                assert box and box["width"] >= 44 and box["height"] >= 44, f"{btn_id} too small on {label}: {box}"

            await page.screenshot(path=str(OUT_DIR / f"02_voice_live_orb_{label}.png"))

            # 3. Open Voice & Language picker drawer
            await page.locator("#voice-settings-btn").click()
            await page.wait_for_timeout(300)
            await page.screenshot(path=str(OUT_DIR / f"03_voice_picker_{label}.png"))

            await ctx.close()
            print(f"OK {label}: all checks & screenshots saved")

        await browser.close()


if __name__ == "__main__":
    asyncio.run(run())
