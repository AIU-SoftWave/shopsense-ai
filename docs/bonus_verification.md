# Bonus Task 2 — Interactive What-If Simulator: Verification

Issue: #9 (`AIU-SoftWave/shopsense-ai`) · Branch: `feat/09-bonus-what-if-simulator`

> Note: Model predictions reflect learned statistical associations, not causation.

## What it does

The What-If simulator scores a **baseline** session and a **modified** session with the
production ML pipeline and compares the two results. The user edits selected fields
(sliders/dropdowns) of a complete 17-field `SessionInput`; all other baseline features are
preserved. Nothing is scored in the browser — every number on the page comes from
`POST /api/what-if`.

## API

`POST /api/what-if`

Request (both sides are complete, validated `SessionInput` objects — the existing
`backend/app/schemas.py` schema, bounds included):

```json
{
  "baseline": { "...": "SessionInput" },
  "modified": { "...": "SessionInput" }
}
```

Response (abridged):

```json
{
  "baseline": { "purchase_probability": 0.116701, "will_purchase": false, "threshold": 0.298329,
                "risk_band": "Low", "cluster_id": 2, "persona_name": "Quick Bouncers (C2)",
                "top_shap_drivers": [/* 5 drivers */],
                "class_probabilities": { "purchase": 0.116701, "no_purchase": 0.883299 },
                "predicted_class": 0 },
  "modified": { "...": "same shape" },
  "probability_delta": 0.455213,
  "prediction_changed": true,
  "cluster_changed": true,
  "persona_changed": true,
  "changed_features": [ { "feature": "BounceRates", "baseline": 0.15, "modified": 0.01 }, "..." ],
  "shap_shifts": [ { "feature": "PageValues", "baseline_shap_value": 2.904,
                     "modified_shap_value": 3.213016, "delta": 0.309016,
                     "baseline_direction": "increases_purchase",
                     "modified_direction": "increases_purchase" } ]
}
```

Semantics:

- `probability_delta` compares the **same class** on both sides: modified minus baseline
  purchase probability (`will_purchase` class), on the 0–1 scale. Multiply by 100 for
  percentage points (pp). It is computed from the returned probabilities, so
  `probability_delta == modified.purchase_probability - baseline.purchase_probability`.
- `predicted_class` is `1` when `will_purchase` is true at the model's tuned threshold
  (the project's existing decision rule), else `0`. `class_probabilities` is
  `{"purchase": p, "no_purchase": 1 - p}`.
- Cluster IDs are nominal labels from the trained K-Means model; a persona/cluster change
  is reported as a shift only, never as an improvement.
- `shap_shifts` covers the union of both sides' top-5 SHAP drivers, with values taken from
  the full TreeExplainer vectors on both sides — a feature outside one side's top 5 still
  reports its exact SHAP value and delta there (never estimated, never zero-filled).

## How the real pipelines are reused

`MLService.compare_what_if` (`backend/app/services/ml_service.py`) runs, independently for
each input, exactly the code path behind `POST /api/predict`:

1. the loaded classifier pipeline (`artifacts/classifier_pipeline.joblib`, including its
   `fe` + `prep` preprocessing) via `predict_proba`;
2. the loaded K-Means pipeline (`artifacts/kmeans_pipeline.joblib`) on its behavioural
   features, with persona names from the artifact;
3. the existing local `shap.TreeExplainer` on the preprocessed features (class-1 values).

Models are loaded once at startup (`lifespan`); nothing is retrained per request.
`predict_one` was refactored onto the same internal helpers with its response shape
unchanged. Invalid payloads get the existing HTTP 422 shape, missing artifacts 503, and
unexpected inference failures a generic 500 (no stack traces or paths).

## Frontend (`/what-if`)

- Sliders (+ synced number inputs) for `PageValues`, `BounceRates`, `ExitRates`,
  `ProductRelated_Duration`, `ProductRelated`; dropdowns for `Month`/`VisitorType`
  (options from `feature_schema.json` via `/api/overview`); checkbox for `Weekend`.
  Ranges stay inside the backend-validated bounds.
- Scoring happens only on **Run analysis** or when a preset is clicked — dragging a slider
  makes no API calls. The baseline values are shown next to each control and one click
  restores them.
- Results: side-by-side probability gauges, signed delta badge (pp), predicted-class and
  persona-shift indicators, changed-inputs list, both SHAP driver charts, and a
  driver-shift table — all rendered from the API response. The non-causation disclaimer is
  displayed above the comparison results.

## The three preset scenarios — verified outputs

Executed against the real loaded models (HTTP 200 for all three). Baseline sessions are the
`what_if_presets` baselines from `artifacts/feature_schema.json`; each modified session
differs from its baseline by exactly the changes listed (enforced by the response's
`changed_features` and by frontend unit tests).

### Scenario 1 — Bounce Reduction

Changes: `BounceRates` 0.15 → 0.01, `ExitRates` 0.18 → 0.02.

| | Baseline | Modified |
| --- | --- | --- |
| Purchase probability | 0.116701 | 0.571914 |
| Predicted purchase (`will_purchase`) | false | true |
| Risk band | Low | High |
| Cluster / persona | 2 — Quick Bouncers (C2) | 0 — Product Explorers (C0) |

`probability_delta` = **+0.455213 (+45.5 pp)**; prediction changed: yes; cluster/persona changed: yes.

Main SHAP shifts (delta = modified − baseline): `PageValues` 2.904 → 3.213016 (+0.309016),
`Month_May` +0.076811, `Month_Mar` −0.047107. `ExitRates` (−1.265547 baseline) and
`BounceRates` (−0.396305 baseline) drop out of the modified top 5, while `Total_Pages`
(+0.225054) and `Month_Nov` enter it.

On the baseline session the model heavily penalises the high bounce/exit rates
(`ExitRates` −1.27, `BounceRates` −0.40 SHAP), keeping purchase probability at 11.7% and
placing the session in the "Quick Bouncers" persona. Lowering those two rates removes most
of that penalty in the model's scoring, so the probability rises to 57.2% (above the
0.298 threshold, flipping the prediction) and the behavioural profile is re-assigned to
"Product Explorers". This is the model reacting to features it learned to associate with
non-conversion — it does not show that reducing bounce rates would cause purchases.

