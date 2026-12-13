# Presentation Evidence — Issue #14 (Final Presentation, Demo & Q&A)

Every number in `ShopSense_AI_Presentation.pptx/.pdf`, `DEMO_SCRIPT.md`, `DEMO_STORYBOARD.md`, and `QA_PREP.md` traces to a source below. Anything not traceable is marked **[NEEDS VERIFICATION]**.

## Sources inspected

| Source | Used for |
|---|---|
| `ppt-master-main/ppt-master-main/AGENTS.md`, `skills/ppt-master/SKILL.md`, `workflows/routing.md`, `workflows/generate-pptx.md`, `references/shared-standards-core.md`, `references/strategist.md`, `templates/design_spec_reference.md`, `templates/spec_lock_reference.md` | Mandatory presentation design/production workflow (route: Generate PPTX, Default; attribution guard passed, exit 0) |
| `README.md` (on `main` @ `5e28f43`) | Course AIE323, AIU, live URLs, deployment topology, cold-start behaviour |
| `artifacts/eda_summary.json` | Dataset KPIs, monthly/visitor/PageValues conversion rates |
| `artifacts/preprocessing_summary.json` | Dedup, split, shapes, engineered features, pipeline, leakage notes |
| `artifacts/metrics.json` | Winner/baseline metrics, CV comparison (12 runs), ablation, global SHAP, split sizes |
| `artifacts/cluster_profiles.json` | k=3, silhouette curve, persona profiles (train/test), retrospective disclosure |
| `artifacts/feature_schema.json` | 17 raw input columns, bounds/defaults, stored What-If presets |
| `docs/bonus_verification.md` (PR #29) | What-If API semantics, 3 verified preset outputs, SHAP shifts |
| `docs/assistant_verification.md` (PR #28) | Grounded Q&A table Q1–Q6, grounding architecture, verifier limitations |
| `docs/ShopSense_AI_Report.pdf` source (`docs/report/report.html` §6) | Limitations L1–L5, prioritised future-work plan |
| `src/preprocessing.py`, `src/export_artifacts.py` | Feature formulas, pipeline, SMOTE/weighted strategy implementation |
| `backend/app/main.py`, `backend/app/services/ml_service.py` | Routes: `/health`, `/api/overview`, `/api/segments`, `/api/predict`, `/api/predict-batch`, `/api/what-if`, `/api/chat` |
| `frontend/src/app/*/page.tsx` | Routes: `/`, `/segments`, `/predict`, `/batch`, `/what-if`, `/assistant` |
| Live site `https://shopsense.asaleh.dev` + API `https://api.shopsense.asaleh.dev/health` | Deployment check (below) |
| GitHub API: PR #28 (Assistant, merged), PR #29 (What-If, merged) | Integration prerequisite: both merged into `main` before this branch was created |

## Metrics used and their sources

| Metric / fact | Value | Source location |
|---|---|---|
| Raw / dedup rows; duplicates removed | 12,330 / 12,205; 125 | `eda_summary.json:dataset_kpis`; `preprocessing_summary.json:dataset` |
| Raw conversion; buyers | 15.47%; 1,908 | `eda_summary.json:dataset_kpis` |
| Missing values | 0 | `preprocessing_summary.json:dataset.missing_values` |
| Split | 80/20, stratified, seed 42; 9,764 / 2,441 | `preprocessing_summary.json:split` |
| Model matrix | 80 cols (16 numeric + 64 one-hot); 6 engineered features | `preprocessing_summary.json:shapes,features` |
| Preprocessing | RobustScaler + OneHotEncoder(`ignore`), pipeline-fitted | `preprocessing_summary.json:pipeline` |
| PageValues split conversion | 3.85% (370/9,600) vs 56.34% (1,538/2,730) | `eda_summary.json:pagevalues_split` |
| Monthly conversion (Nov peak, Feb low) | 25.35% (760/2,998); 1.63% (3/184) | `eda_summary.json:by_month` |
| Visitor-type conversion | New 24.91%; Returning 13.93% | `eda_summary.json:by_visitor_type` |
| Winner | LightGBM (raw, tuned), CV PR-AUC 0.7495 | `metrics.json:winner` |
| Held-out winner @0.298329 | PR-AUC 0.7521, ROC-AUC 0.9368, P 0.6340, R 0.7618, F1 0.6920, Acc 0.8939 | `metrics.json:winner.heldout_at_oof_threshold` |
| Confusion @OOF | TN 1,891 FP 168 FN 91 TP 291 | `metrics.json:winner.confusion_matrix_at_oof` |
| LR baseline @0.5 | PR-AUC 0.6534, ROC-AUC 0.8990, F1 0.5356 | `metrics.json:baseline` |
| CV comparison (12 runs) | e.g. LightGBM-raw 0.7434, LightGBM-SMOTE 0.7347, LR-raw 0.6347 | `metrics.json:cv_comparison` |
| PageValues ablation | PR-AUC 0.7521→0.3739 (Δ−0.3782); F1 0.6920→0.4565 (Δ−0.2355); ROC Δ−0.1427 | `metrics.json:pagevalues_ablation` |
| Global SHAP top-5 | PageValues 1.50488, Month_May 0.7125, Month_Nov 0.31771, Month_Mar 0.29757, ExitRates 0.24717 | `metrics.json:top_global_shap_features` |
| K-Means | k=3, silhouette 0.3951 (k=2…8 curve); 9 behavioural features | `cluster_profiles.json:selected_k,selection_curve,behavioral_features` |
| Personas (train) | C0 Product Explorers 14.99% (7,226); C1 Deep Researchers 23.8% (1,849); C2 Quick Bouncers 0.44% (689) | `cluster_profiles.json:train_clusters` |
| Retrospective disclosure | PageValues is a clustering input; gaps partly definitional | `cluster_profiles.json:retrospective_disclosure` |
| Limitations L1–L5 + future plan | as listed on slide 10 | `docs/report/report.html` §6 (final report) |

## Figures in the deck

Charts are inline SVG drawn at true data scale; screenshots are genuine captures of the live app, cropped but never redrawn.

- S2: screenshot, the overview KPI band (12,205 sessions, 15.63%, PR-AUC 0.752, 3 segments), cropped from `screenshots/overview.png`
- S3: monthly conversion columns (SVG); the PageValues split is stated in the caption — `eda_summary.json`
- S5: ablation grouped bars (PR-AUC, ROC-AUC, F1 with and without PageValues) (SVG) — `metrics.json`
- S6: stage table (strategy selection, tuning, held-out test, LR baseline, no-skill floor) — `metrics.json`
- S7: persona table, train means with train and test conversion — `cluster_profiles.json`
- S8: screenshot, the local SHAP drivers panel of `/predict`, cropped from `screenshots/predict_shap.png`

## Verified Smart AI Assistant questions (docs/assistant_verification.md)

| # | Question (exact) | Verified answer (artifact ground truth) | Status |
|---|---|---|---|
| Q1 | Which month has the highest conversion rate and how does it compare to the overall average? | Nov 25.35% (760/2,998) vs 15.47% (1,908/12,330), +9.88 pp, 1.64× | Verified — tests + live Gemini; **re-verified live 2026-12-13** (`grounded:true`, `mode:gemini`) |
| Q2 | How did our best model perform compared to the Logistic Regression baseline on PR-AUC and F1? | LightGBM 0.7521/0.6920 vs LR 0.6534/0.5356 | Verified — tests + live Gemini (per doc) |
| Q3 | Which K-Means visitor segment converts the most, and what defines their browsing behavior? | Deep Researchers (C1), 23.8% train, silhouette 0.3951, with disclosure | Verified — tests + live Gemini (per doc) |
| Q4 | What are the top SHAP features driving predictions, and what happens without PageValues? | Top-5 list; ablation 0.7521→0.3739 | Verified — tests (fallback) |
| Q5 | Do New_Visitor or Returning_Visitor sessions convert at a higher rate? | New 24.91% vs Returning 13.93% | Verified — tests (fallback) |
| Q6 | What is the average order value in USD? | Refused: no monetary data (`grounded:false`) | Verified — guardrail tests |

The demo uses **Q1–Q3** (the three also live-Gemini-verified per the doc; Q1 additionally re-verified live for this package).

## Verified What-If outputs (docs/bonus_verification.md; S1 re-verified live 2026-12-13)

| Scenario | Changes | Baseline → Modified p | Δ (pp) | Persona |
|---|---|---|---|---|
| 1 Bounce Reduction | BounceRates 0.15→0.01; ExitRates 0.18→0.02 | 0.116701 → 0.571914 | **+45.5** | Quick Bouncers (C2) → Product Explorers (C0) |
| 2 High-Value Discovery | PageValues 0→25; ProductRelated_Duration 120→1500 s | 0.007002 → 0.429518 | **+42.3** | C0 → C0 |
| 3 Peak-Season Returning | New→Returning; Mar→Nov; Weekend on | 0.560057 → 0.496867 | **−6.3** | C0 → C0 |

Live re-check (2026-12-13, `POST https://api.shopsense.asaleh.dev/api/what-if`, stored S1 preset): delta `0.455213`, baseline `0.116701`, modified `0.571914`, personas match exactly. Note: the artifact’s stored S2 preset also changes `ProductRelated` 8→35; the UI deliberately applies only the two specified changes (documented in `bonus_verification.md`). All What-If results are **model sensitivity, not causation**.

## Live application check (2026-12-13)

- `GET https://shopsense.asaleh.dev/` → HTTP 200; nav exposes Overview, Segments, Predictor, Batch CSV, What-If, Assistant.
- `GET https://api.shopsense.asaleh.dev/health` → `{"status":"ok","artifacts_loaded":true,"models_loaded":true,"assistant_mode":"gemini"}` (first probe returned 503 while the free-tier service was waking; subsequent probes OK — consistent with README cold-start note).
- Deployed version therefore exposes **both** bonus features. No deployment/hosting changes were made.

## Unverified or missing information — user must supply/confirm

1. **Team members’ names — applied.** The cover slide and `docs/QA_PREP.md` list the six members as on the report and paper title pages (`docs/report/build_report.py`): Mohamed Hosny, Mostafa Abozead, Muhammed Hany, Ahmed Saleh, Mohamed Soliman, Mostafa Elbhary. Mostafa Elbhary's Q&A rehearsal group is still to be assigned by the team.
2. **Final demo video URL — outstanding.** The recording exists in the repository (`docs/presentation/demo_video.mp4`) and the README links it; it has not been uploaded to a video host, so no public video URL exists yet.
3. **Recorded-demo live take** — script/storyboard are ready (1920×1080, zoom ≥110%, cursor 150%, burned-in captions ≥24 pt, Part 3 states row count + elapsed runtime, What-If is the largest segment) and the batch sample `docs/demo_batch.csv` is the reviewer-supplied verified mixed sample (8 rows, 17 columns, all rows present verbatim in the source dataset; live API test: 8 scored, 0 rejected, 4 predicted buyers = 50.00%, 4 High / 4 Low, personas C0×4/C1×1/C2×3). Recorded on 13 December 2026 against the public URL: `docs/presentation/demo_video.mp4` (4:34, 1920×1080 H.264, silent; narration from `DEMO_SCRIPT.md` is spoken over it). Recording method, commands, section timestamps and the on-screen values checked are in `docs/presentation/DEMO_RECORDING.md`; Q1–Q3 were answered live by Gemini during the take.
4. **University/faculty line** — verified only as “Alamein International University (AIU)”, course Data Mining AIE323 (README). No faculty/department name was found; none is stated.
5. **Screenshots — captured, genuine.** `docs/presentation/screenshots/` holds real captures from https://shopsense.asaleh.dev (Edge headless + Playwright driving Edge, 1920×1080, API awake): `overview.png`, `segments.png`, `predict_shap.png` (plus `predict_shap_crop.png`, a straight crop of the same capture showing the SHAP section), `batch_results.png` (the verified 8-row mixed CSV scored live: 4 buyers, 50.00%). Overview and predict-SHAP screenshots are embedded in the deck (slides 2 and 8) as crops: `overview_crop.png` is the KPI-card band of `overview.png`, and `predict_shap_crop.png` is the SHAP panel alone, so its UI text is about twice the size it had with the page margins. Segments and batch captures are stored as evidence and referenced here. No UI was recreated or fabricated.

## PR #32 review rebuild (2026-12-13) — supersedes earlier build claims

> Corrections to earlier statements in this file: the pre-review deck used Georgia/Calibri/Consolas and a PowerPoint-COM PDF export. **Both are superseded.** The rebuilt deck below is the current deliverable; earlier sections describe metric sources (unchanged) and the pre-review history.

- **Reproducible build pack:** `docs/presentation/slides.html` + `presentation.css` → `docs/ShopSense_AI_Presentation.pdf` via `python docs/presentation/build_pdf.py` (WeasyPrint, fonts embedded from `docs/report/fonts/`); `docs/ShopSense_AI_Presentation.pptx` via `python docs/presentation/build_pptx.py` (python-pptx, same content). Windows WeasyPrint needs the GTK3 runtime (`winget install --source winget -e --id tschoonj.GTKForWindows`).
- **Fonts (verified in the PDF content stream, pdfminer):** only Newsreader (Semi-Bold), Source Serif 4 (Italic), Archivo (Regular/Semi-Bold), IBM Plex Mono (Regular/Medium) — all embedded; **no Arial, Courier, DejaVu, Liberation, or Noto anywhere**. The earlier Georgia/Calibri/Consolas deck and its PowerPoint-COM PDF are replaced by this WeasyPrint build.
- **Typography/density (verified on the final renders):** 12 pages; minimum text size **18.0 pt** on every page (PyMuPDF text layer of the committed PDF). Body text is Source Serif 4 18 pt/1.42; `.body`, `.cap`, `.disclaimer` and `.source` are capped at a 7.6 in measure (chart captions at 7 in, because Archivo runs narrower), so no rendered line runs over 63 characters, apart from the 26 pt cover subtitle (66). No text line runs past the right margin, and every source line clears the footer rule by at least 11.7 pt (slide 6; measured against the footer box WeasyPrint draws). **Body-prose word counts** (`.body`, captions, list items and the disclaimer; titles, labels, tables, sources and footers excluded): S2 24, S3 29, S4 16, S5 13, S6 9, S7 17, S8 13, S9 40, S10 0 (list rows only), S11 18, S12 10, max 40 ≤ 40. **All-text rendered counts** (every word on the page including titles, table cells and diagram steps; footers excluded; PDF text layer): S1 44, S2 47, S3 61, S4 88, S5 38, S6 92, S7 76, S8 38, S9 76, S10 76, S11 58, S12 17. One dominant visual per content slide; brass is not used; meaning is never carried by colour alone (direct labels and legend text). Screenshot UI text is imagery, not presentation typography: its smallest UI labels render at roughly 7 to 10 pt effective on slides 2 and 8, below the 18 pt floor; this is the one stated exception to it.
- **Reproducibility (honest scope):** a clean rebuild regenerates identical page/slide texts and font sets; PDF bytes differ between runs (embedded timestamps/IDs), so byte-identical reproduction is **not** claimed. PPTX fonts are referenced by family name only — python-pptx cannot embed fonts, so the PDF (fonts embedded) is the authoritative artifact; install the four families from `docs/report/fonts/` for pixel-accurate PPTX rendering. PPTX speaker notes load from tracked `docs/presentation/speaker_notes.json` (no dependency on untracked `projects/` files). PPTX core metadata (title/author/last-modified) is set in the builder; slide size is 13.333×7.5in, saved as PowerPoint Widescreen (16:9). The PPTX was checked by rendering it through LibreOffice 26.2 with the four families installed from `docs/report/fonts/` and looking at every slide; its numbers match the PDF on all 12 slides and no run is under 18 pt. Rendering inside PowerPoint itself was not checked.
- **Visual identity (decision):** the deck uses the report's own system: paper ground `#FBFAF7` for content slides, ink `#16181D` for the cover and closing, pine and brick as the two accents, and the report's four families. The build pack's STYLE.md dark ground (`#101215`, `#F5F2EA` ink, brass used twice) was set aside so the deck and the report read as one project on one ground; the floors that STYLE.md and the issue set (18 pt, 40 words, ~60-character measure, one claim per slide, 4.5 : 1 contrast) still apply; every text colour pair used clears 4.5 : 1 (lowest: brick `#B5482B` on paper).
- **Slide 7:** misleading persona scatter replaced by a train-split table with units (sessions, conversion %, mean PageValues, mean product pages, mean BounceRates); source `cluster_profiles.json:train_clusters`. Slide 9 title rewritten as a complete sentence.
- **Filenames:** `docs/ShopSense_AI_Presentation.pptx/.pdf` (correct spelling; also restores the `.github/CODEOWNERS` pattern `/docs/ShopSense_AI_Presentation*`). The pre-rebuild 12-slide deck is preserved recoverably at `projects/preserved_before_pr32_review/` (SHA-256 `66E0603F…` pptx / `F2D8BE03…` pdf, matching the previously committed blobs).
- **Report metric clarification (not a value change):** report prose now labels Random Forest 0.7435 as **tuned** CV PR-AUC (notebook 03: tuned best CV APs 0.7495 LightGBM / 0.7435 RF), distinct from the untuned table value 0.7363. Changing 0.7435 to 0.7363 would have falsified the tuning comparison, so the label, not the number, was corrected in `docs/report/report.html` and `docs/report/latex/paper.tex`, and both PDFs were regenerated. `ShopSense_AI_Report.pdf` comes from `build_report.py`; `ShopSense_AI_Paper.pdf` was compiled with Tectonic 0.17.0 (XeTeX engine, `build/generated.tex` written by `build_latex.py`), because the machine had no pdfLaTeX. The result has the same 6 pages, A4 size and embedded font set as the earlier pdfTeX build; its text differs only in that sentence and in line breaks, and the `fi`/`fl` ligatures extract as single ligature characters. `build_latex.py` itself still calls latexmk.

## Assumptions requiring explicit user confirmation

- **Delegated confirmation (ppt-master Default route, pre-review deck):** the issue’s fixed slide structure/content was treated as the Stage-1/Stage-2 direction, per the skill’s delegated branch — no Confirm-UI receipts were fabricated. (Superseded by the PR #32 rebuild above, which follows the reviewer's HTML/CSS + WeasyPrint requirement.)
- **Branch base:** `docs/14-presentation-and-demo` was created from updated `origin/main` (`5e28f43`, includes merged PR #28, PR #29, PR #30 deployment, PR #31 report).
- **Untracked dirs:** `projects/` (ppt-master working project and the preserved pre-rebuild deck copies) is local working material — not part of the deliverable commit unless the user asks.
