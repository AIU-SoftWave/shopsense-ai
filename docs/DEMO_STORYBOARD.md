# ShopSense AI — Demo Storyboard (Issue #14)

Shot-by-shot companion to `docs/DEMO_SCRIPT.md`. Total target **≈4:00** (acceptable range 3:00–5:00). Record the **deployed public application** (https://shopsense.asaleh.dev) — never localhost.

**Recording requirements (mandatory):** 1920×1080 capture · browser zoom ≥110% · cursor 150% · burned-in captions ≥24 pt for all six sections (`1 · Analytics Overview & Segments`, `2 · Segments Explorer`, `3 · Single Prediction & SHAP`, `4 · Batch CSV Prediction`, `5 · What-If Simulator (Bonus 2)`, `6 · Smart AI Assistant (Bonus 1)`) · Part 3 states row count + elapsed runtime aloud · Part 4 (What-If) is the largest segment. Persona figures in Shot 4 are **training-split means** (test-split equivalents: C0 14.13%, C1 27.65%, C2 0.53%).

| Shot | Time | Screen / framing | Action (mouse) | Narration cue | Expected result on screen | Fallback |
|---|---|---|---|---|---|---|
| 1 | 0:00–0:08 | Full browser, Overview page | None (hold) | “…running live.” | KPI cards + charts from `/api/overview`; API status chip OK | If warm-up banner shows, wait silently — it auto-retries |
| 2 | 0:08–0:24 | Overview, scrolled to monthly chart | Slow scroll | “November peak… February’s 1.6%” | Monthly conversion bars; Nov highlighted | Point, don’t scroll further |
| 3 | 0:24–0:35 | Left nav → Segments | Click **Segments** | “…three personas” | `/segments` loads persona cards | — |
| 4 | 0:35–0:50 | Segments cards | Click C0 → C1 → C2 in turn | “…under half a percent convert” | Each persona’s defining stats + conversion | Hover instead of click if layout differs |
| 5 | 0:50–1:02 | Predictor form | Click **Predictor**; sweep over fields | “…same 17 fields” | 17-field form with dataset defaults | — |
| 6 | 1:02–1:18 | Predictor form + result panel | Set fields; click **Predict**; hold 2 s on result | “…probability, risk band, persona, top reasons” | Probability gauge, predicted class @0.298329, persona, top-5 SHAP bars | Re-click once; API wake-up can delay first call |
| 7 | 1:18–1:35 | SHAP bars close-up (zoom browser to 110% if needed) | Trace bar order top→bottom | “PageValues is usually the strongest voice” | Signed drivers: green increases, red decreases | Narrate from slide 8 of the deck |
| 8 | 1:35–1:45 | Batch CSV page | Click **Batch CSV** | “a thousand is a business” | Dropzone + column spec | — |
| 9 | 1:45–2:00 | Batch page, file selected | Upload `demo_batch.csv`; click predict | “…reported individually” | Progress → results table | Re-upload; check header has no `Revenue` column |
| 10 | 2:00–2:10 | Batch results + charts | Scroll results; state row count (8 scored, 4 buyers) and elapsed seconds from the Score click aloud | “…ready to prioritise outreach” | Summary cards: Rows scored 8 · Predicted buyers 4 · 50.00% · 4 High / 4 Low | If cold start stalls >30 s, cut and restart the batch from a warm page |
| 11 | 2:10–2:20 | What-If page, disclaimer visible | Click **What-If**; pause on disclaimer | “Read the warning with me” | `/what-if` with sliders + non-causation note | — |
| 12 | 2:20–2:40 | What-If results | Click preset **Bounce Reduction** | “11.7% to 57.2% — plus 45.5 points” | Gauges 0.1167→0.5719; persona Quick Bouncers (C2) → Product Explorers (C0); delta +45.5 pp | Values are deterministic — if different, stop and re-check (see evidence file) |
| 13 | 2:40–2:58 | What-If results | Click preset **High-Value Discovery** | “0.7% to 43%” | 0.0070→0.4295; delta +42.3 pp; persona unchanged (C0→C0) | — |
| 14 | 2:58–3:05 | What-If results | Click preset **Peak-Season Returning Visitor** | “…scores *lower* — we report it as-is” | 0.5601→0.4969; delta −6.3 pp; prediction still purchase | — |
| 15 | 3:05–3:15 | Assistant page | Click **Assistant** | “grounded — verifier re-checks every figure” | Chat UI, suggested prompts, mode badge | — |
| 16 | 3:15–3:28 | Chat transcript | Type/paste Q1; send; open evidence drawer | “November — 25.35%” | Grounded answer: Nov 25.35% (760/2,998) vs 15.47%, +9.88 pp, 1.64×; sources listed | Fallback mode answers identically from artifacts |
| 17 | 3:28–3:40 | Chat transcript | Send Q2 | “LightGBM 0.7521 vs 0.6534” | PR-AUC/F1 comparison from `metrics.json` | Suggested-prompt chip if typing stalls |
| 18 | 3:40–3:50 | Chat transcript | Send Q3 | “Deep Researchers… defines them” | C1 segment answer incl. retrospective PageValues disclosure | — |
| 19 | 3:50–4:00 | Overview (nav click) | Click **Overview**; hold | “Thank you.” | Landing view | Fade out |

## Exact on-screen values to verify while recording

- **What-If S1:** 0.116701 → 0.571914, Δ +0.455213 (+45.5 pp), Quick Bouncers (C2) → Product Explorers (C0)
- **What-If S2:** 0.007002 → 0.429518, Δ +0.422516 (+42.3 pp), C0 → C0
- **What-If S3:** 0.560057 → 0.496867, Δ −0.063190 (−6.3 pp), C0 → C0
- **Assistant Q1:** November 25.35% vs 15.47% overall
- **Assistant Q2:** PR-AUC 0.7521 vs 0.6534; F1 0.6920 vs 0.5356
- **Assistant Q3:** Deep Researchers (C1) 23.8% train / 27.65% test

Sources: `docs/bonus_verification.md`, `docs/assistant_verification.md`; live re-verified 2026-12-13 against https://api.shopsense.asaleh.dev (see `docs/presentation_evidence.md`).

## Pre-flight (15 min before the take)

1. `curl https://api.shopsense.asaleh.dev/health` → expect `"status":"ok"`, `"models_loaded":true`.
2. Open `/what-if` and `/assistant` once so any cold start happens off-camera.
3. `docs/demo_batch.csv` copied to the desktop (prepared and committed: 17 raw columns, 8 rows from the dataset, valid values within schema bounds — do not edit).
4. Close unrelated tabs/apps; disable OS notifications; set browser zoom ≥110% for the whole take; cursor 150%; burned-in captions on (≥24 pt, six section labels); capture at 1920×1080.
5. One dry run with a timer — if over 4:30, trim Shot 2 scroll and Shot 10 scroll first. **Never trim the Shot 11 disclaimer.**
