# ShopSense AI — Six-Member Q&A Preparation (Issue #14)

**Rule for every answer:** name the artifact. If a number cannot be traced to `artifacts/*.json`, a notebook, or a verification doc, say so — never improvise a figure. **Verified team members (supplied by the team lead):** Mohamed Hosny · Mostafa Abozead · Mohamed Hani · Ahmed Saleh · Mohamed Soliman. Issue #14 refers to six members; only these five names were supplied — the sixth slot is left unassigned below rather than invented.

---

## The 12 cross-cutting questions

### Q1 — Problem definition & business motivation
- **Question:** “What problem does this solve, and for whom?”
- **Correct answer:** E-commerce sessions mostly do not convert (raw conversion 15.47%, 1,908/12,330), and a store cannot tell mid-session who will buy. ShopSense AI (a) scores purchase probability per session, (b) segments behaviour into personas, and (c) explains each score with SHAP — so effort goes to likely buyers.
- **Simple:** “We predict who’s about to buy, group visitors by behaviour, and show our working.”
- **Technical:** Supervised binary classification on UCI Online Shoppers (target `Revenue`), unsupervised K-Means segmentation on 9 behavioural features, `shap.TreeExplainer` local explanations — all behind FastAPI/Next.js.
- **Source:** `README.md` Overview; `artifacts/eda_summary.json` (dataset_kpis).
- **Likely follow-up:** “Why not just use PageValues alone?” → Because the ablation (Q7) shows it carries much signal but the full model still beats PageValues-only behaviour, and mid-session PageValues is often zero/not-yet-known (limitation L1).
- **Avoid saying:** “It predicts who will buy *because* they spent long on products” — causation. Say “the model associates…”.

### Q2 — EDA findings & dataset interpretation
- **Question:** “What did EDA show, and what surprised you?”
- **Correct answer:** Conversion is concentrated: November 25.35% (760/2,998) vs February 1.63% (3/184, small-n); PageValues>0 converts 56.34% (1,538/2,730) vs 3.85% at zero (370/9,600); new visitors convert 24.91% vs returning 13.93% despite returning visitors being 85% of traffic.
- **Simple:** “Who converts depends hugely on when and how they arrived — November and shoppers who reach valuable pages convert far more.”
- **Technical:** Group conversion rates from `eda_summary.json` (`by_month`, `pagevalues_split`, `by_visitor_type`); February’s rate rests on 184 sessions, so its CI is wide — flagged, not hidden.
- **Source:** `artifacts/eda_summary.json`; notebook `01_eda`.
- **Likely follow-up:** “Is November causal?” → No — single-year snapshot, no Jan/Apr; seasonality unvalidated out-of-time (L4).
- **Avoid:** Quoting February’s 1.63% without the 184-session caveat.

### Q3 — Data cleaning & preprocessing
- **Question:** “How did you clean and prepare the data?”
- **Correct answer:** 125 exact duplicates removed (12,330 → 12,205); **0 missing values**, so no imputation; outliers retained and handled by `RobustScaler` (median/IQR) instead of row deletion; categoricals one-hot encoded (`handle_unknown='ignore'`); final matrix 80 columns (16 numeric + 64 one-hot). Six engineered features (Q5).
- **Simple:** “Removed duplicate rows, scaled numbers robustly, turned categories into 0/1 columns — nothing invented, nothing thrown away on outliers.”
- **Technical:** `ColumnTransformer(RobustScaler, OneHotEncoder(handle_unknown='ignore', sparse_output=False))` inside the modelling pipeline; `preprocessor.joblib` exported.
- **Source:** `artifacts/preprocessing_summary.json`; `src/preprocessing.py`.
- **Likely follow-up:** “Why RobustScaler over StandardScaler?” → Duration/PageValues are heavily skewed with extreme maxima (e.g. ProductRelated_Duration max ≈ 63,974 s); median/IQR scaling limits outlier leverage without deleting rows.
- **Avoid:** Claiming missing-value imputation was used — there were none.

