import { describe, expect, it } from "vitest";

import { buildPayload } from "./predictor";
import type { FeatureSchema, SessionInput, ValidationIssue, WhatIfPreset } from "./types";
import {
  CONTROL_FIELDS,
  buildPreset,
  deltaBadgeTone,
  diffSessions,
  formatProbabilityDelta,
  isWhatIfStale,
  mapWhatIfValidationIssues,
  numberInputConfig,
  sessionToFormValues,
} from "./what-if";

const BASELINE: SessionInput = {
  Administrative: 2,
  Administrative_Duration: 60,
  Informational: 0,
  Informational_Duration: 0,
  ProductRelated: 8,
  ProductRelated_Duration: 120,
  BounceRates: 0.15,
  ExitRates: 0.18,
  PageValues: 0,
  SpecialDay: 0,
  Month: "Mar",
  OperatingSystems: 2,
  Browser: 2,
  Region: 1,
  TrafficType: 2,
  VisitorType: "New_Visitor",
  Weekend: false,
};

const COLUMNS = Object.keys(BASELINE);

function preset(id: string, baseline: SessionInput): WhatIfPreset {
  return { id, name: id, description: "", baseline, modified: baseline };
}

describe("buildPreset", () => {
  it("bounce reduction changes only BounceRates and ExitRates", () => {
    const { modified } = buildPreset(preset("bounce_reduction", BASELINE));
    expect(diffSessions(BASELINE, modified, COLUMNS).map((c) => c.feature)).toEqual([
      "BounceRates",
      "ExitRates",
    ]);
    expect(modified.BounceRates).toBe(0.01);
    expect(modified.ExitRates).toBe(0.02);
  });

  it("high-value discovery changes only PageValues and ProductRelated_Duration", () => {
    const { modified } = buildPreset(preset("high_value_discovery", BASELINE));
    expect(modified.PageValues).toBe(25);
    expect(modified.ProductRelated_Duration).toBe(1500);
    expect(modified.ProductRelated).toBe(8);
    expect(diffSessions(BASELINE, modified, COLUMNS)).toHaveLength(2);
  });

  it("peak-season scenario changes VisitorType, Month and Weekend", () => {
    const { modified } = buildPreset(preset("peak_season_returning", BASELINE));
    expect(modified.VisitorType).toBe("Returning_Visitor");
    expect(modified.Month).toBe("Nov");
    expect(modified.Weekend).toBe(true);
    expect(diffSessions(BASELINE, modified, COLUMNS).map((c) => c.feature)).toEqual([
      "Month",
      "VisitorType",
      "Weekend",
    ]);
  });

  it("preserves the original modified session and labels for unknown preset ids", () => {
    const customModified = { ...BASELINE, PageValues: 42, Browser: 5 };
    const result = buildPreset({
      id: "some_unknown_preset",
      name: "Custom preset",
      description: "Keep me",
      baseline: BASELINE,
      modified: customModified,
    });
    expect(result.modified).toEqual(customModified);
    expect(result.name).toBe("Custom preset");
    expect(result.description).toBe("Keep me");
  });
});

function issue(loc: string[], msg: string): ValidationIssue {
  return { loc, msg, type: "test" };
}

describe("mapWhatIfValidationIssues", () => {
  it("maps an error on a visible control to that field", () => {
    const { mapped, extras } = mapWhatIfValidationIssues(
      [issue(["modified", "BounceRates"], "too high")],
      CONTROL_FIELDS,
    );
    expect(mapped).toEqual({ BounceRates: "too high" });
    expect(extras).toEqual([]);
  });

  it("surfaces a baseline-only field error instead of dropping it", () => {
    const { mapped, extras } = mapWhatIfValidationIssues(
      [issue(["baseline", "SpecialDay"], "bad special day")],
      CONTROL_FIELDS,
    );
    expect(mapped).toEqual({});
    expect(extras).toEqual(["SpecialDay: bad special day"]);
  });

  it("surfaces errors on unexposed fields such as Browser", () => {
    const { mapped, extras } = mapWhatIfValidationIssues(
      [issue(["modified", "Browser"], "unknown browser")],
      CONTROL_FIELDS,
    );
    expect(mapped.Browser).toBeUndefined();
    expect(extras).toEqual(["Browser: unknown browser"]);
  });

  it("keeps both mapped and unmapped issues when several are returned", () => {
    const { mapped, extras } = mapWhatIfValidationIssues(
      [
        issue(["modified", "PageValues"], "too large"),
        issue(["modified", "Administrative"], "too many"),
        issue(["Weekend"], "required"),
      ],
      CONTROL_FIELDS,
    );
    expect(mapped).toEqual({ PageValues: "too large", Weekend: "required" });
    expect(extras).toEqual(["Administrative: too many"]);
  });
});

