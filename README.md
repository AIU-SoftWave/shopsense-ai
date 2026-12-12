# ShopSense AI — Smart E-Commerce Behavior Mining & Purchase Predictor

**Course:** Data Mining (`AIE323`) — Alamein International University (AIU)  
**Organization:** [AIU-SoftWave](https://github.com/AIU-SoftWave)  
**Guided Project:** Project 6 — E-Commerce Purchase Prediction & Behavior Mining (+ Bonus Tasks 1 & 2)

---

## Overview

**ShopSense AI** is an end-to-end Data Mining and full-stack analytics platform built on the **UCI Online Shoppers Purchasing Intention** dataset (`12,330` sessions, `18` attributes). It combines supervised purchase prediction, unsupervised K-Means visitor segmentation, SHAP explainability, an interactive **What-If Simulator**, and a tool-grounded **Smart AI Data Mining Assistant**.

### Architecture

```text
Next.js + Tailwind + Recharts/Plotly (Vercel)
                │  HTTPS REST JSON
                ▼
     FastAPI ML & Analytics API (Render)
        ├── Saved Pipeline (Classifier + K-Means + SHAP)
        ├── What-If Counterfactual Simulator (Bonus Task 2)
        └── Grounded Smart AI Assistant via Gemini API + Fallback (Bonus Task 1)
```

### Quickstart

Run the backend from the repository root:

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt

cd backend
uvicorn app.main:app --reload
```

Run the dashboard in a second terminal:

```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev
```

The dashboard is at `http://localhost:3000` and the API is at `http://localhost:8000`. See [`frontend/README.md`](./frontend/README.md) for scripts, routes, and deployment notes. `NEXT_PUBLIC_API_URL` is inlined at build time, so set it in `frontend/.env.local` before building for production.

---

## Project Roadmap & Milestones

All work is tracked via **GitHub Issues**, **Milestones**, and the **Project V2 Board** with explicit `blocked_by` dependencies:

| Milestone | Focus | Issues |
| :--- | :--- | :--- |
| **M1 — Data Understanding, EDA & Preprocessing** | Dataset ingestion, 10+ EDA visualizations, leakage-free prep & feature engineering | `#1` – `#3` |
| **M2 — Supervised Modeling, K-Means & SHAP** | Baseline + 3 classifiers, imbalance handling, feature selection, K-Means personas, SHAP & artifact export | `#4` – `#7` |
| **M3 — Full-Stack App, Bonus Features & Deployment** | FastAPI backend, Next.js dashboard, What-If simulator, Grounded AI assistant, Docker & Render/Vercel deploy | `#8` – `#12` |
| **M4 — Report, Presentation & Demo** | Concise PDF report (with mandatory Limitations & Future Work), slides, 3–5 min demo video & Q&A prep | `#13` – `#14` |

---

## Planned Repository Structure

```text
shopsense-ai/
├── .github/          # CI hygiene workflow, PR template, CODEOWNERS
├── data/             # UCI Online Shoppers dataset & data dictionary
├── notebooks/        # 01_eda, 02_preprocessing_and_fe, 03_modeling_and_tuning, 04_clustering_and_shap
├── artifacts/        # Exported joblib pipelines & JSON summary stats
├── backend/          # FastAPI service + Dockerfile
├── frontend/         # Next.js + Tailwind dashboard + Dockerfile
├── compose.yaml      # Optional local Docker Compose stack
└── docs/             # Final PDF report, presentation & demo links
```

---

## Contributing

Read [CONTRIBUTING.md](./CONTRIBUTING.md) before opening your first branch or Pull Request. Direct pushes to `main` are blocked — every change must go through an issue-linked PR with a green **`Hygiene & Secret Scan`** check.