### Q4 — Data leakage prevention
- **Question:** “How do you know the test set didn’t leak into training?”
- **Correct answer:** Deduplication happens before splitting; a stratified 80/20 split (9,764/2,441, `random_state=42`) is taken **first**; scaler/encoder are fitted inside the pipeline so CV refits them on training folds only; the decision threshold (0.298329) comes from out-of-fold training predictions; the held-out test is scored once at the end. Train/test positive rates match (15.63%/15.65%).
- **Simple:** “We cut the data in half first, and the test half was never used to fit anything — not even the threshold.”
- **Technical:** Pipeline-encapsulated preprocessing (`src/preprocessing.py`, `src/export_artifacts.py`); structural guarantee is the pipeline design, not merely the metric delta (`preprocessing_summary.json.interpretation` notes the δROC-AUC≈0 is not the proof).
- **Source:** `artifacts/preprocessing_summary.json`; `src/preprocessing.py`, `src/export_artifacts.py`.
- **Likely follow-up:** “What about PageValues — isn’t that leakage?” → It is a legitimate *completed-session* input but a near-checkout proxy; disclosed as limitation L1/future early-session model, not hidden leakage — the ablation quantifies dependence (Q7).
- **Avoid:** “We shuffled, so there’s no leakage” — shuffling alone proves nothing.

### Q5 — SMOTE: used or not?
- **Question:** “Did you use SMOTE for the imbalance?”
- **Correct answer:** SMOTE was **evaluated, not shipped**. All 12 runs (LightGBM, XGBoost, Random Forest, Logistic Regression × raw/weighted/SMOTE) were compared by CV PR-AUC with **default parameters** — untuned LightGBM raw scored **0.7434**. Only after that strategy comparison were the two best families tuned: **tuned** LightGBM raw reached CV PR-AUC **0.7495** (the randomised-search best score), which is a different number from the untuned 0.7434 because tuning came after strategy selection. SMOTE variants scored lower (e.g. LightGBM-SMOTE 0.7347) and class weighting likewise (LightGBM-weighted 0.7411). The imbalance (~15.6% positives) is instead handled by PR-AUC selection and an F1-tuned threshold (0.298329).
- **Simple:** “We tried SMOTE — it made things slightly worse, so the final model doesn’t use it.”
- **Technical:** `imblearn.SMOTE(random_state=42)` inside CV folds only (never on test); `class_weight='balanced'` / `scale_pos_weight` for weighted variants (`src/export_artifacts.py`).
- **Source:** `artifacts/metrics.json` (`cv_comparison`); `src/export_artifacts.py:152-161`.
- **Likely follow-up:** “Why would SMOTE hurt?” → Synthetic minority points in a one-hot-heavy 80-dim space can blur real category boundaries; empirically CV PR-AUC dropped for every model family.
- **Avoid:** “SMOTE solved the imbalance” — it was tested and rejected on evidence.

### Q6 — PR-AUC & model evaluation
- **Question:** “Why PR-AUC, and what were the final numbers?”
- **Correct answer:** With only ~15.6% positives, ROC-AUC/accuracy are flattered by true negatives; PR-AUC measures ranking quality among buyers. Winner held-out: **PR-AUC 0.7521, ROC-AUC 0.9368, precision 0.6340, recall 0.7618, F1 0.6920, accuracy 0.8939** at OOF threshold 0.298329 (confusion TP 291, FP 168, FN 91, TN 1,891) vs Logistic Regression baseline PR-AUC 0.6534 / F1 0.5356 @0.5.
- **Simple:** “PR-AUC asks: when the model says ‘likely buyer’, is it usually right about actual buyers? Ours scores 0.75 vs the baseline’s 0.65.”
- **Technical:** 5-fold CV PR-AUC for selection (`cv_pr_auc 0.7495` tuned); threshold maximises F1 on OOF predictions; at default 0.5 the same model gives F1 0.6667 — threshold choice disclosed, not tuned on test.
- **Source:** `artifacts/metrics.json` (`winner`, `baseline`, `cv_comparison`).
- **Likely follow-up:** “Why not tune the threshold on the test set?” → That would leak; OOF thresholding is the honest version, and we report both thresholds.
- **Avoid:** Quoting accuracy (0.8939) as the headline — a majority-class dummy already gets ~84%.

