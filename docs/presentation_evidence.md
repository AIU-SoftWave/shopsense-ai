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
| Limitations L1–L5 + future plan | as listed on slide 12 | `docs/report/report.html` §6 (final report) |

## Charts in the deck (all native SVG geometry at true data scale; no fake screenshots)

- S3: monthly conversion columns + PageValues split bars — `eda_summary.json`
- S5: ablation grouped bars (PR-AUC/ROC-AUC/F1 with vs without PageValues) — `metrics.json`
- S6: CV PR-AUC horizontal bars (top runs + baseline) — `metrics.json:cv_comparison`
- S7: persona map (mean PageValues → train conversion) + persona cards — `cluster_profiles.json`
- S8: global mean |SHAP| horizontal bars (top 8) — `metrics.json`

No application screenshots were used (none exist in the repo); slides describe the live routes instead of fabricating UI captures.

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

1. **Team members’ names — supplied and applied.** The five verified names (Mohamed Hosny, Mostafa Abozead, Mohamed Hani, Ahmed Saleh, Mohamed Soliman) now appear on the rebuilt cover slide and in `docs/QA_PREP.md`. Issue #14 refers to six members; no sixth name was supplied, so none is stated anywhere.
2. **Final demo video URL — outstanding.** No recording has been made or uploaded (no video was faked). The README primary links carry no placeholder; a short status note states the recording is pending with the script at `docs/DEMO_SCRIPT.md`.
3. **[NEEDS VERIFICATION] Recorded-demo live take** — script/storyboard are ready (1920×1080, zoom ≥110%, cursor 150%, burned-in captions ≥24 pt, Part 3 states row count + elapsed runtime, What-If is the largest segment) and the batch sample `docs/demo_batch.csv` is the reviewer-supplied verified mixed sample (8 rows, 17 columns, all rows present verbatim in the source dataset; live API test: 8 scored, 0 rejected, 4 predicted buyers = 50.00%, 4 High / 4 Low, personas C0×4/C1×1/C2×3). The user must still perform the screen recording on the public URL and upload it (Q1 live-verified; Q2/Q3 per `assistant_verification.md`). **No demo video exists yet — recording and uploading remain outstanding; no video URL is stated anywhere in this package.**
4. **University/faculty line** — verified only as “Alamein International University (AIU)”, course Data Mining AIE323 (README). No faculty/department name was found; none is stated.
5. **Screenshots — captured, genuine.** `docs/presentation/screenshots/` holds real captures from https://shopsense.asaleh.dev (Edge headless + Playwright driving Edge, 1920×1080, API awake): `overview.png`, `segments.png`, `predict_shap.png` (plus `predict_shap_crop.png`, a straight crop of the same capture showing the SHAP section), `batch_results.png` (the verified 8-row mixed CSV scored live: 4 buyers, 50.00%). Overview and predict-SHAP screenshots are embedded in the rebuilt deck (slides 2 and 8); segments/batch captures are stored as evidence and referenced here. No UI was recreated or fabricated.

## PR #32 review rebuild (2026-12-13) — supersedes earlier build claims

> Corrections to earlier statements in this file: the pre-review deck used Georgia/Calibri/Consolas and a PowerPoint-COM PDF export. **Both are superseded.** The rebuilt deck below is the current deliverable; earlier sections describe metric sources (unchanged) and the pre-review history.

