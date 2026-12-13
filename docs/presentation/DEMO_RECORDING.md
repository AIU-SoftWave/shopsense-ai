# Demo video: how it was recorded

`docs/presentation/demo_video.mp4` is the recorded demo for Issue #14. It follows `docs/DEMO_SCRIPT.md` and
`docs/DEMO_STORYBOARD.md` shot by shot against the deployed site, https://shopsense.asaleh.dev. It was
recorded on 13 December 2026.

| Property | Value |
|---|---|
| Duration | 4:34.2 (274.2 s) |
| Resolution | 1920 × 1080 |
| Video | H.264 High profile, yuv420p, 30 fps constant, 8,226 frames, `+faststart` |
| Audio | none (silent: narration is spoken live or dubbed from `DEMO_SCRIPT.md`) |
| File size | 15,574,502 bytes (14.9 MiB) |
| SHA-256 | `34ee91d9639d22ea805c292aab74841ccc00c0917417ac92ca6f6423559970cc` |

## Section start times

Each caption starts on the frame where the app's route changes (the active nav pill moves). The script
`pagecut.py` detects that frame in the raw capture.

| Caption | Starts | Length |
|---|---|---|
| 1 · Analytics Overview & Segments | 0:00.00 | 26.0 s |
| 2 · Segments Explorer | 0:25.96 | 26.5 s |
| 3 · Single Prediction & SHAP | 0:52.46 | 41.4 s |
| 4 · Batch CSV Prediction | 1:33.81 | 33.2 s |
| 5 · What-If Simulator (Bonus 2) | 2:07.01 | 72.8 s (largest segment) |
| 6 · Smart AI Assistant (Bonus 1) | 3:19.85 | 63.1 s |
| Close (Overview, no section caption) | 4:22.99 | 11.2 s |

## How it was recorded

- **Browser:**
  - Playwright 1.66.0 drives its bundled Chromium (build 1259), headed, in kiosk mode, so no tab strip, address bar or localhost bar exists to leak.
  - It runs on an Xvfb display of 1920 × 1000.
  - Zoom is 125% through `--force-device-scale-factor=1.25`, which gives the page a 1536 × 800 CSS-pixel viewport filling the 1920 × 1000 frame.
