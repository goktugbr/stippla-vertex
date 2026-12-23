// Öğe işlemleri: sınır kutusu, dönüşüm, isabet, ok uçları.
import type { Arrow, Box, Group, Item, Layer, Mat, Paint, Path, Pt, Style, Sub, Text } from './types';
import { uid } from './types';
import { ap, at, boxM, count, cross, cub, dist, flat, grow, hits, inside, inv, mapSub, mul, NOBOX, nearest, ok, poly, reverse, scaleOf, segs, splitCub, subsBox, tangent, touches, unite, rotM, moveM, ID } from './geom';
import { liveMap, liveSubs } from './shapes';
import { layout } from './text';

export const solid = (c: string): Paint => ({ k: 'solid', c });
export const STYLE: Style = { fill: solid('#ffffff'), stroke: solid('#1d1d1f'), sw: 1, cap: 'butt', join: 'miter', miter: 10, dash: [], a0: 'none', a1: 'none', as: 1 };
export const base = () => ({ id: uid(), o: 1, blend: 'normal' as const });
export const styleOf = (s: Style): Style => ({ fill: s.fill, stroke: s.stroke, sw: s.sw, cap: s.cap, join: s.join, miter: s.miter, dash: s.dash, a0: s.a0, a1: s.a1, as: s.as });
export const mkPath = (subs: Sub[], s: Style, rule: Path['rule'] = 'nonzero'): Path => ({ t: 'path', ...base(), subs, rule, ...styleOf(s) });
export const mkGroup = (kids: Item[], clip = false): Group => ({ t: 'group', ...base(), kids, ...(clip && { clip }) });
export const isStyled = (e: Item): e is Path | Text => e.t === 'path' || e.t === 'text';

const boxes = new WeakMap<Item, Box>(), vis = new WeakMap<Item, Box>();
export function textBox(e: Text): Box { const l = layout(e); return [l.x0, -e.size * 0.95, l.x1, l.h - e.size * 0.95]; }
/** Geometrik sınır (çizgi kalınlığı hariç). */
export function box(e: Item): Box {
  let b = boxes.get(e); if (b) return b;
  if (e.t === 'path') b = subsBox(e.subs); else if (e.t === 'img') b = boxM(e.m, [0, 0, e.w, e.h]); else if (e.t === 'text') b = boxM(e.m, textBox(e));
  else b = e.clip && e.kids.length ? box(e.kids[0]) : e.kids.reduce<Box>((a, k) => unite(a, box(k)), NOBOX);
  boxes.set(e, b); return b;
}
/** Boyanan alanın sınırı. */
export function vbox(e: Item): Box {
  let b = vis.get(e); if (b) return b;
  if (e.t === 'group') b = e.clip && e.kids.length ? box(e.kids[0]) : e.kids.reduce<Box>((a, k) => k.hide ? a : unite(a, vbox(k)), NOBOX);
  else { b = box(e); if (isStyled(e) && e.stroke) { let g = e.sw * (e.join === 'miter' && e.t === 'path' ? Math.min(e.miter, 4) : 1) / 2; if (e.t === 'path' && (e.a0 !== 'none' || e.a1 !== 'none')) g = Math.max(g, headSize(e) * 1.2); b = grow(b, g); } if (e.t === 'text') b = grow(b, e.size * 0.3); }
  vis.set(e, b); return b;
}
export const boxOf = (l: Item[]) => l.reduce<Box>((b, e) => unite(b, box(e)), NOBOX);
export const vboxOf = (l: Item[]) => l.reduce<Box>((b, e) => unite(b, vbox(e)), NOBOX);

