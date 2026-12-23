import type { Box, Mat, Pt, Sub } from './types';

export const ID: Mat = [1, 0, 0, 1, 0, 0];
export const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const lerp = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const mul = (a: Mat, b: Mat): Mat => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
export const inv = (m: Mat): Mat => { const d = m[0] * m[3] - m[1] * m[2] || 1e-12; return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]; };
export const ap = (m: Mat, x: number, y: number): Pt => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
export const around = (c: Pt, m: Mat): Mat => mul([1, 0, 0, 1, c[0], c[1]], mul(m, [1, 0, 0, 1, -c[0], -c[1]]));
export const rotM = (r: number): Mat => [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0];
export const moveM = (x: number, y: number): Mat => [1, 0, 0, 1, x, y];
/** Matrisin ortalama büyütmesi (çizgi kalınlığı için). */
export const scaleOf = (m: Mat) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));

export const NOBOX: Box = [Infinity, Infinity, -Infinity, -Infinity];
export const ok = (b: Box) => b[0] <= b[2] && b[1] <= b[3];
export const unite = (a: Box, b: Box): Box => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
export const cross = (a: Box, b: Box): Box => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
export const hits = (a: Box, b: Box) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
export const grow = (b: Box, d: number): Box => [b[0] - d, b[1] - d, b[2] + d, b[3] + d];
export const boxPts = (l: Pt[]): Box => l.reduce<Box>((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], NOBOX);
export const corners = (b: Box): Pt[] => [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]];
export const boxM = (m: Mat, b: Box): Box => ok(b) ? boxPts(corners(b).map(p => ap(m, p[0], p[1]))) : b;
export const centre = (b: Box): Pt => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];

