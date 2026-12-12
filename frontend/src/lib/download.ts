export function downloadText(
  filename: string,
  content: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Revoke on the next tick so Safari can start the download before the URL is freed.
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function startsWithFormulaPrefix(text: string): boolean {
  if (text.length === 0) {
    return false;
  }
  return text[0] === "=" ||
    text[0] === "+" ||
    text[0] === "-" ||
    text[0] === "@" ||
    text[0] === "\t" ||
    text[0] === "\r";
}

function isDecimalNumber(text: string): boolean {
  if (text.length === 0) {
    return false;
  }

  let index = 0;
  if (text[index] === "+" || text[index] === "-") {
    index += 1;
  }

  let digitCount = 0;
  while (index < text.length && text[index] >= "0" && text[index] <= "9") {
    digitCount += 1;
    index += 1;
  }
  if (index < text.length && text[index] === ".") {
    index += 1;
    while (index < text.length && text[index] >= "0" && text[index] <= "9") {
      digitCount += 1;
      index += 1;
    }
  }
  if (digitCount === 0) {
    return false;
  }
  if (index < text.length && (text[index] === "e" || text[index] === "E")) {
    index += 1;
    if (text[index] === "+" || text[index] === "-") {
      index += 1;
    }
    const exponentStart = index;
    while (index < text.length && text[index] >= "0" && text[index] <= "9") {
      index += 1;
    }
    if (index === exponentStart) {
      return false;
    }
  }
  return index === text.length;
}

export function escapeCsvValue(value: string | number | boolean): string {
  let text = String(value);
  if (typeof value === "string" && startsWithFormulaPrefix(text) && !isDecimalNumber(text)) {
    text = `'${text}`;
  }
  if (text.includes('"') || text.includes(",") || text.includes("\n") || text.includes("\r")) {
    return `"${text.split('"').join('""')}"`;
  }
  return text;
}

export function toCsv(columns: string[], rows: Array<Array<string | number | boolean>>): string {
  const header = columns.map(escapeCsvValue).join(",");
  const body = rows.map((row) => row.map(escapeCsvValue).join(",")).join("\n");
  return `${header}\n${body}\n`;
}