const mapPaint = (p: Paint | null, m: Mat): Paint | null => p && p.k !== 'solid' ? { ...p, m: mul(m, p.m) } : p;
/** ss: çizgi kalınlığı da büyüsün mü? */
export function xf<T extends Item>(e: T, m: Mat, ss?: boolean): T; export function xf(e: Item, m: Mat, ss = true): Item {
  const s = scaleOf(m), st = <S extends Style>(x: S): S => ({ ...x, fill: mapPaint(x.fill, m), stroke: mapPaint(x.stroke, m), ...(ss && Math.abs(s - 1) > 1e-9 && { sw: x.sw * s, dash: x.dash.map(d => d * s) }) });
  switch (e.t) {
    case 'path': { if (!e.live) return st({ ...e, subs: e.subs.map(u => mapSub(u, m)) }); const live = liveMap(e.live, m); if (ss && live.k === 'rect') live.r *= s; return st({ ...e, live, subs: liveSubs(live) }); }
    case 'text': { const q = mul(m, e.m), k = Math.hypot(q[2], q[3]) || 1; return st({ ...e, m: [q[0] / k, q[1] / k, q[2] / k, q[3] / k, q[4], q[5]], size: e.size * k, ...(e.w && { w: e.w * k }) }); }
    case 'img': return { ...e, m: mul(m, e.m) };
    case 'group': return { ...e, kids: e.kids.map(k => xf(k, m, ss)) };
  }
}
export const clone = (e: Item): Item => e.t === 'group' ? { ...e, id: uid(), kids: e.kids.map(clone) } : { ...e, id: uid() };
export const leaves = (l: Item[]): Item[] => l.flatMap(e => e.t === 'group' ? leaves(e.kids) : [e]);
/** Alt öğelerin hepsine uygular. */
export const deep = (e: Item, f: (e: Item) => Item): Item => e.t === 'group' ? f({ ...e, kids: e.kids.map(k => deep(k, f)) }) : f(e);

// ---------- ok uçları ----------
export const headSize = (e: Style) => Math.max(e.sw, 0.6) * 4 * e.as;
export interface Head { subs: Sub[]; fill: boolean }
function head(a: Arrow, p: Pt, dir: Pt, s: number): Head | null {
  const m = mul(moveM(p[0], p[1]), rotM(Math.atan2(dir[1], dir[0]))), P = (l: Pt[], c: boolean) => [mapSub(poly(l, c), m)];
  switch (a) { // dir yolun dışına bakar
    case 'arrow': return { subs: P([[0, 0], [-s, s * 0.38], [-s, -s * 0.38]], true), fill: true };
    case 'open': return { subs: P([[-s, s * 0.45], [0, 0], [-s, -s * 0.45]], false), fill: false };
    case 'dot': { const r = s * 0.32, k = r * 0.5523; return { subs: [mapSub({ c: true, p: [r, 0, r, -k, r, k, 0, r, k, r, -k, r, -r, 0, -r, k, -r, -k, 0, -r, -k, -r, k, -r] }, m)], fill: true }; }
    case 'tick': { const d = s * 0.45; return { subs: P([[-d, d], [d, -d]], false), fill: false }; }
    case 'bar': return { subs: P([[0, -s * 0.5], [0, s * 0.5]], false), fill: false };
    default: return null;
  }
}
/** Açık yolun sonunu d kadar kısaltır. */
function trimEnd(s: Sub, d: number): Sub {
  let n = segs(s), left = d; const p = s.p.slice();
  while (n > 0) { const c = cub(s, n - 1), q = flat({ c: false, p: [...c[0], ...c[0], ...c[1], ...c[3], ...c[2], ...c[3]] }, 0.02); let L = 0; for (let i = 1; i < q.length; i++) L += dist(q[i - 1], q[i]); if (L <= left && n > 1) { left -= L; n--; continue; } if (L <= left) return { c: false, p: p.slice(0, 6) };
    let a = 0, z = 1; const end = c[3]; for (let k = 0; k < 24; k++) { const t = (a + z) / 2; if (dist(at(c, t), end) > left) a = t; else z = t; } const [u] = splitCub(c, a), o = p.slice(0, n * 6 + 6), i = n * 6; o[i - 2] = u[1][0]; o[i - 1] = u[1][1]; o.splice(i, 6, ...u[3], ...u[2], ...u[3]); return { c: false, p: o }; }
  return s;
}
/** Çizginin gerçekten boyanan yolları ve uçları. */
export function strokeParts(e: Path): { subs: Sub[]; heads: Head[] } {
  if (e.a0 === 'none' && e.a1 === 'none') return { subs: e.subs, heads: [] }; const heads: Head[] = [], s = headSize(e);
  const subs = e.subs.map(u => { if (u.c || count(u) < 2) return u; const n = segs(u), t0 = tangent(cub(u, 0), 0), t1 = tangent(cub(u, n - 1), 1), p = u.p, h0 = head(e.a0, [p[0], p[1]], [-t0[0], -t0[1]], s), h1 = head(e.a1, [p[p.length - 6], p[p.length - 5]], [-t1[0], -t1[1]], s); if (h0) heads.push(h0); if (h1) heads.push(h1); let r = u; if (e.a1 === 'arrow') r = trimEnd(r, s * 0.85); if (e.a0 === 'arrow') r = reverse(trimEnd(reverse(r), s * 0.85)); return r; });
  return { subs: subs.filter(u => u.p.length > 6 || u.c), heads };
}