#### Q6a — Why was LightGBM selected over the other three models? (standalone)
- **Question:** “Why LightGBM over Logistic Regression, Random Forest, and XGBoost?”
- **Correct answer:** LightGBM led under **every** imbalance strategy in the 12-run CV comparison (raw CV PR-AUC: LightGBM **0.7434** > Random Forest 0.7363 > XGBoost 0.7135 > Logistic Regression 0.6347; weighted and SMOTE rankings agree). The two best families (raw LightGBM, raw Random Forest) were then tuned; tuned LightGBM's CV PR-AUC **0.7495** beat tuned Random Forest's **0.7435**, so tuned raw LightGBM was selected **before the test set was opened** — selection used training CV only, never test performance.
- **Simple:** “LightGBM won every round of the tournament; we picked it on training data before ever looking at the test score.”
- **Technical:** `metrics.json:cv_comparison` (default-parameter strategy runs); `winner.cv_pr_auc = search.best_score_` (0.7495) vs notebook 03 tuned-RF best CV AP 0.7435 (`docs/report/build_report.py:NOTEBOOK_FACTS`).
- **Source:** `artifacts/metrics.json`; `notebooks/03_modeling_and_tuning.ipynb` ("Verified results and handoff").
- **Avoid:** “LightGBM won because its test score was best” — selection preceded test evaluation; that ordering is the point.

#### Q6b — Why is the F1 comparison now like-for-like? (standalone)
- **Question:** “Your headline F1 gain compares a tuned threshold against a 0.5 baseline — isn't that unfair?”
- **Correct answer:** Agreed — so the report also compares **like-for-like**: class-weighted Logistic Regression evaluated at **its own OOF-tuned threshold (0.6315)** scores **F1 0.6489** (precision 0.6290, recall 0.6702), against tuned LightGBM at its own OOF threshold **F1 0.6920** — a like-for-like improvement of **+0.0431** at the operating point. The widely quoted +0.1564 (0.6920 − 0.5356) compares tuned LightGBM against the raw Logistic Regression baseline at the default 0.5 and mixes threshold choice with model choice; we report both, labelled.
- **Simple:** “Give the baseline its best threshold too — it reaches 0.6489, and we still beat it by about four points.”
- **Technical:** Notebook 03 chooses each model's threshold by maximising pooled F1 on out-of-fold *training* predictions, then evaluates once on the held-out set (report table, p.6: "Logistic regression, weighted, OOF-tuned*"); `f1_gain_tuned = 0.6920 − 0.6489 = +0.0431` (`docs/report/build_report.py`).
- **Source:** `docs/ShopSense_AI_Report.pdf` p.6 threshold table; `notebooks/03_modeling_and_tuning.ipynb`; `docs/report/build_report.py:NOTEBOOK_FACTS` (`lr_w_f1`).
- **Avoid:** Presenting +0.1564 as a pure model improvement — it includes the threshold change. Quote +0.0431 for the like-for-like claim.

