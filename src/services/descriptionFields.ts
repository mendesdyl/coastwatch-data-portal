// Esri exports (US maritime limits, LME, cruise stations, MGRS) put a nested table of field/value rows in a
// KML description. This reads those rows with the browser's own parser (scripts never run, images never load
// for a DOMParser document). Returns nothing outside a browser.
export interface DescriptionRow {
  label: string;
  value: string;
}

/** True for values GIS exports write for "nothing". */
export function isBlankValue(v: string): boolean {
  const t = v.trim();
  return t === "" || /^<null>$/i.test(t);
}

/** Rows of the innermost two-cell table rows, blanks dropped, first occurrence of a label kept. */
export function descriptionFields(html: string): DescriptionRow[] {
  if (typeof DOMParser === "undefined" || !/<t[dh]\b/i.test(html)) return [];
  const doc = new DOMParser().parseFromString(html, "text/html");
  const rows: DescriptionRow[] = [];
  const seen = new Set<string>();
  for (const tr of Array.from(doc.querySelectorAll("tr"))) {
    if (tr.querySelector("table")) continue;
    const cells = Array.from(tr.children).filter((c) => c.tagName === "TD" || c.tagName === "TH");
    if (cells.length !== 2) continue;
    const label = (cells[0]?.textContent ?? "").replace(/\s+/g, " ").trim();
    const value = (cells[1]?.textContent ?? "").replace(/\s+/g, " ").trim();
    if (!label || isBlankValue(value) || seen.has(label)) continue;
    seen.add(label);
    rows.push({ label, value });
  }
  return rows;
}
