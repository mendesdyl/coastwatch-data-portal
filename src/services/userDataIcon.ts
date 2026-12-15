// The SVG for a marker icon (path data from config/userdata.json, 24 x 24 box). Pure.

/** Dark outline for light fills and white for dark ones, so a marker shows on imagery and on land. */
export function outlineFor(hex: string): string {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return "#ffffff";
  const [r, g, b] = [m[1], m[2], m[3]].map((h) => parseInt(h as string, 16));
  const lum = (0.299 * (r as number) + 0.587 * (g as number) + 0.114 * (b as number)) / 255;
  return lum > 0.6 ? "#14202b" : "#ffffff";
}

/** A complete SVG document, `size` px square. */
export function iconSvg(path: string, color: string, size: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24"><path d="${path}" fill="${color}" fill-rule="evenodd" stroke="${outlineFor(color)}" stroke-width="1.2" stroke-linejoin="round"/></svg>`;
}

export function iconDataUrl(path: string, color: string, size: number): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(iconSvg(path, color, size))}`;
}