#### Q6c — Why is the +0.1564 F1 improvement not merely a lower-threshold artifact? (standalone)
- **Question:** “Isn't the F1 gain just because you lowered the threshold to 0.298?”
- **Correct answer:** No — three checks. (1) The gain exists at the **same** 0.5 threshold: LightGBM F1 **0.6667** @0.5 vs raw Logistic Regression **0.5356** @0.5 (+0.1311) and vs the like-for-like OOF-tuned baseline 0.6489. (2) PR-AUC is threshold-free and still improves: **0.7521 vs 0.6534** (+0.0987; vs LR-weighted AP 0.6643, +0.0878). (3) Lowering the threshold is a disclosed operating-point choice applying to any model (precision 0.7169→0.6340 bought recall 0.6230→0.7618); the baseline was given the identical OOF-threshold treatment in Q6b and still trails by +0.0431 F1.
- **Simple:** “Even at the same threshold we win, and the ranking metric that ignores thresholds entirely also improves — so it isn't just threshold tuning.”
- **Technical:** `metrics.json:winner.heldout_at_default_threshold` (F1 0.6667 @0.5) vs `baseline.heldout_at_default_threshold` (0.5356); AP is threshold-independent by construction.
- **Source:** `artifacts/metrics.json` (`winner`, `baseline`); report p.6 threshold table.
- **Avoid:** “The threshold doesn't matter” — it does, which is why both operating points are reported.

### Q7 — PageValues ablation study
- **Question:** “How important is PageValues, really?”
- **Correct answer:** Identical winner retrained without PageValues: PR-AUC **0.7521 → 0.3739 (Δ −0.3782)**, ROC-AUC 0.9368 → 0.7941, F1 0.6920 → 0.4565. PageValues is the dominant signal — and a near-checkout proxy, so headline metrics apply to completed sessions (L1).
- **Simple:** “Remove one column and the model drops from strong to weak — we measured it instead of guessing.”
- **Technical:** Ablation at each variant’s own OOF-optimal threshold (full 0.298329; without 0.224762) in `metrics.json.pagevalues_ablation`; notebook `03b` also retunes — retuning recovers nothing material (report §6/L1).
- **Source:** `artifacts/metrics.json`; `docs/ShopSense_AI_Report.pdf` §6.
- **Likely follow-up:** “Then is the model useless mid-session?” → Mid-session it under-scores (PageValues reads 0); that is exactly future-work item 1: a dedicated early-session model.
- **Avoid:** Calling PageValues “leakage” outright or, conversely, hiding its proxy nature. It is a disclosed availability limitation.

### Q8 — K-Means & behavioural segmentation
- **Question:** “Why cluster, why k=3, and what are the personas?”
- **Correct answer:** K-Means on the 9 behavioural features (counts, durations, Bounce/ExitRates, PageValues), scaled; k=2…8 evaluated, silhouette peaks at **k=3 (0.3951)**. Personas (train conversion): **Product Explorers C0 — 14.99%** (7,226 sessions), **Deep Researchers C1 — 23.8%** (1,849; 66.8 product pages, 2,628 s), **Quick Bouncers C2 — 0.44%** (689; BounceRates 0.167, PageValues 0).
- **Simple:** “Three kinds of shoppers: browsers, deep readers, and bounce-and-go.”
- **Technical:** Personas are retrospective because PageValues is a clustering input — conversion gaps are partly definitional (artifact `retrospective_disclosure`); month/visitor/weekend are *not* clustering inputs, which is why What-If scenario 3 cannot move personas. **Train vs test means:** the slide-7 table and the demo report **train-split** means (C1 conversion 23.8%); the held-out test split gives C1 27.65% (128/463), C0 14.13%, C2 0.53% (`cluster_profiles.json:test_clusters`) — always say which split a persona figure comes from.
- **Source:** `artifacts/cluster_profiles.json` (`selected_k`, `selection_curve`, `train/test_clusters`).
- **Likely follow-up:** “Why not k=4?” → Silhouette 0.3565 < 0.3951 at k=3; inertia keeps falling (elbow is not the criterion used).
- **Avoid:** Presenting personas as predictions available at session start.