// Schema whose defaults are realistic dataset defaults (e.g. BounceRates 0.0029,
// ProductRelated_Duration 608.9429), mirroring artifacts/feature_schema.json.
function makeSchema(): FeatureSchema {
  const numericDefaults: Record<string, number> = {
    Administrative: 1,
    Administrative_Duration: 9,
    Informational: 0,
    Informational_Duration: 0,
    ProductRelated: 18,
    ProductRelated_Duration: 608.9429,
    BounceRates: 0.0029,
    ExitRates: 0.025,
    PageValues: 0,
    SpecialDay: 0,
  };
  const numericDtype: Record<string, "int" | "float"> = {
    Administrative: "int",
    Administrative_Duration: "float",
    Informational: "int",
    Informational_Duration: "float",
    ProductRelated: "int",
    ProductRelated_Duration: "float",
    BounceRates: "float",
    ExitRates: "float",
    PageValues: "float",
    SpecialDay: "float",
  };
  return {
    raw_input_columns: COLUMNS,
    numeric_features: Object.fromEntries(
      Object.entries(numericDefaults).map(([column, def]) => [
        column,
        { dtype: numericDtype[column], min: 0, p5: 0, median: def, p95: 10, max: 1000, default: def },
      ]),
    ) as FeatureSchema["numeric_features"],
    categorical_features: {
      Month: {
        dtype: "str",
        allowed_values: ["Feb", "Mar", "May", "June", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
        default: "May",
      },
      OperatingSystems: { dtype: "int", allowed_values: [1, 2], default: 2 },
      Browser: { dtype: "int", allowed_values: [1, 2], default: 2 },
      Region: { dtype: "int", allowed_values: [1], default: 1 },
      TrafficType: { dtype: "int", allowed_values: [1, 2], default: 2 },
      VisitorType: {
        dtype: "str",
        allowed_values: ["Returning_Visitor", "New_Visitor", "Other"],
        default: "Returning_Visitor",
      },
      Weekend: { dtype: "bool", allowed_values: [false, true], default: false },
    },
    what_if_presets: [],
  };
}

describe("numberInputConfig and backend ranges", () => {
  it("uses backend bounds (not slider bounds) and step=any for float fields", () => {
    const schema = makeSchema();
    expect(numberInputConfig(schema, "PageValues")).toEqual({ min: 0, max: 10000, step: "any" });
    expect(numberInputConfig(schema, "BounceRates")).toEqual({ min: 0, max: 0.2, step: "any" });
    expect(numberInputConfig(schema, "ProductRelated_Duration")).toEqual({
      min: 0,
      max: 1000000,
      step: "any",
    });
    expect(numberInputConfig(schema, "ProductRelated")).toEqual({ min: 0, max: 5000, step: 1 });
  });

  it("accepts realistic defaults, decimals, and values beyond slider bounds", () => {
    const schema = makeSchema();
    const values = sessionToFormValues({
      ...BASELINE,
      BounceRates: 0.0029,
      ProductRelated_Duration: 608.9429,
      PageValues: 500,
    });
    const { payload, errors } = buildPayload(schema, values);
    expect(errors).toEqual({});
    expect(payload?.BounceRates).toBe(0.0029);
    expect(payload?.ProductRelated_Duration).toBe(608.9429);
    expect(payload?.PageValues).toBe(500);
  });

  it("rejects values outside backend bounds", () => {
    const schema = makeSchema();
    const values = sessionToFormValues({ ...BASELINE, BounceRates: 0.21, PageValues: 10001 });
    const { payload, errors } = buildPayload(schema, values);
    expect(payload).toBeNull();
    expect(errors.BounceRates).toBeDefined();
    expect(errors.PageValues).toBeDefined();
  });
});

describe("stale results and delta tone", () => {
  it("isWhatIfStale tracks edits after a run and clears after a re-run", () => {
    const run = { baseline: BASELINE, modified: { ...BASELINE, PageValues: 25 } };
    expect(isWhatIfStale(run, BASELINE, run.modified, COLUMNS)).toBe(false);
    expect(isWhatIfStale(run, BASELINE, { ...run.modified, PageValues: 30 }, COLUMNS)).toBe(true);
    expect(isWhatIfStale(run, BASELINE, null, COLUMNS)).toBe(true);
    expect(isWhatIfStale(null, BASELINE, BASELINE, COLUMNS)).toBe(false);
  });

  it("deltaBadgeTone maps sign without nested ternaries", () => {
    expect(deltaBadgeTone(0.1)).toBe("success");
    expect(deltaBadgeTone(-0.1)).toBe("danger");
    expect(deltaBadgeTone(0)).toBe("neutral");
  });
});

describe("session helpers", () => {
  it("sessionToFormValues preserves all 17 fields with correct types", () => {
    const values = sessionToFormValues(BASELINE);
    expect(Object.keys(values)).toHaveLength(17);
    expect(values.Month).toBe("Mar");
    expect(values.Weekend).toBe(false);
    expect(values.BounceRates).toBe("0.15");
  });

  it("diffSessions returns an empty list for identical sessions", () => {
    expect(diffSessions(BASELINE, { ...BASELINE }, COLUMNS)).toEqual([]);
  });

  it("formatProbabilityDelta renders signed percentage points", () => {
    expect(formatProbabilityDelta(0.423)).toBe("+42.3 pp");
    expect(formatProbabilityDelta(-0.1)).toBe("-10.0 pp");
    expect(formatProbabilityDelta(0)).toBe("0.0 pp");
  });
});
