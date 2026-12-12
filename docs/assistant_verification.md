# Smart Data Mining Assistant — Grounded Q&A Verification (Bonus Task 1 / Issue #10)

This document records the verified question-and-answer runs for the **ShopSense AI** Smart Data Mining Assistant (`POST /api/chat` + `/assistant`), cross-checked directly against the exported artifacts (`artifacts/eda_summary.json`, `artifacts/metrics.json`, `artifacts/cluster_profiles.json`) and executed notebooks (`01_eda.ipynb`, `03_modeling_and_tuning.ipynb`, `03b_feature_selection_and_errors.ipynb`, `04_clustering_and_shap.ipynb`).

## Anti-Hallucination & Grounding Architecture

1. **Shared Python Data Tools (`backend/app/services/ai_assistant.py`):** Seven deterministic query tools (`get_dataset_overview`, `get_monthly_conversion`, `get_visitor_type_stats`, `get_traffic_and_region_stats`, `get_model_comparison`, `get_cluster_summary`, `get_top_features`) read only from the loaded JSON artifacts.
2. **Gemini Function Calling (`GEMINI_API_KEY`):** When configured, Gemini receives native `functionDeclarations` and a strict system prompt requiring tool execution before citing any figure, passing the API key exclusively via the `x-goog-api-key` HTTP header.
3. **Deterministic Artifact Fallback:** When `GEMINI_API_KEY` is unset, rate-limited (`429`), or unreachable, the backend routes intents to the same seven Python tools and formats exact artifact numbers — never returning HTTP 500 or guessing.
4. **Out-of-Scope Guardrail:** Questions requesting metrics not present in the UCI Online Shoppers dataset (e.g., USD order value, customer demographics, product SKUs) return `grounded: false` with an explicit explanation of dataset scope.

---

## Verified Q&A Table

| # | Question | Grounding Tool & Artifact | Verified Artifact Ground Truth | Status |
| :--- | :--- | :--- | :--- | :--- |
| **1** | *Which month has the highest conversion rate and how does it compare to the overall average?* | `get_monthly_conversion`, `get_dataset_overview` (`eda_summary.json`) | **Nov** converts highest at **25.35%** (`760` buyers / `2,998` sessions) vs overall raw average **15.47%** (`1,908` / `12,330`) — **+9.88 percentage points** (**1.64x**). Runner-up: **Oct** (**20.95%**); lowest: **Feb** (**1.63%**). | Verified (`test_chat_fallback_q1_monthly_conversion`) |
| **2** | *How did our best model perform compared to the Logistic Regression baseline on PR-AUC and F1?* | `get_model_comparison` (`metrics.json`) | **LightGBM (raw, tuned)** at OOF threshold `0.298329` achieves **PR-AUC 0.7521**, **F1 0.6920**, **ROC-AUC 0.9368** vs **Logistic Regression (raw baseline)** at `0.5` with **PR-AUC 0.6534**, **F1 0.5356**, **ROC-AUC 0.8990** (**+0.0987** PR-AUC, **+0.1564** F1). | Verified (`test_chat_fallback_q2_model_comparison`) |
| **3** | *Which K-Means visitor segment converts the most, and what defines their browsing behavior?* | `get_cluster_summary` (`cluster_profiles.json`) | **Deep Researchers (C1)** (`k = 3`, silhouette `0.3951`) convert highest at **23.8%** train (`440/1,849`) and **27.65%** test (`128/463`); defined by **66.76** ProductRelated pages (**2,628.45s**), **5.18** Admin pages, **2.53** Info pages, **PageValues 8.0954**, low **BounceRates 0.0074** / **ExitRates 0.0219**, with mandatory retrospective `PageValues` disclosure. | Verified (`test_chat_fallback_q3_kmeans_segments`) |
| **4** | *What are the top SHAP features driving predictions, and what happens without PageValues?* | `get_top_features`, `get_dataset_overview` (`metrics.json`, `eda_summary.json`) | Top 5 global SHAP drivers: **PageValues** (`1.50488`), **Month_May** (`0.7125`), **Month_Nov** (`0.31771`), **Month_Mar** (`0.29757`), **ExitRates** (`0.24717`). Removing `PageValues` drops held-out PR-AUC from `0.7521` to **0.3739** (`-0.3782`) and F1 from `0.692` to `0.4565` (`-0.2355`). | Verified (`test_chat_fallback_q4_shap_and_ablation`) |
| **5** | *Do New_Visitor or Returning_Visitor sessions convert at a higher rate?* | `get_visitor_type_stats` (`eda_summary.json`) | **New_Visitor** converts at **24.91%** (`422/1,694`) vs **Returning_Visitor** at **13.93%** (`1,470/10,551`) — **+10.98 pp** higher, while returning visitors account for most traffic. | Verified (`test_chat_fallback_q5_visitor_types`) |
| **6** | *What is the average order value in USD?* *(Out-of-scope guardrail)* | None (`grounded: false`, `sources: []`) | Refuses cleanly without inventing numbers; notes the UCI dataset contains 17 session behavioral/context features and binary `Revenue` (`True`/`False`), with no monetary/USD values. | Verified (`test_chat_out_of_scope_guardrail`) |

---

## Configuring Gemini API Safely

1. Copy `.env.example` to `.env` locally (never commit `.env`):
   ```bash
   cp .env.example .env
   ```
2. Set `GEMINI_API_KEY` in `.env` (or export it in your shell) and optionally `GEMINI_MODEL=gemini-3.5-flash-lite`.
3. Confirm mode via `GET /health` → `"assistant_mode": "gemini"` (or `"fallback"` when unset).
