# ShopSense AI — Frontend

Next.js (App Router) + TypeScript + Tailwind CSS + Recharts dashboard for the ShopSense AI purchase-prediction service. See the [root README](../README.md) for the project overview and architecture.

## Requirements

- Node.js 22+ and npm
- The FastAPI backend running locally (or a deployed API URL)

## Quickstart

From the repository root, start the backend:

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt

cd backend
uvicorn app.main:app --reload
```

The API is available at `http://localhost:8000` and its interactive docs are at `http://localhost:8000/docs`.

In a second terminal, start the dashboard:

```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`.

### API configuration

The dashboard reads `NEXT_PUBLIC_API_URL` from `frontend/.env.local` (see `.env.example`). The value is inlined by Next.js at build time, so restart the dev server after changing it and rebuild for production:

```bash
npm run build
npm start
```

If the variable is missing, the dashboard shows an actionable configuration error instead of silently calling `localhost`.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the local development server |
| `npm run build` | Create a production build (requires `NEXT_PUBLIC_API_URL`) |
| `npm start` | Serve the production build |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Run `tsc --noEmit` |
| `npm test` | Run the Vitest unit suite |

## Routes

| Route | View |
| --- | --- |
| `/` | Overview: KPIs, monthly conversion trend, visitor-type comparison, model comparison |
| `/segments` | K-Means personas and the PCA cluster scatter plot |
| `/predict` | Live session predictor with probability gauge, persona, and SHAP drivers |
| `/batch` | Batch CSV scoring, summary charts, preview, and scored CSV export |
| `/what-if` | What-If simulator (issue #9): preset scenarios and sliders scored via `POST /api/what-if`, with side-by-side gauges, probability delta, persona shift, and SHAP driver shifts |
| `/assistant` | Grounded Smart Data Mining Assistant (issue #10) via `POST /api/chat`, with artifact badges, tool evidence drawer, and deterministic fallback |

## Project structure

```text
src/
├── app/          # App Router pages and global styles
├── components/   # Views, charts, and shared UI primitives
└── lib/          # API client, types, validation, CSV/format helpers, tests
```

The API client lives in `src/lib/api.ts`; shared response types are mirrored in `src/lib/types.ts` from the backend Pydantic schemas.

## Testing

Vitest covers the pure logic: payload building and bounds validation, CSV row counting, CSV escaping and formula-injection protection, error parsing, and formatting. Run it with:

```bash
npm test
```

## Deployment

Set `NEXT_PUBLIC_API_URL` to the deployed FastAPI URL before building, and add the frontend origin to the backend's `CORS_ORIGINS`. Production runs on Vercel at https://shopsense.asaleh.dev; see the root [README](../README.md#deployment) for the full setup and [`Dockerfile`](./Dockerfile) for the container build.
