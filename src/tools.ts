import type { App, PE, Tool } from './app';
import type { Box, Item, Mat, Paint, Path, Pt, Sub, Text } from './types';
import { ap, around, boxPts, centre, corners, count, cub, dist, fit, grow, ID, insert, inv, moveM, mul, nearest, ok, poly, reverse, rotM, scaleOf, snapAngle, splitCub, straight, unite } from './geom';
import { box, boxOf, chain, clone, gradFor, isStyled, leaves, linEnds, live, mkPath, solid, styleOf, textBox, touch, xf } from './items';
import { convert, cut, dropPts, isSmooth, key, movePts, recolour, setPt, unlive } from './ops';
import { withLive } from './shapes';
import { pathsOf } from './paint';
import { Snapper } from './snap';
import { fmt, num } from './units';
import { t } from './i18n';

export const boardName = (l: { name: string }[]) => { let n = l.length + 1; while (l.some(b => b.name === `${t('board')} ${n}`)) n++; return `${t('board')} ${n}`; };
export const SEL = '#2f78ea';
export const shapeStyle = (A: App) => ({ ...styleOf(A.p.style) });
/** Geçerli saydamlığı verir; renk geçişini yeni şekle oturtur. */
const dress = <T extends Item>(A: App, e: T): T => { const r = { ...e, o: A.p.o, blend: A.p.blend }; if (isStyled(r)) for (const f of ['fill', 'stroke'] as const) { const p = r[f]; if (p && p.k !== 'solid') r[f] = { ...p, m: gradFor(p.k, box(e), Math.atan2(p.m[1], p.m[0]) * 180 / Math.PI) }; } return r; };
const near = (a: Pt, b: Pt, d = 6) => Math.abs(a[0] - b[0]) <= d && Math.abs(a[1] - b[1]) <= d;
export function knob(c: CanvasRenderingContext2D, p: Pt, on: boolean, color = SEL, r = 3.5, round = false) { c.beginPath(); if (round) c.arc(p[0], p[1], r, 0, 7); else c.rect(Math.round(p[0]) - r, Math.round(p[1]) - r, 2 * r, 2 * r); c.fillStyle = on ? color : '#fff'; c.fill(); c.strokeStyle = color; c.lineWidth = 1.2; c.stroke(); }
export function strokePath(c: CanvasRenderingContext2D, A: App, e: Item, color: string) {
  c.save(); c.transform(...A.v.m); c.strokeStyle = color; c.lineWidth = 1.2 / A.v.z; for (const k of e.t === 'group' && e.clip ? [e.kids[0]] : leaves([e])) { if (k.t === 'path') c.stroke(pathsOf(k).fill); else if (k.t !== 'group') { const b: Box = k.t === 'text' ? textBox(k) : [0, 0, k.w, k.h], q = corners(b).map(p => ap(k.m, p[0], p[1])); c.beginPath(); if (k.t === 'text' && !k.w) { const y = 0, a = ap(k.m, b[0], y), z = ap(k.m, b[2], y); c.moveTo(...a); c.lineTo(...z); } else { q.forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); c.closePath(); } c.stroke(); } } c.restore();
}
/** Bırakma anına kadar belgeye dokunmayan sürükleme. */
export abstract class Drag implements Tool {
  cursor = 'crosshair'; on = false; a!: PE; last!: PE; sn: Snapper | null = null; constructor(protected A: App) { }
  down(e: PE) { this.on = true; this.a = this.last = e; } move(e: PE) { this.last = e; } abstract up(e: PE): void;
  cancel() { this.on = false; this.sn = null; this.A.preview(null); this.A.hud(null); this.A.v.tick(); }
  protected far(e: PE) { return dist(e.v, this.a.v) > 3; }
  draw(c: CanvasRenderingContext2D) { this.sn?.draw(c); }
}

