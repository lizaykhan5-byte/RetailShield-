function safeCell(value: unknown) {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
  return `"${text.replace(/"/g, '""')}"`;
}

export function downloadCsv<T>(filename: string, rows: T[], columns: [string, (row: T) => unknown][]) {
  const lines = [columns.map(([title]) => safeCell(title)).join(",")];
  for (const row of rows) lines.push(columns.map(([, get]) => safeCell(get(row))).join(","));
  const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${filename}_${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}