- **Reproducible build pack:** `docs/presentation/slides.html` + `presentation.css` → `docs/ShopSense_AI_Presentation.pdf` via `python docs/presentation/build_pdf.py` (WeasyPrint, fonts embedded from `docs/report/fonts/`); `docs/ShopSense_AI_Presentation.pptx` via `python docs/presentation/build_pptx.py` (python-pptx, same content). Windows WeasyPrint needs the GTK3 runtime (`winget install --source winget -e --id tschoonj.GTKForWindows`).
- **Fonts (verified in the PDF content stream, pdfminer):** only Newsreader (Semi-Bold), Source Serif 4 (Italic), Archivo (Regular/Semi-Bold), IBM Plex Mono (Regular/Medium) — all embedded; **no Arial, Courier, DejaVu, Liberation, or Noto anywhere**. The earlier Georgia/Calibri/Consolas deck and its PowerPoint-COM PDF are replaced by this WeasyPrint build.
- **Typography/density (verified on the final renders):** 12 pages; minimum text size **18.0 pt** (content-stream inspection); body text is Source Serif 4 18pt/1.42 constrained to a 7.6in measure (≈60 characters/line) for `.body`, chart captions and source lines. **Body-prose word counts** (titles/labels/sources/footers excluded): S2 29, S3 10, S4 16, S5 23, S6 9, S7 17, S8 13, S9 39, S10 0 (list rows only), S11 19, S12 10 — max 39 ≤ 40. **All-text rendered counts** (every word on the page incl. titles, table cells, diagram steps, labels; footers excluded, measured from the final PDF text layer): S1 45, S2 52, S3 65, S4 90, S5 48, S6 92, S7 78, S8 38, S9 75, S10 76, S11 59, S12 24. One dominant visual per content slide; brass/gold is not used as a data series; meaning is never carried by colour alone (direct labels + legend text). Screenshot-internal UI text is imagery, not presentation typography, and is exempt from the 18pt rule.
- **Reproducibility (honest scope):** a clean rebuild regenerates identical page/slide texts and font sets; PDF bytes differ between runs (embedded timestamps/IDs), so byte-identical reproduction is **not** claimed. PPTX fonts are referenced by family name only — python-pptx cannot embed fonts, so the PDF (fonts embedded) is the authoritative artifact; install the four families from `docs/report/fonts/` for pixel-accurate PPTX rendering. PPTX speaker notes load from tracked `docs/presentation/speaker_notes.json` (no dependency on untracked `projects/` files). PPTX core metadata (title/author/last-modified) is set in the builder; slide size is 13.333×7.5in (16:9).
- **Slide 7:** misleading persona scatter replaced by a train-split table with units (sessions, conversion %, mean PageValues, mean product pages, mean BounceRates); source `cluster_profiles.json:train_clusters`. Slide 9 title rewritten as a complete sentence.
- **Filenames:** `docs/ShopSense_AI_Presentation.pptx/.pdf` (correct spelling; also restores the `.github/CODEOWNERS` pattern `/docs/ShopSense_AI_Presentation*`). The pre-rebuild 12-slide deck is preserved recoverably at `projects/preserved_before_pr32_review/` (SHA-256 `66E0603F…` pptx / `F2D8BE03…` pdf, matching the previously committed blobs).
- **Report metric clarification (not a value change):** report prose now labels Random Forest 0.7435 as **tuned** CV PR-AUC (notebook 03: tuned best CV APs 0.7495 LightGBM / 0.7435 RF), distinct from the untuned table value 0.7363. Changing 0.7435 to 0.7363 would have falsified the tuning comparison, so the label — not the number — was corrected in `docs/report/report.html` and `docs/report/latex/paper.tex`; `ShopSense_AI_Report.pdf` regenerated. The LaTeX paper PDF could not be regenerated (no pdflatex/xelatex/tectonic on this machine) — source fixed, PDF stale by that one sentence.

## Assumptions requiring explicit user confirmation

- **Delegated confirmation (ppt-master Default route, pre-review deck):** the issue’s fixed slide structure/content was treated as the Stage-1/Stage-2 direction, per the skill’s delegated branch — no Confirm-UI receipts were fabricated. (Superseded by the PR #32 rebuild above, which follows the reviewer's HTML/CSS + WeasyPrint requirement.)
- **Branch base:** `docs/14-presentation-and-demo` was created from updated `origin/main` (`5e28f43`, includes merged PR #28, PR #29, PR #30 deployment, PR #31 report).
- **Untracked dirs:** `projects/` (ppt-master working project and the preserved pre-rebuild deck copies) is local working material — not part of the deliverable commit unless the user asks.