// ---------- seçim ----------
type Frame = { m: Mat; b: Box };
const HX = [0, 0.5, 1, 1, 1, 0.5, 0, 0], HY = [0, 0, 0, 0.5, 1, 1, 1, 0.5], CUR = ['nwse-resize', 'ns-resize', 'nesw-resize', 'ew-resize'];
/** Tek döndürülmüş öğenin çerçevesi kendisiyle döner. */
export function frame(l: Item[]): Frame | null {
  if (!l.length) return null; const e = l[0]; if (l.length === 1) { if (e.t === 'img') return { m: e.m, b: [0, 0, e.w, e.h] }; if (e.t === 'text') return { m: e.m, b: textBox(e) }; if (e.t === 'path' && e.live) { const v = e.live; if (v.k === 'rect' || v.k === 'ellipse') return { m: v.m, b: [0, 0, v.w, v.h] }; } } const b = boxOf(l); return ok(b) ? { m: ID, b } : null;
}
const hpt = (f: Frame, i: number): Pt => [f.b[0] + (f.b[2] - f.b[0]) * HX[i], f.b[1] + (f.b[3] - f.b[1]) * HY[i]];
export class SelectTool extends Drag {
  override cursor = 'default'; private mode: '' | 'pick' | 'move' | 'box' | 'size' | 'turn' | 'radius' = ''; private h = 0; private f: Frame | null = null; private items: Item[] = []; private m: Mat = ID; private copy = false; private toggle: string | null = null;
  private at(v: Pt): { k: 'size' | 'turn' | 'radius'; h: number } | null {
    const l = this.A.s.picked, f = frame(l); if (!f) return null; const M = mul(this.A.v.m, f.m), W = scaleOf(M) * Math.max(f.b[2] - f.b[0], f.b[3] - f.b[1]);
    const r = this.radius(l); if (r && dist(r, v) < 7) return { k: 'radius', h: 0 };
    for (const i of [0, 2, 4, 6, 1, 3, 5, 7]) { if (i % 2 && W < 24) continue; const p = hpt(f, i); if (near(ap(M, p[0], p[1]), v, 6)) return { k: 'size', h: i }; }
    const c = ap(M, (f.b[0] + f.b[2]) / 2, (f.b[1] + f.b[3]) / 2); for (const i of [0, 2, 4, 6]) { const p = hpt(f, i), q = ap(M, p[0], p[1]); if (dist(q, v) < 22 && dist(v, c) > dist(q, c)) return { k: 'turn', h: i }; } return null;
  }
  /** Tek dikdörtgende köşe yuvarlama düğmesinin ekran yeri. */
  private radius(l: Item[]): Pt | null { const e = l[0]; if (l.length !== 1 || e.t !== 'path' || e.live?.k !== 'rect') return null; const v = e.live, z = scaleOf(v.m) * this.A.v.z, m = Math.min(v.w, v.h) / 2; if (m * z < 26) return null; const d = Math.min(m, Math.max(v.r, 14 / z)); return ap(mul(this.A.v.m, v.m), d, d); }
  hover(e: PE) {
    const h = this.at(e.v); if (h?.k === 'size') { const M = frame(this.A.s.picked)!.m, d = Math.atan2(Math.sign(HY[h.h] - 0.5), Math.sign(HX[h.h] - 0.5)) + Math.atan2(M[1], M[0]); this.A.cursor(CUR[((Math.round(d / (Math.PI / 4)) + 3) % 4 + 4) % 4]); }
    else this.A.cursor(h?.k === 'turn' ? 'grab' : h?.k === 'radius' ? 'pointer' : e.alt && chain(this.A.s.scope(), e.p, 4 / this.A.v.z, this.A.outline) ? 'copy' : 'default');
  }
  override down(e: PE) {
    super.down(e); const { s, v } = this.A; this.items = s.picked; this.copy = false; this.toggle = null; this.m = ID; const h = this.at(e.v);
    if (h) { this.mode = h.k; this.h = h.h; this.f = frame(this.items); this.sn = new Snapper(this.A, s.sel); return; }
    const c = chain(s.scope(), e.p, 4 / v.z, this.A.outline), top = c?.[0]; if (!top) { this.mode = 'box'; if (!e.shift && s.sel.size) s.select([]); return; }
    if (e.shift) { if (s.sel.has(top.id)) this.toggle = top.id; else s.select([...s.sel, top.id]); } else if (!s.sel.has(top.id)) s.select([top.id]); this.items = s.picked; this.mode = 'pick';
  }
  override move(e: PE) {
    super.move(e); const { s, v, p } = this.A; if (this.mode === 'pick' && this.far(e)) { this.mode = 'move'; this.toggle = null; this.f = { m: ID, b: boxOf(this.items) }; this.sn = new Snapper(this.A, e.alt ? new Set() : s.sel); }
    if (this.mode === 'box') { v.tick(); return; } if (!this.mode || this.mode === 'pick' || !this.f || !this.items.length) return;
    if (this.mode === 'move') { let d: Pt = [e.p[0] - this.a.p[0], e.p[1] - this.a.p[1]]; if (e.shift) d = snapAngle([0, 0], d); d = this.sn!.move(this.f.b, d, this.a.p, e.ctrl); if (e.shift) { const q = snapAngle([0, 0], [e.p[0] - this.a.p[0], e.p[1] - this.a.p[1]]); if (Math.abs(q[0]) < 1e-9) d[0] = 0; else if (Math.abs(q[1]) < 1e-9) d[1] = 0; else d = q; } this.copy = e.alt; this.m = moveM(d[0], d[1]); this.A.hud(`${fmt(d[0], s.doc.unit, false)} × ${fmt(d[1], s.doc.unit)}`, e.v); }
    else if (this.mode === 'turn') { const c = ap(this.f.m, ...centre(this.f.b)); let r = Math.atan2(e.p[1] - c[1], e.p[0] - c[0]) - Math.atan2(this.a.p[1] - c[1], this.a.p[0] - c[0]); if (e.shift) r = Math.round(r / (Math.PI / 12)) * Math.PI / 12; if (r > Math.PI) r -= 2 * Math.PI; if (r < -Math.PI) r += 2 * Math.PI; this.copy = e.alt; this.m = around(c, rotM(r)); this.A.hud(`${num(-r * 180 / Math.PI, 1)}°`, e.v); }
    else if (this.mode === 'radius') { const it = this.items[0] as Path, l = it.live!; if (l.k !== 'rect') return; const q = ap(inv(l.m), e.p[0], e.p[1]), r = Math.max(0, Math.min(l.w / 2, l.h / 2, (q[0] + q[1]) / 2)); this.A.preview(new Map([[it.id, withLive(it, { ...l, r })]])); this.A.hud(`${t('radius')} ${fmt(r, s.doc.unit)}`, e.v); return; }
    else {
      const { m, b } = this.f, fx = hpt(this.f, this.h), c = centre(b), o: Pt = e.alt ? c : hpt(this.f, (this.h + 4) % 8), up = Math.abs(m[1]) < 1e-9 && Math.abs(m[2]) < 1e-9, pt = up ? this.sn!.point(e.p, e.ctrl) : e.p, g = ap(inv(m), this.a.p[0], this.a.p[1]), n = ap(inv(m), pt[0], pt[1]), q: Pt = up && this.sn!.hints.length ? n : [n[0] - g[0] + fx[0], n[1] - g[1] + fx[1]], X = HX[this.h] !== 0.5, Y = HY[this.h] !== 0.5;
      const one = this.items.length === 1 ? this.items[0] : null; if (one?.t === 'text' && one.w && X && !Y) { const w = Math.max(one.size, this.h === 3 ? q[0] : one.w - q[0]); this.A.preview(new Map([[one.id, { ...one, w, m: this.h === 3 ? one.m : mul(one.m, moveM(one.w - w, 0)) }]])); return; }
      let sx = X ? (q[0] - o[0]) / (fx[0] - o[0] || 1e-9) : 1, sy = Y ? (q[1] - o[1]) / (fx[1] - o[1] || 1e-9) : 1; if (e.shift || (one?.t === 'text' && X && Y)) { const k = X && Y ? Math.max(Math.abs(sx), Math.abs(sy)) : X ? Math.abs(sx) : Math.abs(sy); sx = k * (X ? Math.sign(sx) || 1 : 1); sy = k * (Y ? Math.sign(sy) || 1 : 1); }
      const lim = (x: number) => Math.abs(x) < 1e-4 ? 1e-4 : x; const S = around(o, [lim(sx), 0, 0, lim(sy), 0, 0]); this.copy = false; this.m = mul(m, mul(S, inv(m))); this.A.hud(`${fmt(Math.abs((b[2] - b[0]) * sx) * Math.hypot(m[0], m[1]), s.doc.unit, false)} × ${fmt(Math.abs((b[3] - b[1]) * sy) * Math.hypot(m[2], m[3]), s.doc.unit)}`, e.v);
    }
    this.A.preview(new Map(this.items.map(i => [i.id, xf(i, this.m, p.scaleSw)])));
  }
  override up(e: PE) {
    const { s, p } = this.A, mode = this.mode, lv = this.A.v.live; this.mode = ''; this.on = false;
    if (mode === 'pick' && this.toggle) s.select([...s.sel].filter(i => i !== this.toggle)); else if (mode === 'box') { if (this.far(e)) { const r = boxPts([this.a.p, e.p]), hit = s.scope().filter(i => touch(i, r)).map(i => i.id); s.select(e.shift ? [...[...s.sel].filter(i => !hit.includes(i)), ...hit.filter(i => !s.sel.has(i))] : hit); } }
    else if (lv && mode !== 'pick') { if (this.copy) { const map = new Map(this.items.map(i => [i.id, clone(xf(i, this.m, p.scaleSw))])); s.mapSel(i => [i, map.get(i.id)!], '', [...map.values()].map(i => i.id)); } else s.mapSel(i => lv.get(i.id) ?? i); if (mode === 'move' || mode === 'turn' || mode === 'size') this.A.repeat = { m: this.m, copy: this.copy }; }
    this.cancel();
  }
  dbl(e: PE) {
    const { s, v } = this.A, c = chain(s.scope(), e.p, 4 / v.z, this.A.outline), x = c?.[0]; if (!x) { if (s.iso) { const w = s.index.get(s.iso); s.enter(w?.up.at(-1)?.id ?? null); } return; } if (x.t === 'text') this.A.editText(x); else if (x.t === 'group') { s.enter(x.id); const y = c![1]; if (y) s.select([y.id]); } else if (x.t === 'path') { this.A.setTool('direct'); s.select([x.id]); }
  }
  override cancel() { this.mode = ''; super.cancel(); }
  override draw(c: CanvasRenderingContext2D) {
    const { s, v } = this.A, l = s.picked.map(i => v.live?.get(i.id) ?? i); if (this.mode === 'box') { marquee(c, this.a.v, this.last.v); return; }
    if (this.mode !== 'move') { const f = this.mode === 'turn' && this.f ? { m: mul(this.m, this.f.m), b: this.f.b } : frame(l); if (f) { const M = mul(v.m, f.m), q = corners(f.b).map(p => ap(M, p[0], p[1])); c.strokeStyle = SEL; c.lineWidth = 1; c.beginPath(); q.forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); c.closePath(); c.stroke(); if (this.mode !== 'turn') { const W = scaleOf(M) * Math.max(f.b[2] - f.b[0], f.b[3] - f.b[1]); for (let i = 0; i < 8; i++) if (i % 2 === 0 || W >= 24) { const p = hpt(f, i); knob(c, ap(M, p[0], p[1]), false); } } } const r = this.radius(l); if (r && this.mode !== 'turn') knob(c, r, true, SEL, 4, true); }
    super.draw(c);
  }
}
export function marquee(c: CanvasRenderingContext2D, a: Pt, b: Pt) { c.fillStyle = SEL + '1f'; c.strokeStyle = SEL; c.lineWidth = 1; const x = Math.min(a[0], b[0]) + 0.5, y = Math.min(a[1], b[1]) + 0.5, w = Math.abs(a[0] - b[0]), h = Math.abs(a[1] - b[1]); c.fillRect(x, y, w, h); c.strokeRect(x, y, w, h); }

