# ShopSense AI — 4-Minute Demo Script (Issue #14)

**Target duration:** ~4:00 minutes (final recording must be 3–5 minutes) ·
**URL:** https://shopsense.asaleh.dev · **API:** https://api.shopsense.asaleh.dev/health
**Before recording:** open the site once a minute early — the Render free-tier API can take 30–60 s to wake (the dashboard shows a warm-up banner and retries automatically). Prepare the batch CSV (see Part 3) on the desktop.

> Narration is written to be spoken, not read off a document. Pause briefly at each **[beat]** so the click/result can land. All numbers below were verified against the artifacts and re-checked live on 2026-12-13 (see `docs/presentation_evidence.md`).

## Recording requirements (mandatory, PR #32 review S5)

- **Resolution:** 1920×1080 capture. **Browser zoom:** at least 110%. **Cursor:** 150% size, high contrast.
- **Burned-in captions:** every section carries its caption for its whole segment, caption font **≥24 pt**, with this exact text:
  1. `1 · Analytics Overview & Segments`  2. `2 · Segments Explorer`  3. `3 · Single Prediction & SHAP`  4. `4 · Batch CSV Prediction`  5. `5 · What-If Simulator (Bonus 2)`  6. `6 · Smart AI Assistant (Bonus 1)`
- **Part 3 must state aloud:** the row count from the summary cards (**8 rows scored**) and the **elapsed seconds** from clicking *Score CSV* until results appear (read live — warm API ≈ a few seconds; after a cold start it can take 30–60 s, in which case cut the wait, do not narrate through it).
- **Part 4 (What-If) is the largest segment** — do not trim it to fix overruns; trim Part 1 scrolling instead. Total must stay **3–5 minutes**. Never record localhost.

---

## Part 1 — Analytics Overview & Segments (0:00–0:50)

| Time | Show / Click | Say (narration) |
|---|---|---|
| 0:00–0:08 | Landing page `/` (Overview), full screen | “This is ShopSense AI — purchase prediction and behavioural analytics for e-commerce sessions, running live.” |
| 0:08–0:24 | Slow scroll over KPI cards + monthly conversion chart | “The public dashboard opens on the dataset itself: 12,330 sessions, about 15.5% converting, and a clear November peak at 25.35% against February’s 1.6%.” |
| 0:24–0:35 | Click **Segments** in the left nav | “Next, behaviour — not just totals. We clustered sessions into three personas.” **[beat]** |
| 0:35–0:50 | Click through **Product Explorers → Deep Researchers → Quick Bouncers** cards | “Product Explorers browse a lot and buy sometimes… Deep Researchers read deeply and convert most… and Quick Bouncers leave almost immediately. These persona figures are **training-split means** — Deep Researchers convert at 23.8% on the training split, 27.65% on the held-out test split.” |

**Expected screen:** Overview KPIs/charts load from `/api/overview`; Segments page shows the three personas from `/api/segments`.

---

## Part 2 — Single Prediction & SHAP (0:50–1:35)

| Time | Show / Click | Say |
|---|---|---|
| 0:50–1:02 | Click **Predictor**; hover the form | “Now a single live session. I’ll score one visitor using the same 17 fields the model was trained on — page counts, durations, bounce and exit rates, PageValues, month, visitor type.” |
| 1:02–1:18 | Fill a mid-engagement session (e.g. defaults: ProductRelated 18, duration ~600 s, PageValues 5, Bounce 0.02, Exit 0.04, TrafficType 2); click **Predict** | “Click Predict — and the backend returns a probability, a risk band, the visitor’s persona, and the top reasons.” **[beat — let the result render]** |
| 1:18–1:35 | Point at the probability gauge, then the SHAP driver bars | “Notice the explanation is part of the answer, not an afterthought: these bars are SHAP values — how much each feature pushed this score up or down. PageValues is usually the strongest voice in the room.” |

**Expected screen:** `/predict` shows purchase probability, `will_purchase` at threshold 0.298329, persona, and top-5 SHAP drivers (from `POST /api/predict`).

---

## Part 3 — Batch Prediction (1:35–2:10)

| Time | Show / Click | Say |
|---|---|---|
| 1:35–1:45 | Click **Batch CSV** | “One session is a demo; a thousand is a business. Batch prediction takes a CSV with the same 17 columns.” |
| 1:45–2:00 | Upload the prepared demo CSV; click predict | “Each row is scored by the same saved pipeline — invalid rows are reported individually instead of failing the whole file.” **[beat]** |
| 2:00–2:10 | Scroll results: per-row probabilities + aggregate charts | “Eight rows scored — four predicted buyers, a 50% predicted conversion — in about **[state the seconds you just saw]** seconds. Who is likely to buy, in bulk, ready to prioritise outreach.” |

**Expected screen:** per-row results + summary charts from `POST /api/predict-batch`. Use the prepared sample **`docs/demo_batch.csv`** (verified mixed sample: 8 rows, 17 raw columns, no `Revenue`; live-tested — 8 scored, 0 rejected, 4 predicted buyers = 50.00%, 4 High / 4 Low, personas C0×4, C1×1, C2×3). Copy it to the recording desktop before the take; do not edit its values.