// ---------- Bézier ----------
export type Cub = [Pt, Pt, Pt, Pt];
export const count = (s: Sub) => s.p.length / 6;
/** Alt yolun parça sayısı. */
export const segs = (s: Sub) => Math.max(0, count(s) - (s.c ? 0 : 1));
export function cub(s: Sub, i: number): Cub { const p = s.p, a = i * 6, b = ((i + 1) % count(s)) * 6; return [[p[a], p[a + 1]], [p[a + 4], p[a + 5]], [p[b + 2], p[b + 3]], [p[b], p[b + 1]]]; }
export const at = (c: Cub, t: number): Pt => { const u = 1 - t, a = u * u * u, b = 3 * u * u * t, d = 3 * u * t * t, e = t * t * t; return [a * c[0][0] + b * c[1][0] + d * c[2][0] + e * c[3][0], a * c[0][1] + b * c[1][1] + d * c[2][1] + e * c[3][1]]; };
export const splitCub = (c: Cub, t: number): [Cub, Cub] => { const a = lerp(c[0], c[1], t), b = lerp(c[1], c[2], t), d = lerp(c[2], c[3], t), e = lerp(a, b, t), f = lerp(b, d, t), g = lerp(e, f, t); return [[c[0], a, e, g], [g, f, d, c[3]]]; };
export const straight = (c: Cub) => dist(c[0], c[1]) < 1e-6 && dist(c[2], c[3]) < 1e-6;
/** Uç teğeti; kol yoksa bir sonraki noktaya bakar. */
export const tangent = (c: Cub, end: 0 | 1): Pt => { const l = end ? [c[3], c[2], c[1], c[0]] : [c[0], c[1], c[2], c[3]]; for (let i = 1; i < 4; i++) { const d = dist(l[0], l[i]); if (d > 1e-6) return [(l[i][0] - l[0][0]) / d, (l[i][1] - l[0][1]) / d]; } return [1, 0]; };
function cubBox(c: Cub): Box {
  let b = boxPts([c[0], c[3]]); if (straight(c)) return b;
  for (const k of [0, 1] as const) {
    const [p0, p1, p2, p3] = [c[0][k], c[1][k], c[2][k], c[3][k]], A = -p0 + 3 * p1 - 3 * p2 + p3, B = 2 * (p0 - 2 * p1 + p2), C = p1 - p0, ts: number[] = [];
    if (Math.abs(A) < 1e-9) { if (Math.abs(B) > 1e-9) ts.push(-C / B); } else { const D = B * B - 4 * A * C; if (D >= 0) { const q = Math.sqrt(D); ts.push((-B + q) / (2 * A), (-B - q) / (2 * A)); } }
    for (const t of ts) if (t > 0 && t < 1) b = unite(b, boxPts([at(c, t)]));
  } return b;
}
export const subBox = (s: Sub): Box => { let b: Box = s.p.length ? [s.p[0], s.p[1], s.p[0], s.p[1]] : NOBOX; for (let i = 0; i < segs(s); i++) b = unite(b, cubBox(cub(s, i))); return b; };
export const subsBox = (l: Sub[]) => l.reduce<Box>((b, s) => unite(b, subBox(s)), NOBOX);
export const mapSub = (s: Sub, m: Mat): Sub => { const p = s.p.slice(); for (let i = 0; i < p.length; i += 2) { const q = ap(m, p[i], p[i + 1]); p[i] = q[0]; p[i + 1] = q[1]; } return { c: s.c, p }; };
/** Eğriyi doğru parçalarına açar. */
export function flat(s: Sub, tol = 0.25): Pt[] {
  const o: Pt[] = s.p.length ? [[s.p[0], s.p[1]]] : [];
  for (let i = 0; i < segs(s); i++) { const c = cub(s, i); if (straight(c)) { o.push(c[3]); continue; } const d = Math.hypot(c[0][0] - 2 * c[1][0] + c[2][0], c[0][1] - 2 * c[1][1] + c[2][1]) + Math.hypot(c[1][0] - 2 * c[2][0] + c[3][0], c[1][1] - 2 * c[2][1] + c[3][1]), n = Math.min(64, Math.max(2, Math.ceil(Math.sqrt(d / tol)))); for (let k = 1; k <= n; k++) o.push(at(c, k / n)); }
  return o;
}
export interface Near { sub: number; seg: number; t: number; p: Pt; d: number }
/** Yollar üzerindeki en yakın nokta. */
export function nearest(l: Sub[], q: Pt, max = Infinity): Near | null {
  let r: Near | null = null, best = max;
  l.forEach((s, si) => { for (let i = 0; i < segs(s); i++) {
    const c = cub(s, i), b = boxPts(c); if (q[0] < b[0] - best || q[0] > b[2] + best || q[1] < b[1] - best || q[1] > b[3] + best) continue;
    let t = 0, d = Infinity;
    if (straight(c)) { const dx = c[3][0] - c[0][0], dy = c[3][1] - c[0][1], L = dx * dx + dy * dy; let u = L ? Math.max(0, Math.min(1, ((q[0] - c[0][0]) * dx + (q[1] - c[0][1]) * dy) / L)) : 0; d = dist(q, [c[0][0] + u * dx, c[0][1] + u * dy]); /* eğri parametresi: 3t²-2t³ = u */ let a = 0, z = 1; for (let k = 0; k < 30; k++) { t = (a + z) / 2; if (t * t * (3 - 2 * t) < u) a = t; else z = t; } if (u === 0) t = 0; if (u === 1) t = 1; }
    else { for (let k = 0; k <= 24; k++) { const e = dist(at(c, k / 24), q); if (e < d) { d = e; t = k / 24; } } let h = 1 / 24; while (h > 1e-5) { h /= 2; for (const u of [t - h, t + h]) if (u >= 0 && u <= 1) { const e = dist(at(c, u), q); if (e < d) { d = e; t = u; } } } }
    if (d < best) { best = d; r = { sub: si, seg: i, t, p: at(c, t), d }; }
  } }); return r;
}
/** Nokta dolu bölgede mi? */
export function inside(l: Sub[], q: Pt, rule: 'nonzero' | 'evenodd' = 'nonzero', tol = 0.25) {
  let w = 0; for (const s of l) { const p = flat(s, tol); for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[j], b = p[i]; if ((a[1] > q[1]) !== (b[1] > q[1]) && q[0] < (b[0] - a[0]) * (q[1] - a[1]) / (b[1] - a[1]) + a[0]) w += b[1] > a[1] ? 1 : -1; } }
  return rule === 'evenodd' ? !!(w & 1) : w !== 0;
}
const segHit = (a: Pt, b: Pt, r: Box) => { let t0 = 0, t1 = 1; for (const k of [0, 1] as const) { const d = b[k] - a[k]; if (Math.abs(d) < 1e-12) { if (a[k] < r[k] || a[k] > r[k + 2]) return false; continue; } let x = (r[k] - a[k]) / d, y = (r[k + 2] - a[k]) / d; if (x > y) [x, y] = [y, x]; t0 = Math.max(t0, x); t1 = Math.min(t1, y); if (t0 > t1) return false; } return true; };
/** Dikdörtgen seçim yola değiyor mu? */
export const touches = (l: Sub[], r: Box) => l.some(s => { if (!hits(subBox(s), r)) return false; const p = flat(s, 0.5); if (s.c && p.length) p.push(p[0]); return p.some((q, i) => i ? segHit(p[i - 1], q, r) : segHit(q, q, r)); });

