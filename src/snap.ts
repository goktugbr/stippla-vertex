// Akıllı kılavuzlar: nokta, kenar, merkez, kılavuz ve ızgaraya yakalama.
import type { Box, Item, Pt } from './types';
import type { App } from './app';
import { hits, inv, ap, ok } from './geom';
import { box, leaves } from './items';

interface Cand { v: number; lo: number; hi: number; g?: boolean }
export interface Hint { a: Pt; b: Pt; pt?: boolean }
export class Snapper {
  xs: Cand[] = []; ys: Cand[] = []; pts: Pt[] = []; hints: Hint[] = [];
  constructor(private A: App, skip: Set<string> = new Set()) {
    const { s, v, p } = A, q = inv(v.m), a = ap(q, 0, 0), z = ap(q, v.w, v.h), see: Box = [a[0], a[1], z[0], z[1]];
    if (p.guides) for (const g of s.doc.guides) (g.v ? this.xs : this.ys).push({ v: g.at, lo: -1e6, hi: 1e6, g: true }); if (!p.snap) return;
    const add = (b: Box) => { const [x0, y0, x1, y1] = b; for (const x of [x0, (x0 + x1) / 2, x1]) this.xs.push({ v: x, lo: y0, hi: y1 }); for (const y of [y0, (y0 + y1) / 2, y1]) this.ys.push({ v: y, lo: x0, hi: x1 }); };
    for (const b of s.doc.boards) add([b.x, b.y, b.x + b.w, b.y + b.h]); let n = 0; const has = (e: Item): boolean => skip.has(e.id) || (e.t === 'group' && e.kids.some(has));
    const go = (l: Item[]) => { for (let i = l.length - 1; i >= 0 && n < 500; i--) { const e = l[i]; if (skip.has(e.id) || e.hide) continue; const b = box(e); if (!ok(b) || !hits(b, see)) continue; if (e.t === 'group' && has(e)) { go(e.kids); continue; } add(b); n++; if (p.snapPts) for (const k of leaves([e])) { if (this.pts.length > 6000) break; if (k.t === 'path') for (const u of k.subs) for (let j = 0; j < u.p.length; j += 6) this.pts.push([u.p[j], u.p[j + 1]]); } } };
    for (const l of s.doc.layers) if (l.visible) go(l.items);
  }
  private near(l: Cand[], v: number, tol: number) { let r: Cand | null = null, d = tol; for (const c of l) { const e = Math.abs(c.v - v); if (e < d || (e === d && c.g)) { d = e; r = c; } } return r; }
  private grid(v: number, o: number) { const g = this.A.p.gridStep; return Math.round((v - o) / g) * g + o; }
  /** Noktayı yakalar. */
  point(p: Pt, off = false): Pt {
    this.hints = []; if (off) return p; const A = this.A, tol = 6 / A.v.z; let best: Pt | null = null, d = tol * 1.2; for (const q of this.pts) { const e = Math.hypot(q[0] - p[0], q[1] - p[1]); if (e < d) { d = e; best = q; } } if (best) { this.hints.push({ a: best, b: best, pt: true }); return [best[0], best[1]]; }
    const x = this.near(this.xs, p[0], tol), y = this.near(this.ys, p[1], tol), B = A.s.B, r: Pt = [x ? x.v : A.p.gridSnap ? this.grid(p[0], B.x) : p[0], y ? y.v : A.p.gridSnap ? this.grid(p[1], B.y) : p[1]];
    if (x && !x.g) this.hints.push({ a: [x.v, Math.min(x.lo, r[1])], b: [x.v, Math.max(x.hi, r[1])] }); if (y && !y.g) this.hints.push({ a: [Math.min(y.lo, r[0]), y.v], b: [Math.max(y.hi, r[0]), y.v] }); return r;
  }
  /** Taşınan kutunun kenar ve merkezlerini, ayrıca tutulan noktayı yakalar. */
  move(b: Box, d: Pt, grab: Pt, off = false): Pt {
    this.hints = []; if (off) return d; const A = this.A, tol = 6 / A.v.z, g: Pt = [grab[0] + d[0], grab[1] + d[1]]; for (const q of this.pts) if (Math.hypot(q[0] - g[0], q[1] - g[1]) < tol) { this.hints.push({ a: q, b: q, pt: true }); return [q[0] - grab[0], q[1] - grab[1]]; }
    const one = (l: Cand[], k: 0 | 1): [number, Cand | null] => { let r: Cand | null = null, s = 0, e = tol; for (const v of [b[k], (b[k] + b[k + 2]) / 2, b[k + 2]]) { const c = this.near(l, v + d[k], e); if (c && Math.abs(c.v - v - d[k]) < e) { e = Math.abs(c.v - v - d[k]); r = c; s = c.v - v; } } return r ? [s, r] : [A.p.gridSnap ? this.grid(b[k] + d[k], k ? A.s.B.y : A.s.B.x) - b[k] : d[k], null]; };
    const [dx, x] = one(this.xs, 0), [dy, y] = one(this.ys, 1); if (x && !x.g) this.hints.push({ a: [x.v, Math.min(x.lo, b[1] + dy)], b: [x.v, Math.max(x.hi, b[3] + dy)] }); if (y && !y.g) this.hints.push({ a: [Math.min(y.lo, b[0] + dx), y.v], b: [Math.max(y.hi, b[2] + dx), y.v] }); return [dx, dy];
  }
  draw(c: CanvasRenderingContext2D) { const v = this.A.v; c.strokeStyle = '#ff3fa4'; c.fillStyle = '#ff3fa4'; c.lineWidth = 1; for (const h of this.hints) { const a = v.toView(h.a), b = v.toView(h.b); c.beginPath(); if (h.pt) { c.arc(a[0], a[1], 4.5, 0, 7); c.stroke(); } else { c.moveTo(Math.round(a[0]) + 0.5, Math.round(a[1]) + 0.5); c.lineTo(Math.round(b[0]) + 0.5, Math.round(b[1]) + 0.5); c.stroke(); } } }
}
