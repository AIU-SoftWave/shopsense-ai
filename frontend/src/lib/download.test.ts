import { describe, expect, it } from "vitest";

import { escapeCsvValue, toCsv } from "./download";

describe("escapeCsvValue", () => {
  it.each(["=1+1", "+1+1", "@HYPERLINK"])(
    "protects formula-like values starting with %s",
    (value) => {
      expect(escapeCsvValue(value)).toBe(`'${value}`);
    },
  );

  it("preserves numeric-looking signed strings", () => {
    expect(escapeCsvValue("-12.5")).toBe("-12.5");
    expect(escapeCsvValue("+3")).toBe("+3");
  });

  it("quotes delimiters, quotes, and embedded line breaks", () => {
    expect(escapeCsvValue('first,"second"\nthird')).toBe('"first,""second""\nthird"');
  });

  it("protects formula-like values when the escaped result needs CSV quoting", () => {
    expect(escapeCsvValue('=HYPERLINK("https://example.com")')).toBe(
      `"'=HYPERLINK(""https://example.com"")"`,
    );
  });

  it("handles tabs and carriage returns as formula prefixes", () => {
    expect(escapeCsvValue("\tSUM(A1)")).toBe("'\tSUM(A1)");
    expect(escapeCsvValue("\rSUM(A1)")).toBe("\"'\rSUM(A1)\"");
  });

  it("does not regress on long formula-like input", () => {
    const value = `=${"A".repeat(100_000)}`;
    expect(escapeCsvValue(value)).toBe(`'${value}`);
  });
});

describe("toCsv", () => {
  it("escapes headers and cells and emits a final newline", () => {
    expect(
      toCsv(["name", "=1+1"], [
        ["A, B", 'say "hi"'],
        ["line one\nline two", 4],
      ]),
    ).toBe(
      `name,'=1+1\n"A, B","say ""hi"""\n"line one\nline two",4\n`,
    );
  });
});
