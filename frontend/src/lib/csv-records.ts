export const MAX_CSV_DATA_ROWS = 5_000;

export function countCsvDataRows(csv: string): number | null {
  let recordCount = 0;
  let inQuotes = false;
  let atFieldStart = true;
  let recordHasContent = false;

  for (let index = 0; index < csv.length; index += 1) {
    const character = csv[index];

    if (inQuotes) {
      recordHasContent = true;
      if (character === '"') {
        if (csv[index + 1] === '"') {
          index += 1;
        } else {
          inQuotes = false;
        }
      }
      continue;
    }

    if (character === '"' && atFieldStart) {
      inQuotes = true;
      atFieldStart = false;
      recordHasContent = true;
      continue;
    }
    if (character === ",") {
      atFieldStart = true;
      recordHasContent = true;
      continue;
    }
    if (character === "\r" || character === "\n") {
      if (recordHasContent) {
        recordCount += 1;
      }
      if (character === "\r" && csv[index + 1] === "\n") {
        index += 1;
      }
      atFieldStart = true;
      recordHasContent = false;
      continue;
    }

    atFieldStart = false;
    recordHasContent = true;
  }

  if (inQuotes) {
    return null;
  }
  if (recordHasContent) {
    recordCount += 1;
  }
  return Math.max(recordCount - 1, 0);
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