// ---------- doğrudan seçim ----------
interface PtHit { id: string; s: number; i: number; h: 0 | 1 | 2 }
export function ptAt(A: App, v: Pt, handles = true): PtHit | null {
  const paths = A.s.picked.flatMap(e => leaves([e])).filter((e): e is Path => e.t === 'path'); let r: PtHit | null = null, d = 7;
  if (handles) for (const e of paths) e.subs.forEach((u, s) => { for (let i = 0; i < count(u); i++) if (showHandles(A, e.id, s, i, count(u), u.c)) for (const h of [1, 2] as const) { const q: Pt = [u.p[i * 6 + 2 * h], u.p[i * 6 + 2 * h + 1]]; if (dist(q, [u.p[i * 6], u.p[i * 6 + 1]]) < 1e-6) continue; const x = dist(A.v.toView(q), v); if (x < d) { d = x; r = { id: e.id, s, i, h }; } } });
  if (r) return r; for (const e of paths) e.subs.forEach((u, s) => { for (let i = 0; i < count(u); i++) { const x = dist(A.v.toView([u.p[i * 6], u.p[i * 6 + 1]]), v); if (x < d) { d = x; r = { id: e.id, s, i, h: 0 }; } } }); return r;
}
const showHandles = (A: App, id: string, s: number, i: number, n: number, c: boolean) => { const k = A.s.pts.get(id); if (!k) return false; return k.has(key(s, i)) || k.has(key(s, c ? (i + 1) % n : i + 1)) || k.has(key(s, c ? (i - 1 + n) % n : i - 1)); };
export function drawPts(c: CanvasRenderingContext2D, A: App, e: Path) {
  const v = A.v, k = A.s.pts.get(e.id); let n = 0; e.subs.forEach((u, s) => { for (let i = 0; i < count(u); i++) { const p = v.toView([u.p[i * 6], u.p[i * 6 + 1]]); if (p[0] < -20 || p[1] < -20 || p[0] > v.w + 20 || p[1] > v.h + 20 || ++n > 4000) continue; if (showHandles(A, e.id, s, i, count(u), u.c)) for (const h of [1, 2]) { const q = v.toView([u.p[i * 6 + 2 * h], u.p[i * 6 + 2 * h + 1]]); if (dist(p, q) < 1) continue; c.strokeStyle = SEL; c.lineWidth = 1; c.beginPath(); c.moveTo(...p); c.lineTo(...q); c.stroke(); knob(c, q, true, SEL, 2.6, true); } knob(c, p, !!k?.has(key(s, i)), SEL, 2.8); } });
}
/** Kolu taşır; yumuşak noktada karşı kol aynı doğrultuda kalır. */
const moveHandle = (q: number[], h: 1 | 2, p: Pt, free: boolean): number[] => { const r = q.slice(), sm = isSmooth(q) && !free, o = h === 1 ? 4 : 2; r[2 * h] = p[0]; r[2 * h + 1] = p[1]; if (sm) { const l = Math.hypot(q[o] - q[0], q[o + 1] - q[1]), d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d > 1e-6) { r[o] = q[0] - (p[0] - q[0]) / d * l; r[o + 1] = q[1] - (p[1] - q[1]) / d * l; } } return r; };
export class DirectTool extends Drag {
  override cursor = 'default'; private mode: '' | 'pts' | 'handle' | 'seg' | 'all' | 'box' = ''; private h: PtHit | null = null; private base: Item[] = []; private seg: { id: string; s: number; i: number; t: number } | null = null; private un: string | null = null; private only: string | null = null;
  private get paths() { return this.A.s.picked.flatMap(e => leaves([e])); }
  hover(e: PE) { this.A.cursor(ptAt(this.A, e.v) ? 'move' : 'default'); }
  override down(e: PE) {
    super.down(e); const { s, v } = this.A; this.un = this.only = null; const h = this.h = ptAt(this.A, e.v); this.sn = new Snapper(this.A, s.sel);
    if (h) { if (h.h) { this.mode = 'handle'; } else { const k = key(h.s, h.i), had = s.pts.get(h.id)?.has(k); const pts = e.shift || had ? new Map([...s.pts].map(([a, b]) => [a, new Set(b)])) : new Map<string, Set<string>>(); if (e.shift && had) this.un = k; else if (had) this.only = k; if (!pts.has(h.id)) pts.set(h.id, new Set()); pts.get(h.id)!.add(k); s.select(s.sel, pts); this.mode = 'pts'; } this.base = this.paths; return; }
    const c = chain(s.scope(), e.p, 4 / v.z, this.A.outline), x = c?.at(-1); if (!x) { this.mode = 'box'; if (!e.shift && s.sel.size) s.select([]); return; }
    const ids = e.shift ? [...s.sel, x.id] : s.sel.has(x.id) ? [...s.sel] : [x.id]; if (x.t === 'path') { const n = nearest(x.subs, e.p, 5 / v.z); if (n) { const u = x.subs[n.sub], j = (n.seg + 1) % count(u), pts = new Map(e.shift ? s.pts : []); pts.set(x.id, new Set([...(e.shift ? s.pts.get(x.id) ?? [] : []), key(n.sub, n.seg), key(n.sub, j)])); s.select(ids, pts); this.seg = { id: x.id, s: n.sub, i: n.seg, t: Math.max(0.1, Math.min(0.9, n.t)) }; this.mode = straight(cub(u, n.seg)) ? 'pts' : 'seg'; this.base = this.paths; return; } s.select(ids, new Map([[x.id, new Set(x.subs.flatMap((u, i) => Array.from({ length: count(u) }, (_, k) => key(i, k))))]])); }
    else s.select(ids); this.mode = 'all'; this.base = this.paths;
  }
  override move(e: PE) {
    super.move(e); const { s, v } = this.A; if (this.mode === 'box') { v.tick(); return; } if (!this.mode || !this.far(e)) return; this.un = this.only = null; const live = new Map<string, Item>();
    let d: Pt = [e.p[0] - this.a.p[0], e.p[1] - this.a.p[1]]; if (e.shift) d = snapAngle([0, 0], d);
    if (this.mode === 'handle') { const h = this.h!, it = this.base.find(x => x.id === h.id) as Path, q = it.subs[h.s].p.slice(h.i * 6, h.i * 6 + 6); let p = this.sn!.point(e.p, e.ctrl); if (e.shift) p = snapAngle([q[0], q[1]], p); live.set(it.id, setPt(it, h.s, h.i, () => moveHandle(q, h.h as 1 | 2, p, e.alt))); }
    else if (this.mode === 'seg') { const g = this.seg!, it = this.base.find(x => x.id === g.id) as Path, u = it.subs[g.s], T = g.t, j = (g.i + 1) % count(u), w = T <= 1 / 6 ? 0 : T <= 0.5 ? Math.pow((6 * T - 1) / 2, 3) / 2 : T <= 5 / 6 ? (1 - Math.pow((6 * (1 - T) - 1) / 2, 3)) / 2 + 0.5 : 1, A = (1 - w) / (3 * T * (1 - T) * (1 - T)), B = w / (3 * T * T * (1 - T)); let r = setPt(it, g.s, g.i, q => { const n = moveHandle(q, 2, [q[4] + A * d[0], q[5] + A * d[1]], false); return n; }); r = setPt(r, g.s, j, q => moveHandle(q, 1, [q[2] + B * d[0], q[3] + B * d[1]], false)); live.set(it.id, r); }
    else {
      const h = this.h, it0 = h && this.base.find(x => x.id === h.id); if (it0?.t === 'path') { const o: Pt = [it0.subs[h!.s].p[h!.i * 6], it0.subs[h!.s].p[h!.i * 6 + 1]], q = this.sn!.point([o[0] + d[0], o[1] + d[1]], e.ctrl || e.shift); d = [q[0] - o[0], q[1] - o[1]]; } const m = moveM(d[0], d[1]);
      for (const it of this.base) { const k = s.pts.get(it.id); if (it.t === 'path' && k?.size) { const all = it.subs.reduce((n, u) => n + count(u), 0) === k.size; live.set(it.id, all ? xf(it, m) : movePts(it, k, m)); } else if (this.mode === 'all' && !s.pts.size) live.set(it.id, xf(it, m)); }
    }
    this.A.hud(`${fmt(d[0], s.doc.unit, false)} × ${fmt(d[1], s.doc.unit)}`, e.v); this.A.preview(live);
  }
  override up(e: PE) {
    const { s } = this.A, lv = this.A.v.live, mode = this.mode; this.mode = ''; this.on = false;
    if (mode === 'box') { if (this.far(e)) { const r = boxPts([this.a.p, e.p]), pts = new Map(e.shift ? [...s.pts].map(([a, b]) => [a, new Set(b)]) : []), ids = new Set(e.shift ? s.sel : []); for (const it of leaves(s.scope())) { if (!touch(it, r)) continue; ids.add(it.id); if (it.t !== 'path') continue; const k = pts.get(it.id) ?? new Set<string>(); it.subs.forEach((u, i) => { for (let j = 0; j < count(u); j++) if (u.p[j * 6] >= r[0] && u.p[j * 6] <= r[2] && u.p[j * 6 + 1] >= r[1] && u.p[j * 6 + 1] <= r[3]) k.add(key(i, j)); }); if (k.size) pts.set(it.id, k); } s.select(ids, pts); } }
    else if (lv) { const pts = s.pts; s.commit({ ...s.doc, layers: s.mapped(new Set(lv.keys()), i => lv.get(i.id)!) }); s.pts = pts; } else if (this.un && this.h) { const k = new Set(s.pts.get(this.h.id)); k.delete(this.un); const pts = new Map(s.pts); pts.set(this.h.id, k); s.select(s.sel, pts); } else if (this.only && this.h) s.select(s.sel, new Map([[this.h.id, new Set([this.only])]]));
    this.cancel();
  }
  dbl(e: PE) { const { s } = this.A, h = ptAt(this.A, e.v, false); if (!h) { const x = chain(s.scope(), e.p, 4 / this.A.v.z)?.at(-1); if (x?.t === 'text') this.A.editText(x); return; } const it = s.get(h.id) as Path, q = it.subs[h.s].p.slice(h.i * 6, h.i * 6 + 6), k = new Map([[h.id, new Set([key(h.s, h.i)])]]); const r = convert(it, k.get(h.id)!, dist([q[0], q[1]], [q[2], q[3]]) < 1e-6 && dist([q[0], q[1]], [q[4], q[5]]) < 1e-6); s.commit({ ...s.doc, layers: s.mapped(new Set([h.id]), () => r) }); s.select(s.sel, k); }
  override cancel() { this.mode = ''; super.cancel(); }
  override draw(c: CanvasRenderingContext2D) { if (this.mode === 'box') marquee(c, this.a.v, this.last.v); for (const e of this.paths) { const k = this.A.v.live?.get(e.id) ?? e; if (k.t === 'path') drawPts(c, this.A, k); } super.draw(c); }
}

