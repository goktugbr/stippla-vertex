// Canlı şekiller ve SVG yol yazısı.
import type { Live, Mat, Path, Pt, Sub } from './types';
import { ap, dist, ID, lerp, mapSub, mul, poly, segs, cub, straight } from './geom';

const K = 0.5522847498;
const arcs = (w: number, h: number): Sub => { const a = w / 2, b = h / 2, x = a * K, y = b * K; return { c: true, p: [a, 0, a - x, 0, a + x, 0, w, b, w, b - y, w, b + y, a, h, a + x, h, a - x, h, 0, b, 0, b + y, 0, b - y] }; };
/** Köşeleri r yarıçapıyla yuvarlar. */
export function roundPoly(l: Pt[], r: number): Sub {
  if (r <= 0) return poly(l, true); const o: number[] = [], n = l.length;
  l.forEach((p, i) => { const a = l[(i - 1 + n) % n], b = l[(i + 1) % n], da = dist(p, a), db = dist(p, b); if (!da || !db) { o.push(...p, ...p, ...p); return; } const cos = ((a[0] - p[0]) * (b[0] - p[0]) + (a[1] - p[1]) * (b[1] - p[1])) / da / db, half = Math.acos(Math.max(-1, Math.min(1, cos))) / 2, d = Math.min(r / Math.tan(half), da / 2, db / 2), R = d * Math.tan(half), h = 4 / 3 * Math.tan((Math.PI - 2 * half) / 4) * R, s = lerp(p, a, d / da), e = lerp(p, b, d / db); o.push(...s, ...s, ...lerp(s, p, h / d), ...e, ...lerp(e, p, h / d), ...e); });
  return { c: true, p: o };
}
export function liveSubs(l: Live): Sub[] {
  if (l.k === 'ellipse') return [mapSub(arcs(l.w, l.h), l.m)];
  if (l.k === 'rect') return [mapSub(roundPoly([[0, 0], [l.w, 0], [l.w, l.h], [0, l.h]], Math.min(l.r, l.w / 2, l.h / 2)), l.m)];
  const n = l.k === 'star' ? l.n * 2 : l.n, p: Pt[] = []; for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + 2 * Math.PI * i / n, r = l.k === 'star' && i % 2 ? l.r2 : l.r; p.push([r * Math.cos(a), r * Math.sin(a)]); } return [mapSub(poly(p, true), l.m)];
}
/** Dik ve eğilmemiş büyütmeyi ölçüye çevirir; böylece köşe yarıçapı bozulmaz. */
export function liveMap(l: Live, m: Mat): Live {
  const q = mul(m, l.m); if (l.k !== 'rect' && l.k !== 'ellipse') return { ...l, m: q };
  const sx = Math.hypot(q[0], q[1]), sy = Math.hypot(q[2], q[3]); if (Math.abs(q[0] * q[2] + q[1] * q[3]) > 1e-6 * sx * sy || !sx || !sy) return { ...l, m: q };
  return { ...l, w: l.w * sx, h: l.h * sy, m: [q[0] / sx, q[1] / sx, q[2] / sy, q[3] / sy, q[4], q[5]] };
}
export const withLive = (p: Path, l: Live): Path => ({ ...p, live: l, subs: liveSubs(l) });