### Q9 — SHAP & explainability
- **Question:** “What does SHAP tell you, globally and locally?”
- **Correct answer:** Global mean |SHAP| on test: PageValues **1.50488**, Month_May 0.7125, Month_Nov 0.31771, Month_Mar 0.29757, ExitRates 0.24717. Locally, `shap.TreeExplainer` (class-1) gives signed top-5 drivers per prediction shown in the app. SHAP explains the model’s score — it is not causal evidence about shoppers.
- **Simple:** “Globally: PageValues matters most. Locally: here’s why *this* visitor got *this* score.”
- **Technical:** TreeExplainer on the preprocessed 80-feature vector; magnitudes are in model log-odds space; direction = increases/decreases purchase score.
- **Source:** `artifacts/metrics.json` (`top_global_shap_features`); `backend/app/services/ml_service.py`.
- **Likely follow-up:** “Can SHAP be wrong?” → It faithfully explains this model; if the model learned a spurious association, SHAP faithfully reports that too — hence the non-causation discipline everywhere.
- **Avoid:** “SHAP proves PageValues causes purchases.”

### Q10 — FastAPI / Next.js end-to-end architecture
- **Question:** “Walk me through a prediction request.”
- **Correct answer:** Browser (Next.js, Vercel) → `POST /api/predict` → Pydantic validation (422 on invalid) → feature engineering + fitted preprocessor → saved LightGBM/K-Means/TreeExplainer pipelines (loaded once at startup, never retrained per request) → JSON (probability, risk band, persona, top-5 SHAP) → charts. Other routes: `/api/predict-batch`, `/api/what-if`, `/api/chat`, `/api/overview`, `/api/segments`, `/health`.
- **Simple:** “The website asks the API; the API runs the saved models we trained; numbers come back as charts.”
- **Technical:** Models/artifacts loaded in FastAPI `lifespan`; missing artifacts → 503, inference failure → generic 500 (no stack traces); Gemini key server-side only; CORS restricted to production origins; dashboard awaits `/health` warm-up (Render free tier).
- **Source:** `backend/app/main.py`, `backend/app/services/ml_service.py`, `frontend/src/lib/warmup.ts`, `render.yaml`, `README.md` Deployment.
- **Likely follow-up:** “What breaks first at scale?” → Single-process model serving + free-tier cold starts; future work: drift monitoring/retraining pipeline (report improvement 3).
- **Avoid:** Claiming serverless/auto-scaling — it is a Render Docker service with a keep-warm workflow.

### Q11 — Smart AI Assistant grounding & reliability
- **Question:** “Why should we trust the assistant’s numbers?”
- **Correct answer:** It cannot cite from memory: 7 deterministic Python tools read only `eda_summary.json`/`metrics.json`/`cluster_profiles.json`. Gemini (when configured) must call tools — a no-tool turn is refused (`grounded:false`); every tool-backed answer passes a post-generation verifier (currency rejected, integers/suffixed numbers/multipliers checked against tool output) or falls back deterministically to artifact answers. Verified Q1–Q5 + out-of-scope guardrail in `assistant_verification.md`.
- **Simple:** “The assistant can only quote our project files, and a checker re-verifies every number before you see it.”
- **Technical:** `MAX_TOOL_ROUNDS=3` under one 25 s deadline; `_verify_grounded_answer()` allowlist; documented residual limits: spelled-out numbers and metric-label swapping are not caught (verifier §Limitations) — we state them rather than hide them.
- **Source:** `docs/assistant_verification.md`; `backend/app/services/ai_assistant.py`.
- **Likely follow-up:** “Ask it average order value.” → It refuses: the dataset has no monetary values (17 features + binary Revenue) — that refusal is a *feature*, verified in tests.
- **Avoid:** “The LLM knows our data” / “it can answer anything about the project”.

