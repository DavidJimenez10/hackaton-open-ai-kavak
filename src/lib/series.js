export function parseCSV(csvText) {
  if (!csvText || !csvText.trim()) return [];
  const trimmed = csvText.trim();
  if (!trimmed.includes(",")) return [];

  const rows = trimmed.split(/\r?\n/).map((row) => row.split(","));
  if (rows.length < 2) return [];

  const headers = rows[0].map((header) => header.trim().toLowerCase());

  return rows.slice(1).map((cells) => {
    const entry = {};
    headers.forEach((header, index) => {
      entry[header] = (cells[index] ?? "").trim();
    });
    return entry;
  });
}

export function asNumber(value) {
  const numericValue = Number.parseFloat(value);
  return Number.isFinite(numericValue) ? numericValue : null;
}