// ---------- kalem ----------
export class PenTool extends Drag {
  override cursor = 'crosshair'; private cur: { id: string; s: number } | null = null; private mode: '' | 'add' | 'close' | 'conv' = ''; private pos: Pt = [0, 0]; private mouse: Pt | null = null; private base: Path | null = null; private h: PtHit | null = null;
  private get path(): Path | null { const e = this.cur && this.A.s.get(this.cur.id); if (!e || e.t !== 'path' || !e.subs[this.cur!.s] || e.subs[this.cur!.s].c) { this.cur = null; return null; } return e; }
  private end(v: Pt): { e: Path; s: number; first: boolean } | null { for (const e of leaves(this.A.s.scope()).reverse()) if (e.t === 'path' && !e.lock && !e.hide) for (let s = 0; s < e.subs.length; s++) { const u = e.subs[s], n = u.p.length; if (u.c) continue; if (dist(this.A.v.toView([u.p[n - 6], u.p[n - 5]]), v) < 7) return { e, s, first: false }; if (n > 6 && dist(this.A.v.toView([u.p[0], u.p[1]]), v) < 7) return { e, s, first: true }; } return null; }
  private put(e: Path, tag = '') { const s = this.A.s; s.commit({ ...s.doc, layers: s.mapped(new Set([e.id]), () => e) }, tag); }
  hover(e: PE) { this.mouse = e.p; if (this.path) { this.sn ??= new Snapper(this.A); this.mouse = this.snapped(e); } this.A.cursor(e.alt && ptAt(this.A, e.v) ? 'pointer' : 'crosshair'); this.A.v.tick(); }
  private snapped(e: PE): Pt { const q = this.path?.subs[this.cur!.s].p, l: Pt | null = q ? [q[q.length - 6], q[q.length - 5]] : null; if (e.shift && l) { if (this.sn) this.sn.hints = []; return snapAngle(l, e.p); } return this.sn ? this.sn.point(e.p, e.ctrl) : e.p; }
  override down(e: PE) {
    if (!this.A.ready()) return; super.down(e); const { s, v } = this.A; this.sn = new Snapper(this.A); const P = this.path, u = P?.subs[this.cur!.s];
    if (e.alt) { const h = ptAt(this.A, e.v); if (h) { const it = s.get(h.id) as Path; this.h = h; this.base = it; this.mode = 'conv'; if (!h.h) this.put(convert(it, new Set([key(h.s, h.i)]), false), 'penconv'); return; } }
    if (P && u && count(u) > 1 && dist(v.toView([u.p[0], u.p[1]]), e.v) < 8) { this.base = P; this.mode = 'close'; this.pos = [u.p[0], u.p[1]]; const subs = P.subs.map((x, i) => i === this.cur!.s ? { c: true, p: x.p } : x); this.put({ ...P, subs }, 'penclose'); return; }
    if (P && u) { const n = u.p.length, l: Pt = [u.p[n - 6], u.p[n - 5]]; if (dist(v.toView(l), e.v) < 7) { this.put(setPt(P, this.cur!.s, count(u) - 1, q => [q[0], q[1], q[2], q[3], q[0], q[1]])); this.on = false; return; } }
    if (!P) {
      const h = ptAt(this.A, e.v, false), it = h && s.get(h.id) as Path; const end = this.end(e.v);
      if (end) { let x = unlive(end.e); if (end.first) { x = { ...x, subs: x.subs.map((k, i) => i === end.s ? reverse(k) : k) }; this.put(x); } this.cur = { id: x.id, s: end.s }; s.select([x.id]); this.mode = 'add'; this.base = s.get(x.id) as Path; const q = this.base.subs[end.s].p; this.pos = [q[q.length - 6], q[q.length - 5]]; return; }
      if (h && it) { const r = dropPts(it, new Set([key(h.s, h.i)])); s.commit({ ...s.doc, layers: s.mapped(new Set([it.id]), () => r) }); this.on = false; return; }
      for (const x of s.picked.flatMap(k => leaves([k]))) if (x.t === 'path') { const n = nearest(x.subs, e.p, 5 / v.z); if (n) { this.put({ ...unlive(x), subs: x.subs.map((k, i) => i === n.sub ? insert(k, n.seg, n.t) : k) }); s.select([x.id], new Map([[x.id, new Set([key(n.sub, n.seg + 1)])]])); this.on = false; return; } }
    }
    this.pos = this.snapped(e); const q = [...this.pos, ...this.pos, ...this.pos]; this.mode = 'add';
    if (P && u) { this.put({ ...P, subs: P.subs.map((x, i) => i === this.cur!.s ? { c: false, p: [...x.p, ...q] } : x) }, 'penadd'); } else { const n = dress(this.A, mkPath([{ c: false, p: q }], shapeStyle(this.A))); s.add([n], true, 'penadd'); this.cur = { id: n.id, s: 0 }; } this.base = this.path;
  }
  override move(e: PE) {
    super.move(e); if (!this.on || !this.base || !this.far(e)) return; if (this.mode === 'conv') { const h = this.h!, it = this.base; if (h.h) this.A.preview(new Map([[it.id, setPt(it, h.s, h.i, q => moveHandle(q, h.h as 1 | 2, e.p, true))]])); else this.A.preview(new Map([[it.id, setPt(it, h.s, h.i, q => [q[0], q[1], 2 * q[0] - e.p[0], 2 * q[1] - e.p[1], e.p[0], e.p[1]])]])); return; }
    const p = e.shift ? snapAngle(this.pos, e.p) : e.p, m: Pt = [2 * this.pos[0] - p[0], 2 * this.pos[1] - p[1]], C = this.cur!, now = this.A.s.get(C.id) as Path, n = count(now.subs[C.s]);
    this.A.preview(new Map([[now.id, this.mode === 'close' ? setPt(now, C.s, 0, q => [q[0], q[1], m[0], m[1], q[4], q[5]]) : setPt(now, C.s, n - 1, q => [q[0], q[1], ...(e.alt ? [q[2], q[3]] : m), p[0], p[1]])]]));
  }
  override up() { const lv = this.A.v.live; if (lv) { const [e] = [...lv.values()] as Path[]; const s = this.A.s; s.commit({ ...s.doc, layers: s.mapped(new Set([e.id]), () => e) }, 'pen' + this.mode); s.seal(); } this.A.s.seal(); if (this.mode === 'close') this.cur = null; this.mode = ''; this.on = false; this.base = null; this.A.preview(null); this.A.hud(null); this.A.v.tick(); }
  key(e: KeyboardEvent) { if ((e.key === 'Escape' || e.key === 'Enter') && this.path) { this.finish(); return true; } return false; }
  finish() { const p = this.path; if (p && p.subs[this.cur!.s].p.length <= 6 && p.subs.length === 1) this.A.s.undo(); this.cur = null; this.sn = null; this.A.v.tick(); }
  override cancel() { this.finish(); this.mode = ''; super.cancel(); }
  leave() { this.mouse = null; this.A.v.tick(); }
  override draw(c: CanvasRenderingContext2D) {
    const v = this.A.v, P = this.path; for (const e of this.A.s.picked.flatMap(k => leaves([k]))) { const k = v.live?.get(e.id) ?? e; if (k.t === 'path') drawPts(c, this.A, k); }
    const L = P && ((v.live?.get(P.id) as Path) ?? P); if (L && this.cur) { const u = L.subs[this.cur.s].p, n = u.length, a = v.toView([u[n - 6], u[n - 5]]), o = v.toView([u[n - 2], u[n - 1]]), i = v.toView([u[n - 4], u[n - 3]]); if (this.on || dist(a, o) > 1) { c.strokeStyle = SEL; c.lineWidth = 1; c.beginPath(); c.moveTo(...i); c.lineTo(...a); c.lineTo(...o); c.stroke(); for (const q of [i, o]) if (dist(q, a) > 1) knob(c, q, true, SEL, 2.6, true); } knob(c, a, true, SEL, 2.8); if (this.mouse && !this.on) { const m = v.toView(this.mouse); c.strokeStyle = SEL; c.beginPath(); c.moveTo(...a); c.bezierCurveTo(...o, ...m, ...m); c.stroke(); } } super.draw(c);
  }
}
export class PencilTool extends Drag {
  private pts: Pt[] = []; constructor(A: App, private brush = false) { super(A); }
  override down(e: PE) { if (!this.A.ready()) return; super.down(e); this.pts = [e.p]; }
  override move(e: PE) { if (!this.on) return; super.move(e); if (dist(e.p, this.pts[this.pts.length - 1]) > 1 / this.A.v.z) this.pts.push(e.p); this.A.v.tick(); }
  override up(e: PE) { if (this.on && this.pts.length > 2) { const z = this.A.v.z, shut = this.pts.length > 12 && dist(this.a.v, e.v) < 10; const s = fit(this.pts, Math.max(0.2, this.A.p.smooth) / z, shut), st = shapeStyle(this.A); this.A.s.add([dress(this.A, mkPath([s], { ...st, ...(this.brush && { cap: 'round' as const, join: 'round' as const }), fill: shut && !this.brush ? st.fill : null, stroke: st.stroke ?? solid('#1d1d1f') }))]); } this.pts = []; this.cancel(); }
  override draw(c: CanvasRenderingContext2D) { if (this.pts.length < 2) return; c.strokeStyle = SEL; c.lineWidth = 1.5; c.beginPath(); this.pts.forEach((p, i) => { const q = this.A.v.toView(p); i ? c.lineTo(...q) : c.moveTo(...q); }); c.stroke(); }
}

