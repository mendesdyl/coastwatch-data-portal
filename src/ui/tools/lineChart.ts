// Geometry for the time-series line chart (pure: no DOM, no Lit). The chart is a small hand-rolled SVG
// instead of Plotly: Plotly is ~1 MB minified (a lazy chunk is still a megabyte on a phone), pulls a
// third-party bundle into a static site, and we need only lines, axes, a hover read-out and a table.
export interface ChartSeries {
  label: string;
  times: string[];
  values: (number | null)[];
}

export interface ChartBox {
  width: number;
  height: number;
  margin: { top: number; right: number; bottom: number; left: number };
}

export interface ChartPoint {
  x: number;
  y: number;
  time: string;
  value: number;
}

export interface Chart {
  /** One entry per input series; `d` is an SVG path (gaps at missing values). */
  lines: { label: string; d: string; points: ChartPoint[] }[];
  xTicks: { x: number; label: string }[];
  yTicks: { y: number; label: string }[];
  /** True when there is nothing to draw (no numeric values). */
  empty: boolean;
}

/** About `count` round tick values covering [min, max] (1, 2, 5 × 10^n steps). */
export function niceTicks(min: number, max: number, count = 5): number[] {
  if (!(max > min)) return [min];
  const raw = (max - min) / Math.max(1, count - 1);
  const pow = 10 ** Math.floor(Math.log10(raw));
  const frac = raw / pow;
  const step = (frac <= 1 ? 1 : frac <= 2 ? 2 : frac <= 5 ? 5 : 10) * pow;
  const first = Math.ceil(min / step - 1e-9) * step;
  const out: number[] = [];
  for (let v = first; v <= max + step * 1e-9; v += step) out.push(Number(v.toPrecision(12)));
  return out;
}

const tickLabel = (v: number, step: number): string => {
  const decimals = Math.max(0, -Math.floor(Math.log10(step)));
  return v.toFixed(Math.min(decimals, 6));
};

const iso = (ms: number, withHour: boolean) => {
  const s = new Date(ms).toISOString();
  return withHour ? `${s.slice(5, 10)} ${s.slice(11, 16)}` : s.slice(0, 10);
};

export function buildChart(series: ChartSeries[], box: ChartBox): Chart {
  const { width, height, margin } = box;
  const w = width - margin.left - margin.right;
  const h = height - margin.top - margin.bottom;
  const pts = series.map((s) =>
    s.times.flatMap((t, i) => {
      const v = s.values[i];
      const ms = Date.parse(t);
      return typeof v === "number" && Number.isFinite(ms) ? [{ ms, v, t }] : [];
    }),
  );
  const all = pts.flat();
  if (all.length === 0) return { lines: [], xTicks: [], yTicks: [], empty: true };
  let x0 = Math.min(...all.map((p) => p.ms));
  let x1 = Math.max(...all.map((p) => p.ms));
  let y0 = Math.min(...all.map((p) => p.v));
  let y1 = Math.max(...all.map((p) => p.v));
  if (x1 === x0) {
    x0 -= 432e5;
    x1 += 432e5;
  }
  if (y1 === y0) {
    const pad = Math.abs(y0) * 0.05 || 1;
    y0 -= pad;
    y1 += pad;
  }
  const yTickValues = niceTicks(y0, y1, 5);
  const yStep = yTickValues.length > 1 ? (yTickValues[1] ?? 1) - (yTickValues[0] ?? 0) : 1;
  // Pad the y range a little so a line does not sit on the frame.
  const padY = (y1 - y0) * 0.06;
  y0 -= padY;
  y1 += padY;
  const sx = (ms: number) => margin.left + ((ms - x0) / (x1 - x0)) * w;
  const sy = (v: number) => margin.top + (1 - (v - y0) / (y1 - y0)) * h;
  const round = (n: number) => Math.round(n * 10) / 10;

  const lines = series.map((s, k) => {
    const set = new Map((pts[k] ?? []).map((p) => [p.t, p]));
    let d = "";
    let pen = false;
    const points: ChartPoint[] = [];
    s.times.forEach((t, i) => {
      const p = set.get(t);
      if (!p || s.values[i] !== p.v) {
        pen = false;
        return;
      }
      const x = round(sx(p.ms));
      const y = round(sy(p.v));
      d += `${pen ? "L" : "M"}${x} ${y}`;
      pen = true;
      points.push({ x, y, time: t, value: p.v });
    });
    return { label: s.label, d, points };
  });

  const spanDays = (x1 - x0) / 864e5;
  const nx = Math.max(2, Math.min(6, Math.floor(w / 90)));
  const xTicks = Array.from({ length: nx }, (_, i) => {
    const ms = x0 + ((x1 - x0) * i) / (nx - 1);
    return { x: round(sx(ms)), label: iso(ms, spanDays < 3) };
  });
  const yTicks = yTickValues
    .filter((v) => v >= y0 && v <= y1)
    .map((v) => ({ y: round(sy(v)), label: tickLabel(v, yStep) }));
  return { lines, xTicks, yTicks, empty: false };
}
