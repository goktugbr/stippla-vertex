// CMYK: model renkleri #rrggbb olarak tutar; her baskı renginin kendi ekran rengi vardır ve buradan geri bulunur.
import type { Doc, Item, Paint } from './types';
import { FROM, TO } from './inklut';

/** Mürekkep oranları, 0–1: camgöbeği, macenta, sarı, siyah. */
export type Ink = readonly [number, number, number, number];
const bytes = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
let from: Uint8Array | null = null, to: Uint8Array | null = null;
const hx = (r: number, g: number, b: number) => '#' + (1 << 24 | r << 16 | g << 8 | b).toString(16).slice(1);
const rgbOf = (c: string) => { const v = parseInt(c.slice(1), 16); return [v >> 16 & 255, v >> 8 & 255, v & 255]; };
/** Izgaralı tabloda çok boyutlu doğrusal ara değer. v: 0–1. */
function grid(l: Uint8Array, n: number, out: number, v: readonly number[]): number[] {
  const d = v.length, i0: number[] = [], f: number[] = []; for (const x of v) { const q = Math.max(0, Math.min(1, x)) * (n - 1), i = Math.min(n - 2, Math.floor(q)); i0.push(i); f.push(q - i); }
  const r = new Array<number>(out).fill(0); for (let k = 0; k < 1 << d; k++) { let w = 1, at = 0; for (let j = 0; j < d; j++) { const b = k >> j & 1; w *= b ? f[j] : 1 - f[j]; at = at * n + i0[j] + b; } if (w) for (let o = 0; o < out; o++) r[o] += w * l[at * out + o]; } return r;
}
/** Baskı renginin ekrandaki görünüşü. Yalnız %100 siyah, ekranda da tam siyahtır. */
export function inkRgb(k: Ink): [number, number, number] { if (k[3] >= 0.999 && k[0] + k[1] + k[2] < 0.001) return [0, 0, 0]; const [r, g, b] = grid(from ??= bytes(FROM), 11, 3, k); return [Math.round(r), Math.round(g), Math.round(b)]; }
let ramp: number[] | null = null;
/** Ekran renginin mürekkep karşılığı. Gri tonlar yalnız siyahla basılır: ince çizgide renk kayması olmaz. */
export function toInk(c: string): Ink {
  const [r, g, b] = rgbOf(c);
  if (r === g && g === b) { if (r <= 12) return [0, 0, 0, 1]; ramp ??= Array.from({ length: 101 }, (_, i) => { const q = grid(from ??= bytes(FROM), 11, 3, [0, 0, 0, i / 100]); return (q[0] + q[1] + q[2]) / 3; }); if (r >= ramp[99]) { let k = 0; for (let i = 1; i < 100; i++) if (Math.abs(ramp[i] - r) < Math.abs(ramp[k] - r)) k = i; return [0, 0, 0, k / 100]; } }
  return grid(to ??= bytes(TO), 17, 4, [r / 255, g / 255, b / 255]).map(v => Math.round(v / 2.55) / 100) as unknown as Ink;
}
const book = new Map<string, Ink>(), keys = new Map<string, string>(), key = (k: Ink) => k.map(v => Math.round(v * 1000)).join();
const same = (a: Ink, b: Ink) => key(a) === key(b);
const put = (h: string, k: Ink) => { book.set(h, k); keys.set(key(k), h); return h; };
/** Baskı renginin belgedeki adı. Aynı görünen iki ayrı karışım birer adım farklı ekran rengi alır. */
export function inkHex(q: Ink): string {
  const k = q.map(v => Math.round(Math.max(0, Math.min(1, v)) * 1000) / 1000) as unknown as Ink, old = keys.get(key(k)); if (old) return old; const [r, g, b] = inkRgb(k), first = hx(r, g, b); if (!book.has(first)) return put(first, k);
  for (let n = 1; n < 256; n++) for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (let l = -n; l <= n; l++) { if (Math.max(Math.abs(i), Math.abs(j), Math.abs(l)) !== n) continue; const x = r + i, y = g + j, z = b + l; if (Math.min(x, y, z) < 0 || Math.max(x, y, z) > 255) continue; const h = hx(x, y, z); if (!book.has(h)) return put(h, k); } return first;
}
put('#ffffff', [0, 0, 0, 0]); put('#000000', [0, 0, 0, 1]);
/** Belgedeki rengin mürekkebi: bilinen karışım ya da en yakın çeviri. */
export const inkOf = (c: string): Ink => book.get(c) ?? toInk(c);
export const isInk = (c: string) => book.has(c);
/** Rengi basılabilir karşılığına çeker. */
export const snapInk = (c: string) => book.has(c) ? c : inkHex(toInk(c));
export const inkText = (k: Ink) => `C ${pc(k[0])}  M ${pc(k[1])}  Y ${pc(k[2])}  K ${pc(k[3])}`;
const pc = (v: number) => Math.round(v * 100);