// ---------- şekiller ----------
export type ShapeKind = 'line' | 'rect' | 'rrect' | 'ellipse' | 'polygon' | 'star';
export function shape(A: App, k: ShapeKind, a: Pt, b: Pt, shift = false, alt = false): Path {
  const st = shapeStyle(A), P = A.p, mk = (l: Parameters<typeof withLive>[1]) => dress(A, withLive(mkPath([], st), l)); if (k === 'line') { const q = shift ? snapAngle(a, b) : b, o: Pt = alt ? [2 * a[0] - q[0], 2 * a[1] - q[1]] : a; return dress(A, mkPath([poly([o, q], false)], { ...st, fill: null, stroke: st.stroke ?? solid('#1d1d1f') })); }
  if (k === 'polygon' || k === 'star') { const r = dist(a, b), n = k === 'star' ? P.points : P.sides, ang = shift ? 0 : Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2, m = mul(moveM(a[0], a[1]), rotM(ang)); return mk(k === 'star' ? { k: 'star', n, r, r2: r * P.inner, m } : { k: 'poly', n, r, m }); }
  let w = b[0] - a[0], h = b[1] - a[1]; if (shift) { const s = Math.max(Math.abs(w), Math.abs(h)); w = s * (Math.sign(w) || 1); h = s * (Math.sign(h) || 1); } const o: Pt = alt ? [a[0] - w, a[1] - h] : a; if (alt) { w *= 2; h *= 2; } const m = moveM(Math.min(o[0], o[0] + w), Math.min(o[1], o[1] + h)); w = Math.abs(w); h = Math.abs(h); return mk(k === 'rect' || k === 'rrect' ? { k: 'rect', w, h, r: Math.min(k === 'rrect' ? P.radius || 12 : 0, w / 2, h / 2), m } : { k: 'ellipse', w, h, m });
}
export class ShapeTool extends Drag {
  private s0: Pt = [0, 0]; private e: Path | null = null; constructor(A: App, private k: ShapeKind) { super(A); }
  hover(e: PE) { (this.sn = new Snapper(this.A)).point(e.p, e.ctrl); this.A.v.tick(); }
  override down(e: PE) { if (!this.A.ready()) return; super.down(e); this.sn = new Snapper(this.A); this.s0 = this.sn.point(e.p, e.ctrl); this.e = null; }
  override move(e: PE) { if (!this.on) return; super.move(e); if (!this.far(e)) return; const p = this.sn!.point(e.p, e.ctrl), u = this.A.s.doc.unit; this.e = shape(this.A, this.k, this.s0, p, e.shift, e.alt); const b = box(this.e), q = this.e.subs[0].p; this.A.hud(this.k === 'line' ? `${fmt(dist([q[0], q[1]], [q[6], q[7]]), u)}  ${num(-Math.atan2(q[7] - q[1], q[6] - q[0]) * 180 / Math.PI, 1)}°` : this.k === 'rect' || this.k === 'rrect' || this.k === 'ellipse' ? `${fmt(b[2] - b[0], u, false)} × ${fmt(b[3] - b[1], u)}` : `R ${fmt(dist(this.s0, p), u)}`, e.v); this.A.v.tick(); }
  override up(e: PE) { if (this.on) { if (this.e) this.A.s.add([this.e]); else if (this.k !== 'line' && !this.far(e)) this.A.askSize(this.k, this.s0); } this.e = null; this.cancel(); }
  key(e: KeyboardEvent) { const d = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0; if (!d || !this.on || (this.k !== 'polygon' && this.k !== 'star')) return false; const f = this.k === 'star' ? 'points' : 'sides'; this.A.p[f] = Math.max(3, Math.min(60, this.A.p[f] + d)); this.A.save(); this.move(this.last); return true; }
  leave() { if (!this.on) { this.sn = null; this.A.v.tick(); } }
  override cancel() { this.e = null; super.cancel(); }
  override draw(c: CanvasRenderingContext2D) { if (this.e) strokePath(c, this.A, this.e, SEL); super.draw(c); }
}
export class TextTool extends Drag {
  override cursor = 'text'; private hit(e: PE) { const x = chain(this.A.s.scope(), e.p, 2 / this.A.v.z)?.at(-1); return x?.t === 'text' ? x : null; }
  override up(e: PE) { const was = this.on; this.cancel(); if (!was) return; const x = this.hit(this.a); if (!this.far(e)) { if (x) this.A.editText(x); else if (this.A.ready()) this.A.editText(null, e.p); return; } const b = boxPts([this.a.p, e.p]); if (this.A.ready()) this.A.editText(null, [b[0], b[1] + this.A.p.text.size * 0.95], b[2] - b[0]); }
  override move(e: PE) { super.move(e); this.A.v.tick(); }
  override draw(c: CanvasRenderingContext2D) { if (this.on && this.far(this.last)) marquee(c, this.a.v, this.last.v); }
}
export class ScissorsTool extends Drag {
  override up(e: PE) {
    this.cancel(); const { s, v } = this.A; for (const it of [...s.picked.flatMap(k => leaves([k])), ...leaves(s.scope()).reverse()]) { if (it.t !== 'path' || it.lock || it.hide) continue; const n = nearest(it.subs, e.p, 6 / v.z); if (!n) continue; let x = unlive(it), i: number; const u = x.subs[n.sub], m = count(u), p = (k: number): Pt => [u.p[k * 6], u.p[k * 6 + 1]]; if (dist(v.toView(p(n.seg)), e.v) < 6) i = n.seg; else if (dist(v.toView(p((n.seg + 1) % m)), e.v) < 6) i = (n.seg + 1) % m; else { x = { ...x, subs: x.subs.map((k, j) => j === n.sub ? insert(k, n.seg, n.t) : k) }; i = n.seg + 1; }
      const r = cut(x, new Set([key(n.sub, i)])), parts = it.subs.length === 1 ? r.subs.map((q, j) => ({ ...r, ...(j && { id: clone(r).id }), subs: [q] })) : [r]; s.commit({ ...s.doc, layers: s.mapped(new Set([it.id]), () => parts) }, '', parts.map(q => q.id)); return; }
    this.A.toast(t('noPath'));
  }
}
export class DropperTool extends Drag {
  override up(e: PE) {
    this.cancel(); const A = this.A, s = A.s, x = chain(s.scope(), e.p, 3 / A.v.z)?.at(-1); if (!x || !isStyled(x)) return; const st = styleOf(x); A.p.style = x.t === 'text' ? { ...A.p.style, fill: st.fill, stroke: st.stroke } : st; A.p.o = x.o; A.p.blend = x.blend; if (x.t === 'text') A.p.text = { font: x.font, wt: x.wt, it: x.it, size: x.size, lead: x.lead, track: x.track, align: x.align }; A.save();
    if (s.sel.size) s.mapSel(i => recolour(i, k => k.t === 'text' ? { ...k, fill: st.fill, stroke: st.stroke, o: x.o, blend: x.blend, ...(x.t === 'text' && { font: x.font, wt: x.wt, it: x.it, size: x.size, lead: x.lead, track: x.track }) } : { ...k, ...st, o: x.o, blend: x.blend })); else A.ui();
  }
}
export const defGrad = (k: 'lin' | 'rad', from: Paint | null, b: Box): Paint => ({ k, stops: from && from.k !== 'solid' ? from.stops : [{ o: 0, c: from?.k === 'solid' ? from.c : '#ffffff', a: 1 }, { o: 1, c: from?.k === 'solid' && from.c === '#1d1d1f' ? '#ffffff' : '#1d1d1f', a: 1 }], m: gradFor(k, b) });
export class GradientTool extends Drag {
  /** Tutulan uç: 0 başlangıç, 1 bitiş; boş yerden sürükleme yeni yön çizer. */
  private grip: 0 | 1 | null = null; private ends(p: Exclude<Paint, { k: 'solid' }>): [Pt, Pt] { return p.k === 'lin' ? linEnds(p.m) : [[p.m[4], p.m[5]], ap(p.m, 1, 0)]; }
  private find(e: PE): 0 | 1 | null { const v = this.A.v; for (const k of this.A.s.picked.flatMap(k => leaves([k])).slice(0, 40)) { const p = isStyled(k) && k[this.A.p.active]; if (!p || p.k === 'solid') continue; const [a, b] = this.ends(p).map(q => dist(v.toView(q), e.v)); if (Math.min(a, b) < 9) return b <= a ? 1 : 0; } return null; }
  hover(e: PE) { this.A.cursor(this.find(e) === null ? this.cursor : 'move'); }
  private map(e: PE) { const f = this.A.p.active, d = (p: Paint | null, b: Box): Paint => { const g = p && p.k !== 'solid' ? p : defGrad('lin', p, b); let a = this.a.p, q = e.shift ? snapAngle(a, e.p) : e.p; if (this.grip !== null && p && p.k !== 'solid') { const [s, t] = this.ends(p); if (this.grip === 0 && p.k === 'rad') return { ...p, m: [p.m[0], p.m[1], p.m[2], p.m[3], e.p[0], e.p[1]] }; [a, q] = this.grip ? [s, e.shift ? snapAngle(s, e.p) : e.p] : [e.shift ? snapAngle(t, e.p) : e.p, t]; } const x = q[0] - a[0], y = q[1] - a[1]; return { ...g, m: [x, y, -y, x, a[0], a[1]] } as Paint; }; return new Map(this.A.s.picked.map(i => [i.id, recolour(i, k => ({ ...k, [f]: d(k[f], box(k)) }))])); }
  override down(e: PE) { const { s, v } = this.A; if (!s.sel.size) { const x = chain(s.scope(), e.p, 3 / v.z)?.[0]; if (x) s.select([x.id]); else this.A.toast(t('selectFirst')); return; } this.grip = this.find(e); super.down(e); }
  override move(e: PE) { if (!this.on) return; super.move(e); if (this.far(e)) this.A.preview(this.map(e)); }
  override up(e: PE) { if (this.on && this.far(e)) { const m = this.map(e); this.A.s.mapSel(i => m.get(i.id)!); } this.cancel(); }
  override draw(c: CanvasRenderingContext2D) { const v = this.A.v; for (const e of this.A.s.picked.flatMap(k => leaves([k])).slice(0, 40)) { const k = v.live?.get(e.id) ?? e; if (!isStyled(k)) continue; const p = k[this.A.p.active]; if (!p || p.k === 'solid') continue; const [a0, b0] = this.ends(p), a = v.toView(a0), b = v.toView(b0); c.lineWidth = 3; c.strokeStyle = '#fff'; c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.stroke(); c.lineWidth = 1.2; c.strokeStyle = SEL; c.stroke(); knob(c, a, false, SEL, 4.5, true); knob(c, b, true, SEL, 4.5, true); } }
}
export class MeasureTool extends Drag {
  private l: [Pt, Pt] | null = null; override down(e: PE) { super.down(e); this.sn = new Snapper(this.A); const p = this.sn.point(e.p, e.ctrl); this.l = [p, p]; }
  hover(e: PE) { if (!this.l) { (this.sn = new Snapper(this.A)).point(e.p, e.ctrl); this.A.v.tick(); } }
  override move(e: PE) { if (!this.on || !this.l) return; super.move(e); const p = this.sn!.point(e.p, e.ctrl), a = this.l[0]; this.l[1] = e.shift ? snapAngle(a, p) : p; const b = this.l[1], u = this.A.s.doc.unit; this.A.hud(`${fmt(dist(a, b), u)}  ${num(-Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI, 1)}°\nX ${fmt(b[0] - a[0], u)}  Y ${fmt(b[1] - a[1], u)}`, e.v); this.A.v.tick(); }
  override up() { this.on = false; this.sn = null; this.A.v.tick(); if (this.l && dist(...this.l) < 1e-6) this.cancel(); }
  override cancel() { this.l = null; super.cancel(); }
  override draw(c: CanvasRenderingContext2D) { if (this.l) { const [a, b] = this.l.map(p => this.A.v.toView(p)); c.strokeStyle = SEL; c.lineWidth = 1.5; c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.stroke(); knob(c, a, true, SEL, 3, true); knob(c, b, true, SEL, 3, true); } super.draw(c); }
}

