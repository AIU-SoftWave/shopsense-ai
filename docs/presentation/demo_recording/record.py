"""Record the ShopSense demo against the live site.

Headed Chromium (kiosk, 125% zoom) on an Xvfb display, captured by ffmpeg x11grab.
Writes raw.mp4, marks.json (section start offsets) and observed.json (on-screen text).
"""
import asyncio, json, math, os, subprocess, sys, time
from pathlib import Path
from playwright.async_api import async_playwright

BASE = "https://shopsense.asaleh.dev"
OUT = Path(sys.argv[1]); CSV = sys.argv[2]
W, H, ZOOM = 1920, 1000, 1.25
Q = [
    "Which month has the highest conversion rate and how does it compare to the overall average?",
    "How did our best model perform compared to the Logistic Regression baseline on PR-AUC and F1?",
    "Which K-Means visitor segment converts the most, and what defines their browsing behaviour?",
]
CURSOR = """(() => {
  const place = (x, y) => { const c = document.getElementById('__cur'); if (c) c.style.transform = `translate(${x - 4}px, ${y - 3}px)`; };
  const add = () => {
    if (document.getElementById('__cur')) return;
    const c = document.createElement('div'); c.id = '__cur';
    c.innerHTML = '<svg width="36" height="36" viewBox="0 0 24 24"><path d="M3 2 L3 20 L8 15.5 L11.5 22 L14.5 20.6 L11 14 L18 14 Z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    Object.assign(c.style, {position: 'fixed', left: '0', top: '0', zIndex: '2147483647', pointerEvents: 'none', filter: 'drop-shadow(0 1px 1px rgba(0,0,0,.35))'});
    document.documentElement.appendChild(c);
    const p = window.__curPos || {x: -60, y: -60}; place(p.x, p.y);
  };
  document.addEventListener('mousemove', e => { window.__curPos = {x: e.clientX, y: e.clientY}; place(e.clientX, e.clientY); }, true);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add); else add();
})();"""
SCROLL = """([y, ms]) => new Promise(r => {
  const max = document.documentElement.scrollHeight - innerHeight; y = Math.max(0, Math.min(y, max));
  const s = scrollY, d = y - s, t0 = performance.now();
  const f = t => { const k = Math.min(1, (t - t0) / ms); const e = k < .5 ? 2*k*k : 1 - Math.pow(-2*k + 2, 2) / 2;
    scrollTo(0, s + d * e); k < 1 ? requestAnimationFrame(f) : r(); };
  requestAnimationFrame(f); })"""

marks, observed, mouse = {}, {}, [W / ZOOM / 2, H / ZOOM / 2]
t_rec = None

def mark(name):
    marks[name] = round(time.monotonic() - t_rec, 2)
    print(f"{marks[name]:7.2f}s  {name}", flush=True)

async def hold(s): await asyncio.sleep(s)

async def glide(pg, x, y, ms=700):
    x0, y0 = mouse; n = max(8, int(ms / 16))
    for i in range(1, n + 1):
        k = i / n; e = 1 - math.pow(1 - k, 3)
        await pg.mouse.move(x0 + (x - x0) * e, y0 + (y - y0) * e); await asyncio.sleep(ms / 1000 / n)
    mouse[:] = [x, y]

async def glide_to(pg, loc, ms=700, dx=0.5, dy=0.5):
    await loc.wait_for(state="visible", timeout=60000)
    b = await loc.bounding_box()
    await glide(pg, b["x"] + b["width"] * dx, b["y"] + b["height"] * dy, ms)

async def click(pg, loc, ms=700):
    await glide_to(pg, loc, ms); await hold(0.25)
    await pg.mouse.down(); await asyncio.sleep(0.08); await pg.mouse.up()

async def scroll_y(pg, y, ms=1400): await pg.evaluate(SCROLL, [y, ms])

async def scroll_to(pg, loc, offset=80, ms=1400):
    await loc.wait_for(state="attached", timeout=60000)
    top = await loc.evaluate("e => e.getBoundingClientRect().top + scrollY")
    await scroll_y(pg, top - offset, ms)

async def nav(pg, href, ready):
    await click(pg, pg.locator(f'nav a[href="{href}"]').first)
    await pg.wait_for_url(BASE + href)
    await pg.wait_for_load_state("networkidle")
    await pg.locator(ready).first.wait_for(state="visible", timeout=60000)