const N = (v: number) => String(Math.round(v * 1000) / 1000 || 0);
export function toD(l: Sub[]): string {
  return l.map(s => { if (!s.p.length) return ''; let d = `M${N(s.p[0])} ${N(s.p[1])}`; for (let i = 0; i < segs(s); i++) { const c = cub(s, i); if (straight(c)) { if (!(s.c && i === segs(s) - 1)) d += `L${N(c[3][0])} ${N(c[3][1])}`; } else d += `C${c.slice(1).map(p => N(p[0]) + ' ' + N(p[1])).join(' ')}`; } return d + (s.c ? 'Z' : ''); }).join('');
}
/** Yol kurucu: PDF, SVG ve yazı tipi komutlarının ortak girişi. */
export class Pen {
  subs: Sub[] = []; private s: Sub | null = null; x = 0; y = 0;
  private start = () => { if (!this.s) { this.s = { c: false, p: [this.x, this.y, this.x, this.y, this.x, this.y] }; this.subs.push(this.s); } return this.s.p; };
  move(x: number, y: number) { this.x = x; this.y = y; this.s = null; }
  line(x: number, y: number) { this.start().push(x, y, x, y, x, y); this.x = x; this.y = y; }
  curve(a: number, b: number, c: number, d: number, x: number, y: number) { const p = this.start(); p[p.length - 2] = a; p[p.length - 1] = b; p.push(x, y, c, d, x, y); this.x = x; this.y = y; }
  quad(a: number, b: number, x: number, y: number) { const { x: u, y: v } = this; this.curve(u + 2 / 3 * (a - u), v + 2 / 3 * (b - v), x + 2 / 3 * (a - x), y + 2 / 3 * (b - y), x, y); }
  close() { const s = this.s; if (!s) return; const p = s.p, n = p.length; if (n > 6 && Math.hypot(p[0] - p[n - 6], p[1] - p[n - 5]) < 1e-4) { p[2] = p[n - 4]; p[3] = p[n - 3]; p.length = n - 6; } s.c = true; this.x = p[0]; this.y = p[1]; this.s = null; }
  done(m: Mat = ID) { return this.subs.filter(s => s.p.length > 6 || s.c).map(s => m === ID ? s : mapSub(s, m)); }
}
export function parseD(d: string): Sub[] {
  const k = d.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? [], p = new Pen(); let i = 0, cmd = '', px = 0, py = 0, sx = 0, sy = 0, last = '';
  // yay bayrakları bitişik yazılabilir ("a1 1 0 01.5.5")
  const num = () => +k[i++], flag = () => { const t = k[i]; if (t.length > 1 && /^[01]/.test(t)) { k[i] = t.slice(1); return +t[0]; } i++; return +t; };
  while (i < k.length) {
    if (/[a-zA-Z]/.test(k[i])) cmd = k[i++]; else if (!cmd) break; const C = cmd.toUpperCase(), r = cmd !== C, X = r ? p.x : 0, Y = r ? p.y : 0; if (C !== 'Z' && i >= k.length) break;
    if (C === 'M') { p.move(num() + X, num() + Y); sx = p.x; sy = p.y; cmd = r ? 'l' : 'L'; }
    else if (C === 'L') p.line(num() + X, num() + Y); else if (C === 'H') p.line(num() + X, p.y); else if (C === 'V') p.line(p.x, num() + Y);
    else if (C === 'C') { const a = [num() + X, num() + Y, num() + X, num() + Y, num() + X, num() + Y] as const; p.curve(...a); px = a[2]; py = a[3]; }
    else if (C === 'S') { const a = 'CS'.includes(last) && last ? 2 * p.x - px : p.x, b = 'CS'.includes(last) && last ? 2 * p.y - py : p.y; px = num() + X; py = num() + Y; p.curve(a, b, px, py, num() + X, num() + Y); }
    else if (C === 'Q') { px = num() + X; py = num() + Y; p.quad(px, py, num() + X, num() + Y); }
    else if (C === 'T') { const m = 'QT'.includes(last) && last; px = m ? 2 * p.x - px : p.x; py = m ? 2 * p.y - py : p.y; p.quad(px, py, num() + X, num() + Y); }
    else if (C === 'A') { const rx = num(), ry = num(), rot = num(), la = flag(), sw = flag(); arc(p, rx, ry, rot, la, sw, num() + X, num() + Y); }
    else if (C === 'Z') { p.close(); p.x = sx; p.y = sy; cmd = ''; } else i++;
    last = C;
  } return p.done();
}
function arc(p: Pen, rx: number, ry: number, deg: number, la: number, sw: number, x: number, y: number) {
  rx = Math.abs(rx); ry = Math.abs(ry); const x0 = p.x, y0 = p.y; if (!rx || !ry) { p.line(x, y); return; } if (x0 === x && y0 === y) return;
  const f = deg * Math.PI / 180, c = Math.cos(f), s = Math.sin(f), dx = (x0 - x) / 2, dy = (y0 - y) / 2, a = c * dx + s * dy, b = -s * dx + c * dy, L = a * a / rx / rx + b * b / ry / ry; if (L > 1) { rx *= Math.sqrt(L); ry *= Math.sqrt(L); }
  const q = Math.sqrt(Math.max(0, (rx * rx * ry * ry - rx * rx * b * b - ry * ry * a * a) / (rx * rx * b * b + ry * ry * a * a))) * (la === sw ? -1 : 1), u = q * rx * b / ry, v = -q * ry * a / rx, cx = c * u - s * v + (x0 + x) / 2, cy = s * u + c * v + (y0 + y) / 2;
  const t0 = Math.atan2((b - v) / ry, (a - u) / rx); let dt = Math.atan2((-b - v) / ry, (-a - u) / rx) - t0; if (sw && dt < 0) dt += 2 * Math.PI; if (!sw && dt > 0) dt -= 2 * Math.PI;
  const n = Math.ceil(Math.abs(dt) / (Math.PI / 2) - 1e-9), h = dt / n, k = 4 / 3 * Math.tan(h / 4), M: Mat = [c * rx, s * rx, -s * ry, c * ry, cx, cy];
  for (let i = 0; i < n; i++) { const A = t0 + i * h, B = A + h, a1 = ap(M, Math.cos(A) - k * Math.sin(A), Math.sin(A) + k * Math.cos(A)), a2 = ap(M, Math.cos(B) + k * Math.sin(B), Math.sin(B) - k * Math.cos(B)), e = i === n - 1 ? [x, y] as Pt : ap(M, Math.cos(B), Math.sin(B)); p.curve(...a1, ...a2, ...e); }
}
