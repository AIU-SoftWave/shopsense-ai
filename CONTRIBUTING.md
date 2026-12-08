# Contributing to ShopSense AI

Welcome to **ShopSense AI** (`AIU-SoftWave/shopsense-ai`)! All 6 team members work through tracked GitHub Issues and Pull Requests so everyone builds clean Git history and understands the full system.

---

## 1. Pick a Guided Issue

1. Open the **Issues** tab or the **ShopSense AI** Project V2 board.
2. Check that your issue has no open **`Blocked by`** dependencies.
3. Read the issue's **Guided Learning Blueprint** (Goal, What You Will Learn, Step-by-Step Guide, Pitfalls, and Q&A Prep).
4. Assign yourself to the issue before starting work.

---

## 2. Branch Naming & Conventional Commits

Never push directly to `main`. Always branch from the latest `main`:

```bash
git checkout main
git pull origin main
git checkout -b <type>/<issue-id>-<short-slug>
```

**Examples:**
- `feat/01-dataset-ingestion`
- `feat/02-eda-visualizations`
- `feat/08-fastapi-core-api`
- `infra/12-docker-and-deployment`
- `docs/13-final-pdf-report`

Use **Conventional Commits** (`feat`, `fix`, `docs`, `infra`, `test`, `refactor`, `ci`, `chore`):
```bash
git commit -m "feat(eda): add 10+ visualizations and conversion insights"
```

---

## 3. Pre-Push Hygiene & Secret Safety

- **Never commit** `.env`, API keys (`GEMINI_API_KEY`), `.pem`/`.key` files, personal email addresses, or university handout PDFs (`Data_Mining_*.pdf`).
- Copy `.env.example` to `.env` locally for secrets.
- Every PR runs the **`Hygiene & Secret Scan`** GitHub Action (Gitleaks, `.env` guard, ShellCheck, Hadolint, Compose validation).

---

## 4. Opening & Merging a Pull Request

1. Push your branch: `git push -u origin <branch-name>`
2. Open a Pull Request targeting `main` and fill in `.github/PULL_REQUEST_TEMPLATE.md`.
3. Include `Closes #<issue-number>` in the PR description so GitHub automatically closes the issue on merge.
4. Request at least **1 teammate review** and wait for **`Hygiene & Secret Scan`** to pass green before merging.
5. Delete your feature branch after merging.