def main_text(pg): return pg.evaluate("() => document.querySelector('main').innerText")

async def run():
    global t_rec
    env = dict(os.environ, DISPLAY=":99")
    xvfb = subprocess.Popen(["Xvfb", ":99", "-screen", "0", f"{W}x{H}x24", "-nolisten", "tcp"])
    await asyncio.sleep(1.5)
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(
            str(OUT / "profile"), headless=False, no_viewport=True, env=env,
            ignore_default_args=["--enable-automation"],
            args=["--kiosk", f"--force-device-scale-factor={ZOOM}", f"--window-size={round(W / ZOOM)},{round(H / ZOOM)}", "--window-position=0,0",
                  "--disable-infobars", "--no-first-run", "--disable-features=Translate"])
        await ctx.add_init_script(CURSOR)
        pg = ctx.pages[0] if ctx.pages else await ctx.new_page()
        await pg.goto(BASE + "/", wait_until="networkidle")
        await pg.locator("text=Monthly conversion trend").wait_for(state="visible", timeout=60000)
        await pg.mouse.move(*mouse); await hold(1.5)
        observed["overview"] = await main_text(pg)

        ff = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "x11grab", "-draw_mouse", "0", "-framerate", "30",
                               "-video_size", f"{W}x{H}", "-i", ":99.0", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "12",
                               "-pix_fmt", "yuv420p", str(OUT / "raw.mp4")], stdin=subprocess.PIPE, env=env)
        t_rec = time.monotonic()
        try:
            # 1 · Overview
            mark("1 overview"); await hold(7)
            await glide_to(pg, pg.locator("text=Sessions analysed").first, 1200); await hold(2)
            await scroll_to(pg, pg.locator("h2:has-text('Monthly conversion trend'), h3:has-text('Monthly conversion trend')").first, 110, 2500)
            await hold(2)
            await glide_to(pg, pg.locator("text=Monthly conversion trend").first, 900, 0.9, 6); await hold(8)

            # 2 · Segments
            mark("2 segments"); await nav(pg, "/segments", "text=Deep Researchers (C1)"); await hold(3)
            await scroll_to(pg, pg.locator("text=Product Explorers (C0)").first, 140, 2000); await hold(1)
            observed["segments"] = await main_text(pg)
            for name in ["Product Explorers (C0)", "Deep Researchers (C1)", "Quick Bouncers (C2)"]:
                await glide_to(pg, pg.locator(f"text={name}").first, 900); await hold(4.5)

            # 3 · Predictor
            mark("3 predict"); await nav(pg, "/predict", "button:has-text('Run prediction')"); await hold(2)
            for f in ["Administrative", "ProductRelated", "ProductRelated_Duration", "BounceRates", "ExitRates"]:
                await glide_to(pg, pg.locator(f"[name='{f}'], #{f}").first, 650); await hold(0.4)
            for f, v in [("PageValues", "5"), ("BounceRates", "0.02"), ("ExitRates", "0.04")]:
                loc = pg.locator(f"[name='{f}'], #{f}").first
                await scroll_to(pg, loc, 300, 700)
                await click(pg, loc, 600); await pg.keyboard.press("Control+A")
                await loc.press_sequentially(v, delay=140); await hold(0.6)
            run_btn = pg.get_by_role("button", name="Run prediction")
            await scroll_to(pg, run_btn, 500, 1200)
            await click(pg, run_btn)
            await pg.wait_for_function("() => !document.body.innerText.includes('Running classifier') && document.body.innerText.includes('Likelihood band')", timeout=90000)
            await scroll_to(pg, pg.locator("text=Prediction result").first, 90, 1600); await hold(5)
            observed["predict"] = await main_text(pg)
            await scroll_to(pg, pg.locator("text=SHAP drivers").first, 90, 1800)
            await glide_to(pg, pg.locator("text=SHAP drivers").first, 800); await hold(10)

            # 4 · Batch
            mark("4 batch"); await nav(pg, "/batch", "button:has-text('Score CSV')"); await hold(3)
            await glide_to(pg, pg.locator("text=Drag and drop a CSV here").first, 900); await hold(1)
            await pg.set_input_files("#batch-file", CSV)
            await pg.locator("text=demo_batch.csv").first.wait_for(state="visible"); await hold(2)
            score = pg.get_by_role("button", name="Score CSV")
            await glide_to(pg, score, 700); await hold(0.25)
            t0 = time.monotonic(); await pg.mouse.down(); await pg.mouse.up()
            await pg.wait_for_function("() => document.body.innerText.includes('Rows scored') && !document.body.innerText.includes('Validating rows')", timeout=90000)
            observed["batch_elapsed_s"] = round(time.monotonic() - t0, 2)
            await hold(1)
            await scroll_to(pg, pg.locator("text=Rows scored").first, 120, 1600); await hold(6)
            observed["batch"] = await main_text(pg)
            await scroll_to(pg, pg.locator("text=Predicted conversion summary").first, 90, 1600); await hold(5)
            await scroll_to(pg, pg.locator("text=Scored preview").first, 90, 1600); await hold(6)

            # 5 · What-If
            mark("5 whatif"); await nav(pg, "/what-if", "text=Scenario 1"); await hold(1.5)
            note = pg.locator("text=not causation").first
            await scroll_to(pg, note, 300, 1200); await glide_to(pg, note, 900); await hold(7)
            last = ""
            for i, (btn, extra) in enumerate([("Scenario 1", False), ("Scenario 2", True), ("Scenario 3", False)]):
                await scroll_to(pg, pg.locator("text=One-click preset scenarios").first, 90, 1300); await hold(0.5)
                await click(pg, pg.get_by_role("button", name=btn))
                await pg.wait_for_function("prev => { const m = document.body.innerText.match(/Probability delta: [^\\n]+/); return m && m[0] !== prev; }", arg=last, timeout=90000)
                await pg.wait_for_load_state("networkidle")
                last = await pg.evaluate("() => document.body.innerText.match(/Probability delta: [^\\n]+/)[0]")
                await scroll_to(pg, pg.locator("text=Comparison results").first, 90, 1500)
                await glide_to(pg, pg.locator("text=Probability delta").first, 900); await hold(11)
                observed[f"whatif_{i + 1}"] = await main_text(pg)
                if extra:
                    await scroll_to(pg, pg.locator("text=Feature driver shifts").first, 90, 1500); await hold(6)

            # 6 · Assistant
            mark("6 assistant"); await nav(pg, "/assistant", "#assistant-question"); await hold(3)
            box = pg.locator("#assistant-question")
            for qi, q in enumerate(Q):
                n0 = await pg.locator("summary:has-text('Inspect grounded evidence')").count()
                await box.evaluate("e => e.scrollIntoView({block: 'center', behavior: 'smooth'})"); await hold(1)
                await click(pg, box); await box.press_sequentially(q, delay=32); await hold(0.6)
                await click(pg, pg.get_by_role("button", name="Ask assistant"), 500)
                await pg.wait_for_function("n => document.querySelectorAll('summary').length > n && [...document.querySelectorAll('summary')].filter(s => s.innerText.includes('Inspect grounded evidence')).length > n", arg=n0, timeout=120000)
                await pg.wait_for_load_state("networkidle"); await hold(0.5)
                summ = pg.locator("summary:has-text('Inspect grounded evidence')").nth(n0)
                await summ.evaluate("e => e.closest('article, li, div').scrollIntoView({block: 'center', behavior: 'smooth'})"); await hold(1.2)
                if qi == 0:
                    await click(pg, summ, 700); await hold(1)
                    await summ.evaluate("e => e.parentElement.scrollIntoView({block: 'center', behavior: 'smooth'})"); await hold(6)
                else:
                    await glide_to(pg, summ, 800); await hold(7 if qi == 1 else 8)
                observed[f"assistant_{qi + 1}"] = await main_text(pg)

            # Close
            mark("7 close"); await nav(pg, "/", "text=Sessions analysed"); await scroll_y(pg, 0, 600)
            await glide(pg, W / ZOOM * 0.62, H / ZOOM * 0.45, 900); await hold(9)
            mark("end")
        finally:
            ff.communicate(b"q", timeout=60)
            (OUT / "marks.json").write_text(json.dumps(marks, indent=1))
            (OUT / "observed.json").write_text(json.dumps(observed, indent=1, ensure_ascii=False))
            await ctx.close()
            xvfb.terminate()

asyncio.run(run())