---

## Part 4 — Bonus 2: What-If Simulator (2:10–3:05)

| Time | Show / Click | Say |
|---|---|---|
| 2:10–2:20 | Click **What-If**; gesture at the on-screen disclaimer | “Bonus two: the What-If simulator. Read the warning with me — predictions reflect learned associations, not causation. We’ll test the model’s sensitivity, honestly.” |
| 2:20–2:40 | Click preset **Bounce Reduction**; show gauges + persona flip | “Scenario one: cut BounceRates from 0.15 to 0.01 and ExitRates 0.18 to 0.02. The model’s score jumps from 11.7% to 57.2% — plus 45.5 points — and the persona flips from Quick Bouncers to Product Explorers.” |
| 2:40–2:58 | Click preset **High-Value Discovery** | “Scenario two: raise PageValues from 0 to 25 and product time from 120 to 1500 seconds. Score goes 0.7% to 43% — driven mostly by PageValues, whose SHAP contribution swings from −1.03 to +3.71.” |
| 2:58–3:05 | Click preset **Peak-Season Returning Visitor** | “Scenario three is the honest one: a November weekend returning visitor scores *lower* — 56% down to 49.7%. That’s real model behaviour from the data, and we report it as-is.” |

**Expected screen (verified, `docs/bonus_verification.md` + live re-check 2026-12-13):** deltas **+45.5 pp**, **+42.3 pp**, **−6.3 pp**; baseline/modified gauges, persona-shift indicator, changed-inputs list, both SHAP top-5 charts and the shift table. Never say “this change *will* increase sales” — say “the *model* scores it higher”.

---

## Part 5 — Bonus 1: Smart AI Assistant (3:05–3:50)

| Time | Show / Click | Say |
|---|---|---|
| 3:05–3:15 | Click **Assistant** | “Bonus one: an analyst you can ask questions. But it is *grounded* — it may only cite numbers from seven deterministic tools over our project artifacts, and a verifier re-checks every figure before you see it.” |
| 3:15–3:28 | Ask Q1 (below), show answer + evidence drawer | “Which month converts highest? November — 25.35%, versus 15.47% overall. Every number there traces to a tool and an artifact you can inspect.” |
| 3:28–3:40 | Ask Q2 | “How did the best model compare with the baseline? LightGBM PR-AUC 0.7521 versus Logistic Regression’s 0.6534 — answered from the metrics file, not the model’s memory.” |
| 3:40–3:50 | Ask Q3 | “And which segment converts most? Deep Researchers — with the behaviour that defines them. If a question has no grounded answer, it refuses instead of guessing.” |

**The three verified questions (exact wording, `docs/assistant_verification.md`; Q1–Q3 also verified with live Gemini):**

1. *“Which month has the highest conversion rate and how does it compare to the overall average?”* → November **25.35%** (760/2,998) vs overall **15.47%** (1,908/12,330), **+9.88 pp**, **1.64×**; runner-up Oct 20.95%, lowest Feb 1.63%.
2. *“How did our best model perform compared to the Logistic Regression baseline on PR-AUC and F1?”* → LightGBM (raw, tuned) **PR-AUC 0.7521, F1 0.6920, ROC-AUC 0.9368** @ threshold 0.298329 vs Logistic Regression **0.6534 / 0.5356 / 0.8990** @ 0.5.
3. *“Which K-Means visitor segment converts the most, and what defines their browsing behaviour?”* → **Deep Researchers (C1)**, k=3, silhouette 0.3951; **23.8%** train conversion (440/1,849), 66.76 product pages, 2,628 s product time, PageValues 8.0954 — with the retrospective-PageValues disclosure.

**Fallback if Gemini pauses:** the same questions are answered deterministically from artifacts (`mode: fallback`) — keep narrating; do not apologise for the badge, explain it: “that badge means answers came straight from the verified artifacts.”

---

## Close (3:50–4:00)

| Time | Show / Click | Say |
|---|---|---|
| 3:50–4:00 | Return to Overview | “Prediction, segmentation, explanation, a grounded assistant, and an honest simulator — one saved pipeline behind all of it. Thank you.” |

---

## Recording checklist

- [ ] Open https://shopsense.asaleh.dev ≥1 minute before recording (API warm-up).
- [ ] `docs/demo_batch.csv` copied to the desktop (prepared, 17 raw columns, no `Revenue` — do not edit).
- [ ] Capture **1920×1080**, browser zoom **≥110%**, cursor **150%**, notifications off.
- [ ] Burned-in captions enabled (six section labels above, ≥24 pt) and timed to each Part.
- [ ] Rehearse Part 4 clicks once — sliders/presets fire only on click, nothing animates mid-drag.
- [ ] If anything errors live, fall back to the pre-recorded `docs/ShopSense_AI_Presentation.pdf` slide for that number and continue.
- [ ] Total cuts ≤ 5:00 — if Part 4 runs long, trim Part 1 scroll, not the non-causation disclaimer.
