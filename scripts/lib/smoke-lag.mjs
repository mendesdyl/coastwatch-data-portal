/** Days the smoke check starts its walk back before today: env override (probing), else the layer's `latencyDays`. */
export function smokeLag(layer, envValue) {
  const n = Number(envValue ?? layer.latencyDays ?? 0);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}