### Scenario 2 — High-Value Product Discovery

Changes: `PageValues` 0 → 25, `ProductRelated_Duration` 120s → 1500s. (Note: the artifact's
stored preset also raised `ProductRelated` 8 → 35; the simulator deliberately applies only
the two changes specified for this scenario, so its modified session keeps
`ProductRelated = 8`.)

| | Baseline | Modified |
| --- | --- | --- |
| Purchase probability | 0.007002 | 0.429518 |
| Predicted purchase (`will_purchase`) | false | true |
| Risk band | Low | High |
| Cluster / persona | 0 — Product Explorers (C0) | 0 — Product Explorers (C0) |

`probability_delta` = **+0.422516 (+42.3 pp)**; prediction changed: yes; cluster/persona changed: no.

Main SHAP shift: `PageValues` −1.026882 → +3.712806 (delta +4.739688, direction flips from
decreases to increases purchase); `Month_Mar` delta +0.789297. `BounceRates`,
`ExitRates` and `VisitorType_Returning_Visitor` enter the modified top 5.

`PageValues` is the strongest learned signal in this model: at 0 its SHAP contribution is
−1.03, while at 25 it becomes +3.71 — a swing of +4.74 that by itself explains most of the
+42.3 pp probability jump, with the longer `ProductRelated_Duration` adding a smaller
positive contribution via the duration features. The prediction flips to purchase, but the
K-Means persona does not change: the modified session's behavioural profile is still
closest to the "Product Explorers" centroid. These SHAP values explain the model's
scoring; they are not causal effects of raising PageValues.

### Scenario 3 — Peak-Season Returning Visitor

Changes: `VisitorType` New_Visitor → Returning_Visitor, `Month` Mar → Nov, `Weekend` false → true.

| | Baseline | Modified |
| --- | --- | --- |
| Purchase probability | 0.560057 | 0.496867 |
| Predicted purchase (`will_purchase`) | true | true |
| Risk band | High | High |
| Cluster / persona | 0 — Product Explorers (C0) | 0 — Product Explorers (C0) |

`probability_delta` = **−0.063190 (−6.3 pp)**; prediction changed: no; cluster/persona
changed: no. Note the model scores this modified session *lower* — the simulator reports
the model's output as-is and does not claim an improvement.

Main SHAP shifts: `PageValues` 3.739827 → 2.625757 (delta −1.11407), `ExitRates` −0.053254,
`BounceRates` +0.006516. `Month_Mar` and `VisitorType_Returning_Visitor` leave the top 5;
`Month_Nov` (+0.334498) and `Month_May` (+0.261071) enter it.

Why does the probability fall by ~6.3 pp here? Two descriptive patterns in the training
data (from `artifacts/eda_summary.json`, observed conversion rates — not causal effects)
point the same way as the model: new visitors converted at 24.91% vs returning visitors'
13.93% overall, and in November specifically new visitors converted at 30.55% vs returning
visitors' 24.60%. The model echoes this: the `VisitorType_Returning_Visitor` contribution
(+0.23 on the baseline) leaves the modified top 5, and although `Month_Nov` contributes
positively (+0.33) in the modified session, the `PageValues` contribution drops from
+3.74 to +2.63 through interactions with the changed context — so the combined model score
ends lower even though one changed feature contributes positively. The persona does not
change because K-Means clusters only on the nine numeric behavioural features
(`Administrative` … `PageValues`, per `artifacts/cluster_profiles.json`);
`Month`, `VisitorType` and `Weekend` are not clustering inputs, so this scenario cannot
move the session between personas.

## Run and test locally

Backend (from the repository root, dependencies from `backend/requirements.txt` +
`backend/requirements-dev.txt`):

```bash
python -m pytest backend/tests/ -q          # includes test_what_if.py (real models)
cd backend && uvicorn app.main:app --port 8000
```

Frontend:

```bash
cd frontend
npm install
# .env.local: NEXT_PUBLIC_API_URL=http://localhost:8000
npm run dev                                   # http://localhost:3000/what-if
npm test && npm run lint && npm run typecheck && npm run build
```

## Known limitations

- SHAP shifts report the union of both sides' top-5 driver lists (values are the exact
  TreeExplainer vectors); features outside both top-5 lists are not reported.
- Slider ranges are demo-friendly subsets of the backend-validated bounds (the synced
  number inputs still accept the full validated range).
- What-If outputs are model sensitivity, not causal effects: changing a feature changes
  the model's score because of learned statistical associations in the training data.