/** Yolun i. parçasına t yerinde çapa ekler. */
export function insert(s: Sub, i: number, t: number): Sub {
  const [a, b] = splitCub(cub(s, i), t), p = s.p.slice(), n = count(s), j = (i + 1) % n;
  p[i * 6 + 4] = a[1][0]; p[i * 6 + 5] = a[1][1]; p[j * 6 + 2] = b[2][0]; p[j * 6 + 3] = b[2][1];
  p.splice(i * 6 + 6, 0, ...a[3], ...a[2], ...b[1]); return { c: s.c, p };
}
export const reverse = (s: Sub): Sub => { const o: number[] = []; for (let i = count(s) - 1; i >= 0; i--) { const q = s.p.slice(i * 6, i * 6 + 6); o.push(q[0], q[1], q[4], q[5], q[2], q[3]); } return { c: s.c, p: o }; };
/** Yolu çapada keser. */
export function cutAt(s: Sub, i: number): Sub[] {
  const n = count(s), p = s.p; if (s.c) { const q = [...p.slice(i * 6), ...p.slice(0, i * 6), ...p.slice(i * 6, i * 6 + 6)]; q[2] = q[0]; q[3] = q[1]; q[q.length - 2] = q[q.length - 6]; q[q.length - 1] = q[q.length - 5]; return [{ c: false, p: q }]; }
  if (i <= 0 || i >= n - 1) return [s]; const a = p.slice(0, i * 6 + 6), b = p.slice(i * 6); a[a.length - 2] = a[a.length - 6]; a[a.length - 1] = a[a.length - 5]; b[2] = b[0]; b[3] = b[1]; return [{ c: false, p: a }, { c: false, p: b }];
}
export const poly = (l: Pt[], c: boolean): Sub => ({ c, p: l.flatMap(p => [...p, ...p, ...p]) });
export const subLen = (s: Sub) => { const p = flat(s, 0.05); if (s.c && p.length) p.push(p[0]); let L = 0; for (let i = 1; i < p.length; i++) L += dist(p[i - 1], p[i]); return L; };

/** Yönü en yakın adıma yuvarlar. */
export const snapAngle = (a: Pt, b: Pt, step = Math.PI / 4): Pt => { const l = dist(a, b); if (!l) return b; const r = Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) / step) * step, u: Pt = [Math.cos(r), Math.sin(r)], t = (b[0] - a[0]) * u[0] + (b[1] - a[1]) * u[1]; return [a[0] + u[0] * t, a[1] + u[1] * t]; };

