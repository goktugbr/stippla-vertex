// Metin düzeni ve yazı tipleri.
import type { Mat, Sub, Text } from './types';
import { Pen } from './shapes';
import { mul } from './geom';
import * as fontkitNs from '@pdf-lib/fontkit';
import { ttcFace } from './ttc';
import { desktop, fontData, fontList, type Face } from './platform';

export interface Line { s: string; x: number; y: number; w: number }
export interface Layout { lines: Line[]; x0: number; x1: number; h: number }
const ctx = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d')!;
export const css = (e: Text, px: number) => `${e.it ? 'italic ' : ''}${e.wt} ${px}px "${e.font.replace(/["\\]/g, '')}", Inter, "Segoe UI", sans-serif`;
const cache = new WeakMap<Text, Layout>(); let gen = 0; const gens = new WeakMap<Text, number>();
/** Yazı tipi sonradan yüklendiyse ölçüler yenilenir. */
export const fontsChanged = () => { gen++; };
export function measurer(e: Text) { const k = e.size / 100; if (!ctx) return (s: string) => s.length * e.size * 0.5; return (s: string) => { ctx.font = css(e, 100); (ctx as unknown as { letterSpacing: string }).letterSpacing = `${e.track / 10}px`; const w = ctx.measureText(s).width; return Math.max(0, w - (s ? e.track / 10 : 0)) * k; }; }
export function layout(e: Text): Layout {
  const old = cache.get(e); if (old && gens.get(e) === gen) return old; const W = measurer(e), out: string[] = [];
  for (const para of e.text.split('\n')) {
    if (!e.w) { out.push(para); continue; } let cur = '';
    for (const word of para.split(/(?<=[ \t-])/)) { if (cur && W((cur + word).trimEnd()) > e.w) { out.push(cur.trimEnd()); cur = ''; } cur += word; while (cur.length > 1 && W(cur.trimEnd()) > e.w) { let n = cur.length - 1; while (n > 1 && W(cur.slice(0, n)) > e.w) n--; out.push(cur.slice(0, n)); cur = cur.slice(n); } }
    out.push(cur);
  }
  let x0 = e.w ? 0 : Infinity, x1 = e.w ?? -Infinity; const lines = out.map((s, i) => { const w = W(s), x = (e.align === 'l' ? 0 : e.align === 'c' ? 0.5 : 1) * ((e.w ?? 0) - w); x0 = Math.min(x0, x); x1 = Math.max(x1, x + w); return { s, x, y: i * e.size * e.lead, w }; });
  if (x1 - x0 < 1) x1 = x0 + 1; const r = { lines, x0, x1, h: (out.length - 1) * e.size * e.lead + e.size * 1.2 }; cache.set(e, r); gens.set(e, gen); return r;
}

// ---------- yazı tipi dosyaları (dışa aktarma ve yola çevirme) ----------
export interface FkGlyph { id: number; codePoints: number[]; advanceWidth: number; path: { commands: { command: string; args: number[] }[] } }
export interface FkRun { glyphs: FkGlyph[]; positions: { xAdvance: number; yAdvance: number; xOffset: number; yOffset: number }[] }
export interface FkFont { unitsPerEm: number; layout(s: string, features?: Record<string, boolean>): FkRun; variationAxes: Record<string, unknown>; getVariation(s: Record<string, number>): FkFont; fonts?: FkFont[]; postscriptName: string; hasGlyphForCodePoint(c: number): boolean }
export const fontkit = ((fontkitNs as unknown as { default?: unknown }).default ?? fontkitNs) as { create(d: Uint8Array, ps?: string): FkFont };
export interface Loaded { data: Uint8Array; fk: FkFont; embed: boolean }
let faces: Face[] | null = null;
export const fonts = async (): Promise<Face[]> => faces ??= [...await fontList().catch((): Face[] => []), ...['400', '600'].map(w => ({ id: 'inter' + w, family: 'Inter', weight: +w, italic: false, index: 0, post: '' }))];
const files = new Map<string, Promise<Loaded>>();
/** Metnin yazı tipi dosyası; bulunamazsa Inter. */
export async function fontFor(e: Text): Promise<Loaded> {
  const l = await fonts(), fam = l.filter(f => f.family === e.font), pool = fam.length ? fam : l.filter(f => f.family === 'Inter');
  const f = pool.reduce((a, b) => { const c = (x: Face) => Math.abs(x.weight - e.wt) + (x.italic !== e.it ? 1000 : 0); return c(b) < c(a) ? b : a; }), key = f.id + ':' + e.wt; let p = files.get(key);
  if (!p) files.set(key, p = (async () => {
    let data: Uint8Array = f.id.startsWith('inter') || !desktop ? new Uint8Array(await (await fetch(f.weight >= 500 ? 'Inter_600SemiBold.ttf' : 'Inter_400Regular.ttf')).arrayBuffer()) : await fontData(f.id);
    let fk = fontkit.create(data), embed = true; if (fk.fonts) { const i = fk.fonts[f.index] ? f.index : 0; fk = fk.fonts[i]; embed = false; if (!('CFF ' in fk)) try { data = ttcFace(data, i); embed = true; } catch { /* çizime çevrilir */ } }
    if (Object.keys(fk.variationAxes ?? {}).length) { embed = false; if ('wght' in fk.variationAxes) try { fk = fk.getVariation({ wght: e.wt }); } catch { /* varsayılan kesim */ } } return { data, fk, embed };
  })()); return p;
}
/** Metni eğrilere çevirir (belge koordinatında). */
export async function outlines(e: Text): Promise<Sub[]> {
  const { fk } = await fontFor(e), k = e.size / fk.unitsPerEm, tr = e.track / 1000 * e.size, out: Sub[] = [];
  for (const l of layout(e).lines) {
    if (!l.s) continue; const run = fk.layout(l.s); let adv = 0; run.positions.forEach(p => adv += p.xAdvance * k + tr); adv -= tr; let x = e.align === 'l' ? l.x : e.align === 'c' ? l.x + (l.w - adv) / 2 : l.x + l.w - adv;
    run.glyphs.forEach((g, i) => { const p = run.positions[i], M: Mat = mul(e.m, [k, 0, 0, -k, x + p.xOffset * k, l.y - p.yOffset * k]), pen = new Pen(); for (const { command: c, args: a } of g.path.commands) { if (c === 'moveTo') pen.move(a[0], a[1]); else if (c === 'lineTo') pen.line(a[0], a[1]); else if (c === 'quadraticCurveTo') pen.quad(a[0], a[1], a[2], a[3]); else if (c === 'bezierCurveTo') pen.curve(a[0], a[1], a[2], a[3], a[4], a[5]); else pen.close(); } pen.close(); out.push(...pen.done(M)); x += p.xAdvance * k + tr; });
  } return out;
}