// ---------- isabet ----------
export function hit(e: Item, p: Pt, tol: number, outline = false): boolean {
  if (e.hide || e.lock) return false; const g = e.t === 'group' ? tol : tol + (isStyled(e) && e.stroke ? e.sw / 2 : 0), b = grow(box(e), g); if (p[0] < b[0] || p[0] > b[2] || p[1] < b[1] || p[1] > b[3]) return false;
  switch (e.t) {
    case 'path': return (!outline && !!e.fill && inside(e.subs, p, e.rule, tol / 4)) || !!nearest(e.subs, p, outline || !e.stroke ? tol : g);
    case 'text': { const q = ap(inv(e.m), p[0], p[1]), t = textBox(e); return q[0] >= t[0] - tol && q[0] <= t[2] + tol && q[1] >= t[1] - tol && q[1] <= t[3] + tol; }
    case 'img': { const q = ap(inv(e.m), p[0], p[1]); return q[0] >= 0 && q[1] >= 0 && q[0] <= e.w && q[1] <= e.h; }
    case 'group': { if (e.clip) { const c = e.kids[0]; if (c?.t === 'path' && !inside(c.subs, p, c.rule, tol / 4) && !nearest(c.subs, p, tol)) return false; return (c?.t === 'path' && !!nearest(c.subs, p, tol)) || e.kids.slice(1).some(k => hit(k, p, tol, outline)); } return e.kids.some(k => hit(k, p, tol, outline)); }
  }
}
export function touch(e: Item, r: Box): boolean {
  if (e.hide || e.lock || !hits(box(e), r)) return false;
  switch (e.t) { case 'path': return touches(e.subs, r) || (!!e.fill && inside(e.subs, [r[0], r[1]], e.rule)); case 'group': return e.clip ? touch(e.kids[0], r) || e.kids.slice(1).some(k => ok(cross(box(e), r)) && touch(k, r)) : e.kids.some(k => touch(k, r)); default: return true; }
}
/** Üstteki yaprağa kadar olan zincir (dıştan içe). */
export function chain(l: Item[], p: Pt, tol: number, outline = false): Item[] | null { for (let i = l.length - 1; i >= 0; i--) { const e = l[i]; if (!hit(e, p, tol, outline)) continue; if (e.t !== 'group') return [e]; const r = chain(e.kids, p, tol, outline); return r ? [e, ...r] : [e]; } return null; }
export const live = (l: Layer) => l.visible && !l.locked;

/** Kutuya göre geçiş yerleştirir. */
export const gradFor = (k: 'lin' | 'rad', b: Box, deg = 0): Mat => { const w = b[2] - b[0] || 1, h = b[3] - b[1] || 1, cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2; if (k === 'rad') { const r = Math.max(w, h) / 2; return [r, 0, 0, r, cx, cy]; } const a = deg * Math.PI / 180, L = Math.abs(w * Math.cos(a)) + Math.abs(h * Math.sin(a)); return [L * Math.cos(a), L * Math.sin(a), -L * Math.sin(a), L * Math.cos(a), cx - L * Math.cos(a) / 2, cy - L * Math.sin(a) / 2]; };
/** Doğrusal geçişin eğilmeden bağımsız iki ucu. */
export function linEnds(m: Mat): [Pt, Pt] { const p0: Pt = [m[4], m[5]], n: Pt = [-m[3], m[2]], L = n[0] * n[0] + n[1] * n[1]; if (L < 1e-12) return [p0, [p0[0] + m[0], p0[1] + m[1]]]; const k = (m[0] * n[0] + m[1] * n[1]) / L; return [p0, [p0[0] + n[0] * k, p0[1] + n[1] * k]]; }
export const conformal = (m: Mat) => Math.abs(m[0] * m[2] + m[1] * m[3]) < 1e-3 * (m[0] ** 2 + m[1] ** 2) && Math.abs(Math.hypot(m[0], m[1]) - Math.hypot(m[2], m[3])) < 1e-3 * Math.hypot(m[0], m[1]);
export { ID };
