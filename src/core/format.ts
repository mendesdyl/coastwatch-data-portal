// Display formatting shared by the UI. Pure.

/** 23.5, -68.25 → "23.5000° N, 68.2500° W". Longitudes are wrapped to [-180, 180). */
export function formatLonLat(lon: number, lat: number, digits = 4): string {
  const wrapped = wrapLon(lon);
  const ns = lat >= 0 ? "N" : "S";
  const ew = wrapped >= 0 ? "E" : "W";
  return `${Math.abs(lat).toFixed(digits)}° ${ns}, ${Math.abs(wrapped).toFixed(digits)}° ${ew}`;
}

/** Wrap to [-180, 180). In-range values are returned untouched (no float drift). */
export function wrapLon(lon: number): number {
  if (lon >= -180 && lon < 180) return lon;
  return ((((lon + 180) % 360) + 360) % 360) - 180;
}

/** Kelvin value → { c, f } rounded for display. */
export function kelvinTo(k: number): { c: number; f: number } {
  const c = k - 273.15;
  return { c: Math.round(c * 100) / 100, f: Math.round((c * 9) / 5 + 32) / 1 };
}
