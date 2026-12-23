// Öğeleri tuvale çizer: ekran, küçük resim ve PNG aynı kodu kullanır.
import type { Blend, Box, Item, Layer, Mat, Paint, Path, Sub, Text } from './types';
import { ap, boxM, count, cross, cub, grow, hits, inv, mul, ok, scaleOf, segs, straight, unite } from './geom';
import { box, conformal, linEnds, strokeParts, vbox, type Head } from './items';
import { css, layout } from './text';

export interface Env { img(id: string): CanvasImageSource | null; live?: Map<string, Item>; hide?: string; outline?: string; clip?: Box }
export function trace(c: Path2D | CanvasRenderingContext2D, l: Sub[]) { for (const s of l) { if (!s.p.length) continue; c.moveTo(s.p[0], s.p[1]); for (let i = 0; i < segs(s); i++) { const q = cub(s, i); if (straight(q)) c.lineTo(q[3][0], q[3][1]); else c.bezierCurveTo(q[1][0], q[1][1], q[2][0], q[2][1], q[3][0], q[3][1]); } if (s.c) c.closePath(); else if (count(s) === 1) c.lineTo(s.p[0], s.p[1]); } }
interface Ready { fill: Path2D; stroke: Path2D; heads: (Head & { path: Path2D })[] }
const ready = new WeakMap<Path, Ready>();
export function pathsOf(e: Path): Ready {
  let r = ready.get(e); if (r) return r; const fill = new Path2D(); trace(fill, e.subs); const s = strokeParts(e); let stroke = fill; if (s.subs !== e.subs) { stroke = new Path2D(); trace(stroke, s.subs); }
  r = { fill, stroke, heads: s.heads.map(h => { const path = new Path2D(); trace(path, h.subs); return { ...h, path }; }) }; ready.set(e, r); return r;
}
const rgba = (c: string, a: number) => { if (a >= 1) return c; const n = parseInt(c.slice(1), 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; };
/** Geçişi, çizim koordinatında bir fırçaya çevirir. */
function brush(c: CanvasRenderingContext2D, p: Paint, back?: Mat): string | CanvasGradient {
  if (p.k === 'solid') return p.c; const m = back ? mul(back, p.m) : p.m; let g: CanvasGradient;
  if (p.k === 'lin') { const [a, b] = linEnds(m); g = c.createLinearGradient(a[0], a[1], b[0], b[1]); } else g = c.createRadialGradient(m[4], m[5], 0, m[4], m[5], Math.max(1e-6, scaleOf(m)));
  for (const s of p.stops) g.addColorStop(Math.max(0, Math.min(1, s.o)), rgba(s.c, s.a)); return g;
}
function fillWith(c: CanvasRenderingContext2D, path: Path2D, p: Paint, rule: CanvasFillRule) {
  if (p.k === 'rad' && !conformal(p.m) && Math.abs(p.m[0] * p.m[3] - p.m[1] * p.m[2]) > 1e-9) { const q = new Path2D(); q.addPath(path, new DOMMatrix(inv(p.m))); c.save(); c.transform(...p.m); c.fillStyle = brush(c, { ...p, m: [1, 0, 0, 1, 0, 0] }); c.fill(q, rule); c.restore(); return; }
  c.fillStyle = brush(c, p); c.fill(path, rule);
}
/** Ayrı bir yüzeye çizip saydamlık ve karışımla geri koyar. */
function layered(c: CanvasRenderingContext2D, b: Box, o: number, blend: Blend, draw: (c: CanvasRenderingContext2D) => void) {
  const t = c.getTransform(), M: Mat = [t.a, t.b, t.c, t.d, t.e, t.f], r = cross(grow(boxM(M, b), 2), [0, 0, c.canvas.width, c.canvas.height]); if (!ok(r)) return;
  const x = Math.floor(r[0]), y = Math.floor(r[1]), w = Math.ceil(r[2]) - x, h = Math.ceil(r[3]) - y; if (w < 1 || h < 1) return;
  const k = document.createElement('canvas'); k.width = w; k.height = h; const g = k.getContext('2d')!; g.setTransform(M[0], M[1], M[2], M[3], M[4] - x, M[5] - y); draw(g);
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = o; c.globalCompositeOperation = blend === 'normal' ? 'source-over' : blend; c.drawImage(k, x, y); c.restore(); k.width = 0;
}
const setStroke = (c: CanvasRenderingContext2D, e: Path | Text, k: number, min = 0) => { c.lineWidth = Math.max(e.sw * k, min); c.lineCap = e.cap; c.lineJoin = e.join; c.miterLimit = e.miter; c.setLineDash(e.dash.map(d => d * k)); };
export function draw(c: CanvasRenderingContext2D, e0: Item, env: Env, px: number) {
  const e = env.live?.get(e0.id) ?? e0; if (e.hide || e.id === env.hide) return; if (env.clip && !env.live && !hits(vbox(e), env.clip)) return;
  if (env.outline) { wire(c, e, env, px); return; }
  const own = e.t === 'path' ? !(e.fill && e.stroke) && e.a0 === 'none' && e.a1 === 'none' : e.t === 'text' ? !(e.fill && e.stroke) : e.t === 'img';
  if (own) { if (e.o < 1 || e.blend !== 'normal') { c.save(); c.globalAlpha = e.o; c.globalCompositeOperation = e.blend === 'normal' ? 'source-over' : e.blend; paint(c, e, env, px); c.restore(); } else paint(c, e, env, px); return; }
  if (e.o < 1 || e.blend !== 'normal') { layered(c, env.live ? unite(vbox(e), vbox(e0)) : vbox(e), e.o, e.blend, g => paint(g, e, env, px)); return; } paint(c, e, env, px);
}
function paint(c: CanvasRenderingContext2D, e: Item, env: Env, px: number) {
  switch (e.t) {
    case 'path': { const r = pathsOf(e); if (e.fill) fillWith(c, r.fill, e.fill, e.rule); if (e.stroke && e.sw > 0) { const s = brush(c, e.stroke); setStroke(c, e, 1, 0.35 / px); c.strokeStyle = s; c.stroke(r.stroke); if (r.heads.length) { c.setLineDash([]); c.fillStyle = s; for (const h of r.heads) h.fill ? c.fill(h.path) : c.stroke(h.path); } c.setLineDash([]); } return; }
    case 'text': {
      const back = inv(e.m), K = e.size / 100, l = layout(e), b2 = mul([1 / K, 0, 0, 1 / K, 0, 0], back); c.save(); c.transform(...e.m); c.scale(K, K); c.font = css(e, 100); (c as unknown as { letterSpacing: string }).letterSpacing = `${e.track / 10}px`; c.textBaseline = 'alphabetic';
      if (e.fill) { c.fillStyle = brush(c, e.fill, b2); for (const q of l.lines) c.fillText(q.s, q.x / K, q.y / K); }
      if (e.stroke && e.sw > 0) { setStroke(c, e, 1 / (K * (scaleOf(e.m) || 1))); c.strokeStyle = brush(c, e.stroke, b2); for (const q of l.lines) c.strokeText(q.s, q.x / K, q.y / K); c.setLineDash([]); } c.restore(); return;
    }
    case 'img': { const i = env.img(e.asset); c.save(); c.transform(...e.m); if (i) { c.imageSmoothingQuality = 'high'; c.drawImage(i, 0, 0, e.w, e.h); } else { c.fillStyle = '#8884'; c.fillRect(0, 0, e.w, e.h); } c.restore(); return; }
    case 'group': {
      const kids = e.kids; if (!e.clip) { for (const k of kids) draw(c, k, env, px); return; } const k0 = kids[0] && (env.live?.get(kids[0].id) ?? kids[0]); if (!k0) return;
      if (k0.t === 'path') { c.save(); c.clip(pathsOf(k0).fill, k0.rule); for (const k of kids.slice(1)) draw(c, k, env, px); c.restore(); if (k0.fill || k0.stroke) draw(c, k0, env, px); }
      else { layered(c, box(k0), 1, 'normal', g => { for (const k of kids.slice(1)) draw(g, k, env, px); const t = g.getTransform(), w = document.createElement('canvas'); w.width = g.canvas.width; w.height = g.canvas.height; const q = w.getContext('2d')!; q.setTransform(t); draw(q, { ...k0, o: 1, blend: 'normal', ...(k0.t === 'text' && { fill: { k: 'solid', c: '#000000' } }) } as Item, { img: env.img }, px); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'destination-in'; g.drawImage(w, 0, 0); }); if (k0.t === 'text' && (k0.fill || k0.stroke)) draw(c, k0, env, px); }
    }
  }
}
/** Anahat görünümü. */
function wire(c: CanvasRenderingContext2D, e: Item, env: Env, px: number) {
  c.strokeStyle = env.outline!; c.lineWidth = 1 / px; c.setLineDash([]);
  if (e.t === 'path') c.stroke(pathsOf(e).fill); else if (e.t === 'group') { for (const k of e.kids) draw(c, k, env, px); }
  else if (e.t === 'img') { c.save(); c.transform(...e.m); c.beginPath(); c.rect(0, 0, e.w, e.h); c.moveTo(0, 0); c.lineTo(e.w, e.h); c.moveTo(e.w, 0); c.lineTo(0, e.h); c.restore(); c.stroke(); }
  else { const K = e.size / 100; c.save(); c.transform(...e.m); c.scale(K, K); c.font = css(e, 100); (c as unknown as { letterSpacing: string }).letterSpacing = `${e.track / 10}px`; c.lineWidth = 1 / px / K; for (const q of layout(e).lines) c.strokeText(q.s, q.x / K, q.y / K); c.restore(); }
}
/** Bir bölgeyi verilen çözünürlükte çizer. */
export function raster(layers: Layer[], r: Box, px: number, img: Env['img'], back: string | null): HTMLCanvasElement {
  const k = document.createElement('canvas'); k.width = Math.max(1, Math.round((r[2] - r[0]) * px)); k.height = Math.max(1, Math.round((r[3] - r[1]) * px)); const c = k.getContext('2d')!; if (back) { c.fillStyle = back; c.fillRect(0, 0, k.width, k.height); }
  c.setTransform(px, 0, 0, px, -r[0] * px, -r[1] * px); for (const l of layers) if (l.visible) for (const e of l.items) if (hits(vbox(e), r)) draw(c, e, { img, clip: r }, px); return k;
}
export const toView = (m: Mat, b: Box) => { const p = ap(m, b[0], b[1]), q = ap(m, b[2], b[3]); return [p[0], p[1], q[0] - p[0], q[1] - p[1]] as const; };
