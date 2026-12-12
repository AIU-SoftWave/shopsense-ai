import { describe, expect, it } from "vitest";

import type { SessionInput, WhatIfPreset } from "./types";
import {
  buildPreset,
  diffSessions,
  formatProbabilityDelta,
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