### Q12 — What-If non-causation, limitations & future work
- **Question:** “Does lowering bounce rate *cause* more purchases?”
- **Correct answer:** No — What-If measures **model sensitivity**: how the score moves when learned-associated features change. Verified presets: Bounce Reduction 11.67%→57.19% (**+45.5 pp**, persona C2→C0), High-Value Discovery 0.70%→42.95% (**+42.3 pp**), Peak-Season Returning 56.01%→49.69% (**−6.3 pp**, reported as-is). True limitations (report §6): L1 PageValues proxy, L2 no user identity, L3 no monetary/product data, L4 one-year snapshot, L5 retrospective personas/observational insights. First future build: early-session model (notebook 03b pipeline), then cost-sensitive calibrated thresholds, drift monitoring, value-aware hurdle model, user-level sequence model.
- **Simple:** “The simulator shows what the *model* thinks, not what the real world would do.”
- **Technical:** `POST /api/what-if` reruns classifier + K-Means + TreeExplainer on baseline and modified sessions; `probability_delta` is same-class difference; SHAP shifts = union of both top-5s (exact values, `null` outside — never zero-filled).
- **Source:** `docs/bonus_verification.md`; `docs/ShopSense_AI_Report.pdf` §6.
- **Likely follow-up:** “How would you prove causation?” → Session-randomised A/B test of an early-score intervention with a conversion-uplift CI excluding zero (report improvement 1 proof).
- **Avoid:** Any sentence of the form “if we reduce bounce rates, sales will rise by X”.

---

## Team coverage matrix

Every member must be able to answer **all 12** questions. Primary groups below are for rehearsal depth, not ownership limits.

| Member | Primary rehearsal group | Must also master (spot-checked) | Demo station |
|---|---|---|---|
| Mohamed Hosny | Q1–Q2 (problem, EDA) | Q6, Q12 | Overview |
| Mostafa Abozead | Q3–Q4 (prep, leakage) | Q5, Q7 | Segments |
| Mohamed Hani | Q5–Q7 (SMOTE, PR-AUC, ablation) | Q4, Q9 | Single prediction + SHAP |
| Ahmed Saleh | Q8–Q9 (K-Means, SHAP) | Q6, Q11 | Batch CSV |
| Mohamed Soliman | Q10–Q12 (architecture, assistant, What-If/limitations) | Q7, Q9 | Assistant + What-If |
| *Sixth member — name not supplied* | *Unassigned — to be distributed by the team (do not invent)* | *Universal floor (below)* | *To be assigned* |

**Universal floor (all members, no exceptions):** the ML pipeline end-to-end (Q3→Q6), the request path (Q10), both bonuses (Q11 grounding, Q12 non-causation), the headline metrics (PR-AUC 0.7521/F1 0.6920/threshold 0.298329), the ablation delta (−0.3782), the three personas, and the five limitations by name.

## 20-minute rehearsal schedule

| Min | Activity |
|---|---|
| 0–3 | Cold open: one member narrates slides 1–3 from the deck alone |
| 3–8 | Random-question rounds: draw Q-numbers blind; answerer gives the 20-second version, then the technical version |
| 8–13 | Cross-questioning pairs: examiner asks the listed follow-up + one hostile follow-up (“But isn’t PageValues leakage?”) |
| 13–17 | Individual spotlights: each member takes their primary group standing, unprompted |
| 17–19 | Demo-station dry run: each member performs their station click-path (or talks through it if presenting remotely) |
| 19–20 | Checklist (below); assign weakest two questions for overnight drilling |

## Final readiness checklist

- [ ] Every member can state: 12,330 → 12,205 dedup; 9,764/2,441 split; PR-AUC 0.7521; F1 0.6920 @0.298329; ablation −0.3782; personas C0/C1/C2 + silhouette 0.3951; SHAP top feature PageValues 1.50488; What-If deltas +45.5/+42.3/−6.3 pp; assistant Q1 answer (November 25.35%).
- [ ] Every member can say the non-causation sentence without prompting.
- [ ] Every member can name one limitation *and* its evidence (L1–L5).
- [ ] Live site opened ≥1 min before the defense (API warm-up); demo video link tested.
- [ ] No invented names, URLs, or metrics anywhere in slides, demo, or answers — anything unverified is said so explicitly.
