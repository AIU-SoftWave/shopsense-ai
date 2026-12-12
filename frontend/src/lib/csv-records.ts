export const MAX_CSV_DATA_ROWS = 5_000;

interface CsvScanState {
  recordCount: number;
  inQuotes: boolean;
  atFieldStart: boolean;
  recordHasContent: boolean;
}

function consumeQuotedCharacter(
  state: CsvScanState,
  character: string,
  nextCharacter: string | undefined,
): boolean {
  state.recordHasContent = true;
  if (character !== '"') {
    return false;
  }
  if (nextCharacter === '"') {
    return true;
  }
  state.inQuotes = false;
  return false;
}

function consumeOutsideQuoteCharacter(
  state: CsvScanState,
  character: string,
  nextCharacter: string | undefined,
): boolean {
  if (character === '"' && state.atFieldStart) {
    state.inQuotes = true;
    state.atFieldStart = false;
    state.recordHasContent = true;
    return false;
  }
  if (character === ",") {
    state.atFieldStart = true;
    state.recordHasContent = true;
    return false;
  }
  if (character === "\r" || character === "\n") {
    if (state.recordHasContent) {
      state.recordCount += 1;
    }
    state.atFieldStart = true;
    state.recordHasContent = false;
    return character === "\r" && nextCharacter === "\n";
  }
  state.atFieldStart = false;
  state.recordHasContent = true;
  return false;
}

export function countCsvDataRows(csv: string): number | null {
  const state: CsvScanState = {
    recordCount: 0,
    inQuotes: false,
    atFieldStart: true,
    recordHasContent: false,
  };

  for (let index = 0; index < csv.length; index += 1) {
    const character = csv[index];
    const nextCharacter = csv[index + 1];
    const skipNext = state.inQuotes
      ? consumeQuotedCharacter(state, character, nextCharacter)
      : consumeOutsideQuoteCharacter(state, character, nextCharacter);
    if (skipNext) {
      index += 1;
    }
  }

  if (state.inQuotes) {
    return null;
  }
  if (state.recordHasContent) {
    state.recordCount += 1;
  }
  return Math.max(state.recordCount - 1, 0);
}

export function getCsvDataRowsError(csv: string): string | null {
  const rowCount = countCsvDataRows(csv);
  if (rowCount === null) {
    return "The CSV contains an unterminated quoted field.";
  }
  if (rowCount === 0) {
    return "The CSV must contain at least one data row.";
  }
  if (rowCount > MAX_CSV_DATA_ROWS) {
    return `The CSV contains more than ${MAX_CSV_DATA_ROWS.toLocaleString("en-US")} data rows.`;
  }
  return null;
}