// ---------- dosya ----------
const HEX = /#[0-9a-f]{6}(?=")/g;
/** Belge metninde geçen baskı renkleri. */
export function inksIn(texts: string[]): Record<string, Ink> { const o: Record<string, Ink> = {}; for (const t of texts) for (const m of t.match(HEX) ?? []) { const k = book.get(m); if (k) o[m] = k; } return o; }
/** Dosyadaki karışımları tanıtır. Adı başka karışıma verilmiş renk, belgede yeni adıyla değişir. */
export function learnInks(raw: string, l: Record<string, Ink>): string { const ren = new Map<string, string>(); for (const [h, k] of Object.entries(l)) { if (!/^#[0-9a-f]{6}$/.test(h) || !Array.isArray(k) || k.length !== 4 || !k.every(v => typeof v === 'number')) continue; const b = book.get(h); if (b && same(b, k)) continue; if (!b && !keys.has(key(k))) { put(h, k); continue; } ren.set(h, inkHex(k)); } return ren.size ? raw.replace(HEX, h => ren.get(h) ?? h) : raw; }

// ---------- belge ----------
/** Açık belgenin renk modu; renk seçici buna göre davranır. */
export const space = { cmyk: () => false };
/** Rengin arayüzde yazılışı. */
export const colourText = (c: string) => space.cmyk() ? inkText(inkOf(c)) : c.toUpperCase();
export const isCmyk = (d: Doc | undefined) => d?.mode === 'cmyk';
export function mapPaint(p: Paint | null, f: (c: string) => string): Paint | null { return !p ? p : p.k === 'solid' ? { ...p, c: f(p.c) } : { ...p, stops: p.stops.map(s => ({ ...s, c: f(s.c) })) }; }
export const mapItem = (e: Item, f: (c: string) => string): Item => e.t === 'group' ? { ...e, kids: e.kids.map(k => mapItem(k, f)) } : e.t === 'img' ? e : { ...e, fill: mapPaint(e.fill, f), stroke: mapPaint(e.stroke, f) };
/** Belgeyi öteki renk moduna geçirir. RGB'ye dönüşte ekran renkleri aynen kalır. */
export function setMode(d: Doc, cmyk: boolean): Doc {
  if (!cmyk) { const { mode: _, ...r } = d; return r; } const seen = new Map<string, string>(), f = (c: string) => { let q = seen.get(c); if (!q) seen.set(c, q = snapInk(c)); return q; };
  return { ...d, mode: 'cmyk', swatches: [...new Set(d.swatches.map(f))], boards: d.boards.map(b => b.color ? { ...b, color: f(b.color) } : b), layers: d.layers.map(l => ({ ...l, items: l.items.map(e => mapItem(e, f)) })) };
}
/** Görsel pikselleri (RGBA) → CMYK baytları. */
export function inkPixels(d: Uint8ClampedArray): Uint8Array {
  const n = d.length / 4, o = new Uint8Array(n * 4), T = to ??= bytes(TO), P = 255 / 16; let last = -1;
  for (let i = 0, q = 0; i < n; i++, q += 4) {
    const r = d[q], g = d[q + 1], b = d[q + 2], v = r << 16 | g << 8 | b; if (v === last) { o[q] = o[q - 4]; o[q + 1] = o[q - 3]; o[q + 2] = o[q - 2]; o[q + 3] = o[q - 1]; continue; } last = v;
    if (v === 0) { o[q + 3] = 255; continue; }
    const x = r / P, y = g / P, z = b / P, i0 = Math.min(15, x | 0), j0 = Math.min(15, y | 0), k0 = Math.min(15, z | 0), fx = x - i0, fy = y - j0, fz = z - k0, a = ((i0 * 17 + j0) * 17 + k0) * 4;
    for (let c = 0; c < 4; c++) { const s = a + c, l = (T[s] * (1 - fz) + T[s + 4] * fz) * (1 - fy) + (T[s + 68] * (1 - fz) + T[s + 72] * fz) * fy, h = (T[s + 1156] * (1 - fz) + T[s + 1160] * fz) * (1 - fy) + (T[s + 1224] * (1 - fz) + T[s + 1228] * fz) * fy; o[q + c] = l * (1 - fx) + h * fx + 0.5; }
  } return o;
}
