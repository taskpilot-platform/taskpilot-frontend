function escapeCell(raw: string): string {
  return raw
    .replace(/\r?\n+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\|/g, "\\|")
    .trim();
}

function rowsToMarkdownTable(rows: string[][]): string | null {
  const nonEmpty = rows.filter((r) => r.some((cell) => cell.trim().length > 0));
  if (nonEmpty.length < 2) return null;

  const colCount = Math.max(...nonEmpty.map((r) => r.length));
  if (colCount < 2) return null;

  const normalize = (row: string[]) => {
    const padded = row.map(escapeCell);
    while (padded.length < colCount) {
      padded.push("");
    }
    return `| ${padded.join(" | ")} |`;
  };

  const header = normalize(nonEmpty[0]);
  const separator = `| ${Array.from({ length: colCount }, () => "---").join(" | ")} |`;
  const body = nonEmpty.slice(1).map(normalize);

  return [header, separator, ...body].join("\n");
}

function parseHtmlTable(html: string): string | null {
  if (typeof DOMParser === "undefined") return null;
  try {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const table = doc.querySelector("table");
    if (!table) return null;

    const trElements = Array.from(table.querySelectorAll("tr"));
    if (trElements.length < 2) return null;

    const rows = trElements.map((tr) =>
      Array.from(tr.querySelectorAll("th, td")).map((cell) => cell.textContent ?? "")
    );
    return rowsToMarkdownTable(rows);
  } catch {
    return null;
  }
}

function parseTsvTable(plain: string): string | null {
  const lines = plain
    .split(/\r?\n/)
    .map((line) => line.replace(/\r$/, ""))
    .filter((line) => line.trim().length > 0);
  if (lines.length < 2) return null;

  const tabbedLines = lines.filter((line) => line.includes("\t"));
  if (tabbedLines.length < 2) return null;

  const rows = lines.map((line) => line.split("\t"));
  const colCounts = rows.map((r) => r.length).filter((c) => c >= 2);
  if (colCounts.length < 2) return null;

  const firstCount = colCounts[0];
  const consistent = colCounts.every((c) => c === firstCount);
  if (!consistent) return null;

  return rowsToMarkdownTable(rows);
}

export function extractPastedMarkdownTable(
  clipboardData: Pick<DataTransfer, "getData"> | null | undefined
): string | null {
  if (!clipboardData) return null;

  const html = clipboardData.getData("text/html") || "";
  if (/<table[\s>]/i.test(html)) {
    const md = parseHtmlTable(html);
    if (md) return md;
  }

  const plain = clipboardData.getData("text/plain") || "";
  if (plain.includes("\t")) {
    return parseTsvTable(plain);
  }

  return null;
}

export function isMultilineText(text: string): boolean {
  return /\r?\n/.test(text);
}