/** Serbest çizgiye Bézier oturtur (Schneider, Graphics Gems). */
export function fit(q: Pt[], err: number, closed = false): Sub {
  const p = q.filter((x, i) => !i || dist(x, q[i - 1]) > 1e-3); if (p.length < 2) return poly(p, false); if (closed) p.push(p[0]);
  const out: Cub[] = [], sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]], unit = (a: Pt): Pt => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l]; }, dot = (a: Pt, b: Pt) => a[0] * b[0] + a[1] * b[1], add = (a: Pt, b: Pt, k: number): Pt => [a[0] + b[0] * k, a[1] + b[1] * k];
  const go = (i: number, j: number, t1: Pt, t2: Pt, deep: number): void => {
    if (j - i === 1) { const d = dist(p[i], p[j]) / 3; out.push([p[i], add(p[i], t1, d), add(p[j], t2, d), p[j]]); return; }
    let u = [0]; for (let k = i + 1; k <= j; k++) u.push(u[k - i - 1] + dist(p[k], p[k - 1])); const L = u[j - i]; u = u.map(x => x / L);
    let bez!: Cub, split = (i + j) >> 1;
    for (let it = 0; it < 5; it++) {
      let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
      for (let k = 0; k <= j - i; k++) { const t = u[k], v = 1 - t, b0 = v * v * v, b1 = 3 * t * v * v, b2 = 3 * t * t * v, b3 = t * t * t, A: Pt = [t1[0] * b1, t1[1] * b1], B: Pt = [t2[0] * b2, t2[1] * b2]; c00 += dot(A, A); c01 += dot(A, B); c11 += dot(B, B); const w = sub(p[i + k], [p[i][0] * (b0 + b1) + p[j][0] * (b2 + b3), p[i][1] * (b0 + b1) + p[j][1] * (b2 + b3)]); x0 += dot(A, w); x1 += dot(B, w); }
      const D = c00 * c11 - c01 * c01; let a = D ? (x0 * c11 - x1 * c01) / D : 0, b = D ? (c00 * x1 - c01 * x0) / D : 0; const s = dist(p[i], p[j]); if (a < 1e-6 * s || b < 1e-6 * s) a = b = s / 3;
      bez = [p[i], add(p[i], t1, a), add(p[j], t2, b), p[j]]; let m = 0; for (let k = 1; k < j - i; k++) { const d = dist(at(bez, u[k]), p[i + k]); if (d > m) { m = d; split = i + k; } }
      if (m < err) { out.push(bez); return; } if (m > err * 5) break;
      u = u.map((t, k) => { const c = bez, d1: Pt[] = [0, 1, 2].map(n => [3 * (c[n + 1][0] - c[n][0]), 3 * (c[n + 1][1] - c[n][1])]), d2: Pt[] = [0, 1].map(n => [2 * (d1[n + 1][0] - d1[n][0]), 2 * (d1[n + 1][1] - d1[n][1])]), v = 1 - t, P = sub(at(c, t), p[i + k]), Q: Pt = [v * v * d1[0][0] + 2 * v * t * d1[1][0] + t * t * d1[2][0], v * v * d1[0][1] + 2 * v * t * d1[1][1] + t * t * d1[2][1]], R: Pt = [v * d2[0][0] + t * d2[1][0], v * d2[0][1] + t * d2[1][1]], z = dot(Q, Q) + dot(P, R); return z ? Math.max(0, Math.min(1, t - dot(P, Q) / z)) : t; });
    }
    if (deep > 40) { out.push(bez); return; }
    const c = unit(sub(p[Math.max(i, split - 1)], p[Math.min(j, split + 1)])); go(i, split, t1, c, deep + 1); go(split, j, [-c[0], -c[1]], t2, deep + 1);
  };
  const n = p.length - 1, k = Math.min(2, n); let t1 = unit(sub(p[k], p[0])), t2 = unit(sub(p[n - k], p[n])); if (closed && dot(t1, t2) < -0.3) { t1 = unit(sub(t1, t2)); t2 = [-t1[0], -t1[1]]; }
  go(0, n, t1, t2, 0); const r: number[] = []; out.forEach((c, i) => { const pr = i ? out[i - 1][2] : closed ? out[out.length - 1][2] : c[0]; r.push(...c[0], ...pr, ...c[1]); }); if (!closed) { const c = out[out.length - 1]; r.push(...c[3], ...c[2], ...c[3]); } return { c: closed, p: r };
}