// ---------- çalışma yüzeyi, el, büyüteç ----------
export class BoardTool extends Drag {
  private mode: '' | 'new' | 'move' | 'size' = ''; private h = 0; private b0: Box = [0, 0, 0, 0]; now: Box | null = null; private kids: Item[] = [];
  private frame(): Frame { const b = this.A.s.B; return { m: ID, b: this.now ?? [b.x, b.y, b.x + b.w, b.y + b.h] }; }
  private at(v: Pt) { const f = this.frame(); for (let i = 0; i < 8; i++) if (near(this.A.v.toView(hpt(f, i)), v, 7)) return i; return -1; }
  hover(e: PE) { const h = this.at(e.v); this.A.cursor(h >= 0 ? CUR[h % 4] : this.A.s.doc.boards.some(b => e.p[0] >= b.x && e.p[1] >= b.y && e.p[0] <= b.x + b.w && e.p[1] <= b.y + b.h) ? 'move' : 'crosshair'); }
  override down(e: PE) {
    super.down(e); const s = this.A.s; this.sn = new Snapper(this.A); const h = this.at(e.v); if (h >= 0) { this.mode = 'size'; this.h = h; } else { const b = s.doc.boards.findLast(k => e.p[0] >= k.x && e.p[1] >= k.y && e.p[0] <= k.x + k.w && e.p[1] <= k.y + k.h); if (b) { s.board = b.id; s.emit(); this.mode = 'move'; } else this.mode = 'new'; } this.now = null; this.b0 = this.frame().b;
    this.kids = this.mode === 'move' ? s.doc.layers.filter(live).flatMap(l => l.items).filter(i => { const c = centre(box(i)); return c[0] >= this.b0[0] && c[0] <= this.b0[2] && c[1] >= this.b0[1] && c[1] <= this.b0[3]; }) : [];
  }
  override move(e: PE) {
    if (!this.on) return; super.move(e); if (!this.far(e)) return; const b = this.b0; if (this.mode === 'move') { const d: Pt = [e.p[0] - this.a.p[0], e.p[1] - this.a.p[1]], q = e.shift ? snapAngle([0, 0], d) : d; this.now = [b[0] + q[0], b[1] + q[1], b[2] + q[0], b[3] + q[1]]; const m = moveM(q[0], q[1]); this.A.preview(new Map(this.kids.map(i => [i.id, xf(i, m)]))); }
    else { const p = this.sn!.point(e.p, e.ctrl); if (this.mode === 'new') this.now = boxPts([this.a.p, p]); else { const n = [...b] as Box; if (HX[this.h] === 0) n[0] = p[0]; if (HX[this.h] === 1) n[2] = p[0]; if (HY[this.h] === 0) n[1] = p[1]; if (HY[this.h] === 1) n[3] = p[1]; this.now = boxPts([[n[0], n[1]], [n[2], n[3]]]); } }
    const n = this.now; this.A.hud(`${fmt(n[2] - n[0], this.A.s.doc.unit, false)} × ${fmt(n[3] - n[1], this.A.s.doc.unit)}`, e.v); this.A.v.tick();
  }
  override up() { const s = this.A.s, n = this.now, lv = this.A.v.live; if (n && n[2] - n[0] > 2 && n[3] - n[1] > 2) { const r = { x: n[0], y: n[1], w: n[2] - n[0], h: n[3] - n[1] }; if (this.mode === 'new') { const b = { id: clone(mkPath([], this.A.p.style)).id, name: boardName(s.doc.boards), ...r, color: '#ffffff' }; s.set({ boards: [...s.doc.boards, b] }); s.board = b.id; s.emit(); } else s.commit({ ...s.doc, boards: s.doc.boards.map(b => b.id === s.B.id ? { ...b, ...r } : b), layers: lv ? s.mapped(new Set(lv.keys()), i => lv.get(i.id)!) : s.doc.layers }); } this.cancel(); }
  key(e: KeyboardEvent) { if (e.key !== 'Delete' && e.key !== 'Backspace') return false; const s = this.A.s; if (s.doc.boards.length > 1) s.set({ boards: s.doc.boards.filter(b => b.id !== s.B.id) }); return true; }
  override cancel() { this.mode = ''; this.now = null; super.cancel(); }
  override draw(c: CanvasRenderingContext2D) { const f = this.frame(), v = this.A.v, a = v.toView([f.b[0], f.b[1]]), b = v.toView([f.b[2], f.b[3]]); c.strokeStyle = SEL; c.lineWidth = 1.5; c.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); if (this.mode !== 'new') for (let i = 0; i < 8; i++) knob(c, v.toView(hpt(f, i)), false); super.draw(c); }
}
export class HandTool extends Drag { override cursor = 'grab'; private m: Mat = ID; override down(e: PE) { super.down(e); this.m = this.A.v.m; this.A.cursor('grabbing'); } override move(e: PE) { if (!this.on) return; const m = this.m; this.A.v.setM([m[0], m[1], m[2], m[3], m[4] + e.v[0] - this.a.v[0], m[5] + e.v[1] - this.a.v[1]]); this.A.v.tick(); } override up() { this.on = false; this.A.cursor('grab'); } }
export class ZoomTool extends Drag { override cursor = 'zoom-in'; hover(e: PE) { this.A.cursor(e.alt ? 'zoom-out' : 'zoom-in'); } override move(e: PE) { super.move(e); this.A.v.tick(); } override up(e: PE) { if (this.on) { if (this.far(e)) this.A.v.show(boxPts([this.a.p, e.p]), 8); else this.A.v.zoomAt(e.v[0], e.v[1], e.alt ? 1 / 1.6 : 1.6); } this.cancel(); } override draw(c: CanvasRenderingContext2D) { if (this.on && this.far(this.last)) marquee(c, this.a.v, this.last.v); } }

export type { Sub, Text }; export { grow, splitCub, unite };