- **Capture:**
  - ffmpeg `x11grab` records that display at 30 fps straight to near-lossless H.264 (`-crf 12`).
  - The final encode pads the frame to 1920 × 1080 with an 80 px strip in deck ink (#16181D).
  - The captions and the live URL sit in that strip, so they never cover the interface.
- **Captions:**
  - Section labels are Archivo SemiBold at 38 px on a 1080 px frame, about 28 pt; the brief's floor is 24 pt.
  - They are colour #FBFAF7 on #16181D.
  - The live URL is IBM Plex Mono at 32 px, colour #B9BEC6, and is visible in every frame, including the first and last.
  - Fonts come from `docs/report/fonts/`; the ffmpeg log confirms libass loaded `Archivo-SemiBold` and `IBMPlexMono-Regular`.
- **Cursor:**
  - The X display has no visible system cursor, so `record.py` injects a 36 CSS-pixel arrow (45 px on screen, about 150% of a standard pointer).
  - The arrow follows Playwright's real mouse events.
  - Every click is a visible glide to the element, followed by a press.
- **Waits:**
  - Every navigation waits for `networkidle` and then for the element the shot shows.
  - Every result waits on a real condition:
    - predictor: the "Likelihood band" result
    - batch: "Rows scored", with the spinner gone
    - What-If: the "Probability delta" text changing
    - assistant: a new "Inspect grounded evidence" drawer
  - Pauses after a condition is met only pace the shot to the storyboard.
- **Typing:** the three assistant questions are typed at 32 ms per character, and the predictor values at 140 ms per character.
- **Warm-up:** `GET https://api.shopsense.asaleh.dev/health` returned 200 in 0.55 s immediately before the take.

## Commands

The environment is Ubuntu under WSL with ffmpeg 8.0.1 and Xvfb, and a Python venv holding `playwright==1.66.0` and `numpy`.
Run the commands from `docs/presentation/demo_recording/`.

```bash
python -m playwright install --with-deps chromium
curl -s -o /dev/null -w "%{http_code} %{time_total}s\n" https://api.shopsense.asaleh.dev/health

mkdir -p /tmp/take
# 1. Record (starts Xvfb :99, drives the site, writes raw.mp4, marks.json, observed.json)
python record.py /tmp/take ../../demo_batch.csv

# 2. Section start = route change in the capture
python pagecut.py /tmp/take/raw.mp4 /tmp/take/marks.json cuts.json

# 3. Caption file
python captions.py cuts.json captions.ass

# 4. Final encode: pad to 1080, burn in captions, H.264
ffmpeg -i /tmp/take/raw.mp4 \
  -vf "pad=1920:1080:0:0:color=0x16181D,subtitles=captions.ass:fontsdir=../../report/fonts" \
  -c:v libx264 -preset slow -crf 22 -tune stillimage -pix_fmt yuv420p -r 30 \
  -movflags +faststart -an ../demo_video.mp4

# 5. Check
ffprobe -v error -select_streams v:0 \
  -show_entries stream=codec_name,profile,width,height,pix_fmt,avg_frame_rate,nb_frames \
  -show_entries format=duration,size -of default=nw=1 ../demo_video.mp4
```

`cuts.json` and `captions.ass` in this folder are the ones used for the committed video. `marks.json` holds the
script's own section marks; each falls about one second before the route change, while the cursor is still
moving to the nav link.

## Values on screen

These values were read from the page text during the take (`observed.json`) and checked against
`docs/presentation_evidence.md` and the storyboard.

| Shot | On screen | Expected |
|---|---|---|
| Overview | 12,205 sessions · 15.63% · PR-AUC 0.752 | same |
| Segments | C0 14.99% · C1 23.80% (440 of 1,849) · C2 0.44% (train-split means) | same |
| Predictor | PageValues 5, BounceRates 0.02, ExitRates 0.04, other fields default: 32.3%, predicted purchase at 29.83%, band High, Product Explorers (C0), top-5 SHAP | form and result as described in the script |
| Batch (`docs/demo_batch.csv`) | 8 scored · 8 received, 0 rejected · 4 predicted buyers · 50.00% · High 4 / Low 4 · C0×4, C1×1, C2×3 | same |
| What-If 1 | 11.67% to 57.19%, +45.5 pp, Quick Bouncers (2) to Product Explorers (0) | 0.116701 to 0.571914, +45.5 pp |
| What-If 2 | 0.70% to 42.95%, +42.3 pp, C0 to C0; PageValues SHAP −1.0269 to +3.7128 | 0.007002 to 0.429518, +42.3 pp; −1.03 to +3.71 |
| What-If 3 | 56.01% to 49.69%, −6.3 pp, C0 to C0 | 0.560057 to 0.496867, −6.3 pp |
| Assistant Q1 (Gemini) | November 25.35% (760/2,998) vs 15.47%, +9.88 pp, 1.64× | same |
| Assistant Q2 (Gemini) | PR-AUC 0.7521 vs 0.6534; F1 0.692 vs 0.5356 | same |
| Assistant Q3 (Gemini) | Deep Researchers (Cluster 1), 23.80% train, 27.65% test, retrospective-PageValues caveat | same headline (see note) |

- **Batch timing:** scoring took 0.25 s from the *Score CSV* click to the results; the API was warm. For Part 3, the narrator says "eight rows scored, in under a second".
- **Q3's behaviour figures:**
  - The live answer quotes C1's test-split behaviour means from `cluster_profiles.json` `test_clusters[1]`: 65.5983 product pages, 2,634.39 s and PageValues 10.71.
  - The storyboard lists the train-split means: 66.76 pages, 2,628 s and 8.0954.
  - Both are grounded in the artifact, and the narration quotes only the 23.8% / 27.65% headline.
- **No dev server:** no page text in the take contains `localhost`, `127.0.0.1` or a dev-server port. Every navigation was confirmed against `https://shopsense.asaleh.dev` with `wait_for_url`.

## Where the recording differs from the storyboard

- **Narration:** none is recorded. The video carries the shots and the six captions. The words in `DEMO_SCRIPT.md` are spoken over it live or dubbed.
- **Length:** 4:34 against the ~4:00 target. It is inside the required 3:00–5:00. The What-If segment is the longest, as required.
- **Frame:**
  - The page fills 1920 × 1000, and the bottom 80 px is the caption strip, so no caption covers the interface.
  - Zoom is 125% rather than the 110% minimum.
- **Shot 4:** the persona cards are not clickable, so the cursor rests on each one in turn (the storyboard's fallback).
- **Shot 13:** after Scenario 2's gauges, the shot scrolls to the *Feature driver shifts* table on the same page, to show the PageValues SHAP swing the narration quotes.
- **Shot 16:** the evidence drawer is opened for Q1 only. Q2 and Q3 show their drawers closed.
- **Close:** it carries no section caption. The URL stays in the strip.
