/* Small numeric helpers shared by the PDF modules. Boxes are [x0, y0, x1, y1] in page points, origin top left. */

export const mul = (m, n) => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];

/** Bounding box of an axis-aligned rectangle after transform m. */
export function boxOf(m, x0, y0, x1, y1) {
  const xs = [], ys = [];
  for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) {
    xs.push(m[0] * x + m[2] * y + m[4]); ys.push(m[1] * x + m[3] * y + m[5]);
  }
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

export const union = (a, b) => a ? [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])] : b.slice();
export const area = b => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
export const overlap = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
export const inside = (b, x, y, pad = 0) => x >= b[0] - pad && x <= b[2] + pad && y >= b[1] - pad && y <= b[3] + pad;

export function median(a) {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y), h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
}
export function quantile(a, q) {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))];
}
/** Most common value, after rounding to `step`, weighted; returns { value, weight, total }. */
export function mode(values, weights, step = 1) {
  const h = new Map(); let total = 0, best = null, top = -1;
  values.forEach((v, i) => {
    const k = Math.round(v / step), w = weights ? weights[i] : 1;
    total += w; h.set(k, (h.get(k) || 0) + w);
  });
  for (const [k, w] of h) {
    const s = w + 0.5 * ((h.get(k - 1) || 0) + (h.get(k + 1) || 0));   // neighbours vote: rounding must not split a peak
    if (s > top) { top = s; best = k; }
  }
  return { value: best === null ? 0 : best * step, weight: h.get(best) || 0, total };
}
