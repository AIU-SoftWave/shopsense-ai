# ShopSense AI — Smart E-Commerce Behavior Mining & Purchase Predictor

**Course:** Data Mining (`AIE323`) — Alamein International University (AIU)  
**Organization:** [AIU-SoftWave](https://github.com/AIU-SoftWave)  
**Guided Project:** Project 6 — E-Commerce Purchase Prediction & Behavior Mining (+ Bonus Tasks 1 & 2)

**Live demo:** [shopsense.asaleh.dev](https://shopsense.asaleh.dev) · **API:** [api.shopsense.asaleh.dev/health](https://api.shopsense.asaleh.dev/health) · [API docs](https://api.shopsense.asaleh.dev/docs) · **Report:** [ShopSense_AI_Report.pdf](./docs/ShopSense_AI_Report.pdf) ([paper version](./docs/ShopSense_AI_Paper.pdf)) · **Presentation:** [ShopSense_AI_Presentation.pdf](./docs/ShopSense_AI_Presentation.pdf) (present from the PDF; the [PPTX](./docs/ShopSense_AI_Presentation.pptx) is an editable copy without embedded fonts)

> The API runs on Render's free tier. If it has been idle, the first load can take 30–60 s while it wakes up; the dashboard shows a banner and retries automatically.
>
> **Demo video:** [`docs/presentation/demo_video.mp4`](docs/presentation/demo_video.mp4) (4:34, recorded on the live site, silent; narration in `docs/DEMO_SCRIPT.md`). How it was recorded: [`DEMO_RECORDING.md`](docs/presentation/DEMO_RECORDING.md).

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

### Run with Docker

Both services build from the repository root with Docker Compose:

```bash
cp .env.example .env        # add your GEMINI_API_KEY (optional; the assistant falls back without it)
docker compose --env-file .env up --build
```

The dashboard is at `http://localhost:3000` and the API at `http://localhost:8000`. The frontend waits for the backend health check before starting. `NEXT_PUBLIC_API_URL` is a build argument because Next.js inlines it into the browser bundle; it must be a URL the browser can reach.

### Deployment

| Part | Host | URL | Config |
| :--- | :--- | :--- | :--- |
| Next.js dashboard | Vercel | `https://shopsense.asaleh.dev` | Root directory `frontend`, env `NEXT_PUBLIC_API_URL` (Vercel builds natively; [`frontend/Dockerfile`](./frontend/Dockerfile) is the self-host / Compose path, built in CI) |
| FastAPI API | Render (Docker, free) | `https://api.shopsense.asaleh.dev` | [`render.yaml`](./render.yaml), [`backend/Dockerfile`](./backend/Dockerfile) |
| DNS | Cloudflare | `asaleh.dev` zone | DNS-only CNAMEs to Vercel and Render, which issue the TLS certificates |

How the pieces talk:

```text
Browser ──HTTPS──▶ Vercel (Next.js static + client components)
   │
   └──HTTPS fetch──▶ Render (FastAPI) ──▶ joblib models + JSON artifacts
                                      └──▶ Gemini API (server-side only)
```

- **Secrets:** `GEMINI_API_KEY` exists only as a Render environment variable and is never sent to the browser or committed. The only frontend variable, `NEXT_PUBLIC_API_URL`, is public by design. CI runs Gitleaks on every PR.
- **CORS:** the API only accepts browser requests from origins listed in `CORS_ORIGINS`: the production domain and the Vercel production alias. Vercel preview deployments are deliberately not allowed, so they cannot call the live API.
- **Cold starts:** every API call first awaits a shared `/health` warm-up ([`frontend/src/lib/warmup.ts`](./frontend/src/lib/warmup.ts)), and the [`Keep API Warm`](./.github/workflows/keep-alive.yml) workflow pings `/health` every 10 minutes. GitHub's cron is best-effort and GitHub disables scheduled workflows after 60 days without repository activity, so if the demo has been quiet for a while, run **Keep API Warm** manually (Actions → Run workflow) or open the site a minute before presenting.
- **Redeploys:** Render redeploys automatically when `backend/`, `src/` or `artifacts/` change on `main`. Vercel redeploys on pushes to `main` once the GitHub integration is connected, or manually with `vercel deploy --prod` from `frontend/`.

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

## Repository Structure

```text
shopsense-ai/
├── .github/          # CI hygiene workflow, PR template, CODEOWNERS
├── data/             # UCI Online Shoppers dataset & data dictionary
├── notebooks/        # 01_eda, 02_preprocessing_and_fe, 03_modeling_and_tuning, 04_clustering_and_shap
├── artifacts/        # Exported joblib pipelines & JSON summary stats
├── backend/          # FastAPI service + Dockerfile
├── frontend/         # Next.js + Tailwind dashboard + Dockerfile
├── compose.yaml      # Local Docker Compose stack (backend + frontend)
├── render.yaml       # Render Blueprint for the API
└── docs/             # Final report + paper PDFs; presentation, demo script/storyboard & Q&A prep (Issue #14); source in docs/report/ (make_figures.py, build_report.py, latex/build_latex.py)
```

---

## Contributing

Read [CONTRIBUTING.md](./CONTRIBUTING.md) before opening your first branch or Pull Request. Direct pushes to `main` are blocked — every change must go through an issue-linked PR with a green **`Hygiene & Secret Scan`** check.
