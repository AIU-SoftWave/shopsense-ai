import { describe, expect, it } from "vitest";

import { countCsvDataRows, getCsvDataRowsError, MAX_CSV_DATA_ROWS } from "./csv-records";

describe("countCsvDataRows", () => {
  it("counts logical records rather than embedded quoted newlines", () => {
    const csv = 'id,description\r\n1,"first line\r\nsecond line"\r\n2,"escaped ""quote"""\r\n';

    expect(countCsvDataRows(csv)).toBe(2);
  });

  it("ignores blank lines and excludes the header", () => {
    expect(countCsvDataRows("id,value\n\n1,one\n2,two\n")).toBe(2);
    expect(countCsvDataRows("id,value\n")).toBe(0);
  });

  it("reports an unterminated quoted field as invalid", () => {
    expect(countCsvDataRows('id,value\n1,"unfinished')).toBeNull();
    expect(getCsvDataRowsError('id,value\n1,"unfinished')).toMatch(/unterminated/);
  });

  it("enforces the backend row limit without counting the header", () => {
    const atLimit = `id\n${Array.from({ length: MAX_CSV_DATA_ROWS }, (_, index) => index).join("\n")}`;
    const overLimit = `${atLimit}\nextra`;

    expect(countCsvDataRows(atLimit)).toBe(MAX_CSV_DATA_ROWS);
    expect(getCsvDataRowsError(atLimit)).toBeNull();
    expect(getCsvDataRowsError(overLimit)).toMatch(/5,000 data rows/);
  });

  it("rejects a header-only CSV before upload", () => {
    expect(getCsvDataRowsError("id,value\n")).toMatch(/at least one data row/);
  });

  it("handles a malformed quoted field with a large payload without hanging", () => {
    const malformed = `id,value\n1,"${"x".repeat(100_000)}\n`;
    expect(countCsvDataRows(malformed)).toBeNull();
  });
});
