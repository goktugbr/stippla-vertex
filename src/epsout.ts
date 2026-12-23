// EPS yazma: tek yüzey, düz çizim. PostScript saydamlık bilmez; saydam yerler altındakiyle birlikte görsele çevrilir.
import { zlibSync } from 'fflate';
import type { Asset, Board, Box, Doc, Item, Layer, Mat, Paint, Path, Style, Sub } from './types';
import { cross, cub, grow, hits, mul, ok, segs, straight, unite } from './geom';
import { mkGroup, mkPath, strokeParts, STYLE, vbox } from './items';
import { outlines } from './text';
import { raster } from './paint';
import { inkHex, inkOf, inkPixels, type Ink } from './ink';

const f = (v: number) => String(+v.toFixed(4) || 0), fs = (l: readonly number[]) => l.map(f).join(' '), mt = (m: Mat) => `[${m.map(v => +v.toFixed(6) || 0).join(' ')}]`;
const path = (l: Sub[]) => l.map(s => { if (!s.p.length) return ''; const o = [`${fs([s.p[0], s.p[1]])} m`]; for (let i = 0; i < segs(s); i++) { const c = cub(s, i); o.push(straight(c) ? `${fs(c[3])} l` : `${fs([...c[1], ...c[2], ...c[3]])} c`); } if (s.c) o.push('h'); return o.join('\n'); }).join('\n');
function a85(d: Uint8Array): string { const o: string[] = []; let l = ''; const put = (s: string) => { l += s; if (l.length >= 76) { o.push(l); l = ''; } }; for (let i = 0; i < d.length; i += 4) { const n = Math.min(4, d.length - i); let v = 0; for (let k = 0; k < 4; k++) v = v * 256 + (k < n ? d[i + k] : 0); if (!v && n === 4) { put('z'); continue; } const c: string[] = []; for (let k = 0; k < 5; k++) { c.unshift(String.fromCharCode(v % 85 + 33)); v = Math.floor(v / 85); } put(c.slice(0, n + 1).join('')); } o.push(l + '~>'); return o.map(s => s.startsWith('%') ? ' ' + s : s).join('\n'); }
const clear = (p: Paint | null) => !!p && p.k !== 'solid' && p.stops.some(s => s.a < 0.999);
/** Öğenin kendisi saydam mı (çocukları hariç). */
const own = (e: Item) => e.o < 0.999 || e.blend !== 'normal' || ((e.t === 'path' || e.t === 'text') && (clear(e.fill) || clear(e.stroke)));

export interface EpsOpts { title?: string; cmyk?: boolean; dpi?: number }
export async function toEps(doc: Doc, b: Pick<Board, 'x' | 'y' | 'w' | 'h' | 'color'>, assets: Map<string, Asset>, o: EpsOpts = {}): Promise<Uint8Array> {
  const cmyk = o.cmyk ?? doc.mode === 'cmyk', area: Box = [b.x, b.y, b.x + b.w, b.y + b.h], out: string[] = [], bm = new Map<string, ImageBitmap>(), solidPic = new Map<string, boolean>();
  for (const [id, a] of assets) try { bm.set(id, await createImageBitmap(new Blob([a.data as BlobPart], { type: a.mime }))); } catch { /* bozuk görsel atlanır */ } const img = (id: string) => bm.get(id) ?? null;
  const rgb = (c: string) => { const v = parseInt(c.slice(1), 16); return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255]; }, col = (c: string) => `${fs(cmyk ? inkOf(c) : rgb(c))} k`;
  const shade = (p: Exclude<Paint, { k: 'solid' }>) => { const s = p.stops.slice().sort((x, y) => x.o - y.o), v = (c: string) => `[${fs(cmyk ? inkOf(c) : rgb(c))}]`; if (s[0].o > 0) s.unshift({ ...s[0], o: 0 }); if (s[s.length - 1].o < 1) s.push({ ...s[s.length - 1], o: 1 }); const fn = s.slice(1).map((q, i) => `<</FunctionType 2/Domain[0 1]/C0 ${v(s[i].c)}/C1 ${v(q.c)}/N 1>>`); return `<</ShadingType ${p.k === 'lin' ? 2 : 3}/ColorSpace/Device${cmyk ? 'CMYK' : 'RGB'}/Coords[${p.k === 'lin' ? '0 0 1 0' : '0 0 0 0 0 1'}]/Extend[true true]/Function ${fn.length === 1 ? fn[0] : `<</FunctionType 3/Domain[0 1]/Functions[${fn.join('\n')}]/Bounds[${fs(s.slice(1, -1).map(q => q.o))}]/Encode[${fn.map(() => '0 1').join(' ')}]>>`}>>`; };
  const pen = (e: Style) => `${f(e.sw)} w ${{ butt: 0, round: 1, square: 2 }[e.cap]} J ${{ miter: 0, round: 1, bevel: 2 }[e.join]} j ${f(Math.max(1, e.miter))} M [${fs(e.dash)}] 0 d`;
  /** Resmi yazar. m: birim kareden (y aşağı) belgeye. */
  const picture = (w: number, h: number, px: Uint8ClampedArray, m: Mat) => { let d: Uint8Array; if (cmyk) d = inkPixels(px); else { d = new Uint8Array(w * h * 3); for (let i = 0, k = 0; k < d.length; i += 4) { d[k++] = px[i]; d[k++] = px[i + 1]; d[k++] = px[i + 2]; } } out.push('q', `${mt(m)} concat`, `/Device${cmyk ? 'CMYK' : 'RGB'} setcolorspace`, `<</ImageType 1/Width ${w}/Height ${h}/BitsPerComponent 8/Decode[${cmyk ? '0 1 0 1 0 1 0 1' : '0 1 0 1 0 1'}]/ImageMatrix[${w} 0 0 ${h} 0 0]/DataSource currentfile/ASCII85Decode filter/FlateDecode filter>> image`, a85(zlibSync(d, { level: 6 })), 'Q'); };
  const layer = (items: Item[]): Layer => ({ id: '', name: '', color: '', visible: true, locked: false, items });
  const pixels = (c: HTMLCanvasElement | ImageBitmap) => { const k = document.createElement('canvas'); k.width = c.width; k.height = c.height; const g = k.getContext('2d', { willReadFrequently: true })!; g.drawImage(c, 0, 0); const d = g.getImageData(0, 0, k.width, k.height).data; k.width = 0; return d; };
  const opaque = (id: string) => { let r = solidPic.get(id); if (r === undefined) { r = true; if (assets.get(id)?.mime !== 'image/jpeg') { const c = bm.get(id); if (c) { const d = pixels(c); for (let i = 3; i < d.length; i += 4) if (d[i] < 255) { r = false; break; } } } solidPic.set(id, r); } return r; };
  const see = (e: Item): boolean => own(e) || (e.t === 'img' && !opaque(e.asset)), deepSee = (e: Item): boolean => see(e) || (e.t === 'group' && e.kids.some(k => !k.hide && deepSee(k)));

  const drawPath = (e: Path) => {
    const sp = strokeParts(e), S = e.stroke && e.sw > 0 ? e.stroke : null, eo = e.rule === 'evenodd';
    if (e.fill) { if (e.fill.k === 'solid') out.push(col(e.fill.c), path(e.subs), eo ? 'f*' : 'f'); else out.push('q', path(e.subs), eo ? 'W*' : 'W', `${mt(e.fill.m)} concat`, `${shade(e.fill)} shfill`, 'Q'); }
    if (S) { const paint = (ops: string[], line: boolean) => { if (S.k === 'solid') out.push(col(S.c), ...ops, line ? 'S' : 'f'); else out.push('q', ...ops, line ? 'strokepath W' : 'W', `${mt(S.m)} concat`, `${shade(S)} shfill`, 'Q'); }; paint([pen(e), path(sp.subs)], true); for (const h of sp.heads) paint([...(h.fill ? [] : [pen({ ...e, dash: [] })]), path(h.subs)], !h.fill); }
  };
  const drawItem = async (e: Item): Promise<void> => {
    if (e.hide || !hits(vbox(e), area)) return; if (e.t === 'path') drawPath(e); else if (e.t === 'text') { if (e.text.trim()) drawPath({ ...mkPath(await outlines(e), { ...STYLE, ...e }), a0: 'none', a1: 'none' }); }
    else if (e.t === 'img') { const c = bm.get(e.asset); if (c) picture(c.width, c.height, pixels(c), mul(e.m, [e.w, 0, 0, e.h, 0, 0])); } else await clipped(e, async l => { for (const k of l) await drawItem(k); });
  };
  const clipped = async (g: Extract<Item, { t: 'group' }>, run: (l: Item[]) => Promise<void>) => { if (!g.clip) { await run(g.kids); return; } const k = g.kids[0]; if (!k) return; const c = k.t === 'path' ? k.subs : k.t === 'text' ? await outlines(k) : null; if (!c) return; out.push('q', path(c.map(s => ({ c: true, p: s.p }))), k.t === 'path' && k.rule === 'evenodd' ? 'W*' : 'W'); await run(g.kids.slice(1)); out.push('Q'); if ((k.t === 'path' || k.t === 'text') && (k.fill || k.stroke)) await run([k]); };
  /** Şimdiye kadar çizilenler; saydam yer altındakiyle birlikte buradan görsele dönüşür. */
  const below: Item[] = [], boxes: Box[] = []; const back = b.color ?? '#ffffff';
  const blended = (e: Item): Item | null => { if (e.t !== 'path' || e.blend !== 'normal' || e.o >= 0.999 || clear(e.fill) || clear(e.stroke) || (e.fill && e.stroke) || back !== '#ffffff') return null; const bx = vbox(e); if (boxes.some(q => hits(q, bx))) return null; const mix = (c: string) => { if (cmyk) return inkHex(inkOf(c).map(v => v * e.o) as unknown as Ink); return '#' + rgb(c).map(v => Math.round((1 - (1 - v) * e.o) * 255).toString(16).padStart(2, '0')).join(''); }, p = (q: Paint | null): Paint | null => !q ? q : q.k === 'solid' ? { ...q, c: mix(q.c) } : { ...q, stops: q.stops.map(s => ({ ...s, c: mix(s.c) })) }; return { ...e, o: 1, fill: p(e.fill), stroke: p(e.stroke) }; };
  const flat = async (l: Item[], wrap: (e: Item) => Item) => {
    let run: Box | null = null; const flush = () => { if (!run) return; const r = cross(run, area); run = null; if (!ok(r) || r[2] - r[0] < 0.01 || r[3] - r[1] < 0.01) return; const z = Math.min((o.dpi ?? 300) / 72, 9000 / (r[2] - r[0]), 9000 / (r[3] - r[1])), c = raster([layer(below)], r, z, img, back); picture(c.width, c.height, pixels(c), [r[2] - r[0], 0, 0, r[3] - r[1], r[0], r[1]]); c.width = 0; };
    for (const e of l) {
      if (e.hide || !hits(vbox(e), area)) continue; const add = () => { const w = wrap(e); below.push(w); boxes.push(vbox(w)); };
      if (see(e)) { const v = run ? null : blended(e); if (v) { await drawItem(v); add(); continue; } const x = grow(vbox(e), 0.5); if (run && !hits(run, x)) flush(); add(); run = run ? unite(run, x) : x; continue; } flush();
      if (e.t === 'group' && deepSee(e)) { await clipped(e, k => flat(k, q => wrap(e.clip && q !== e.kids[0] ? mkGroup([{ ...e.kids[0], ...((e.kids[0].t === 'path' || e.kids[0].t === 'text') && { fill: null, stroke: null }) } as Item, q], true) : q))); continue; } await drawItem(e); add();
    } flush();
  };
  if (b.color) out.push(col(b.color), `${fs([b.x, b.y])} m ${fs([b.x + b.w, b.y])} l ${fs([b.x + b.w, b.y + b.h])} l ${fs([b.x, b.y + b.h])} l h f`);
  for (const l of doc.layers) if (l.visible) await flat(l.items, e => e); for (const x of bm.values()) x.close();
  const esc = (s: string) => s.replace(/[^\x20-\x7e]/g, '?').replace(/[()\\]/g, '\\$&'), head = `%!PS-Adobe-3.0 EPSF-3.0
%%BoundingBox: 0 0 ${Math.ceil(b.w)} ${Math.ceil(b.h)}
%%HiResBoundingBox: 0 0 ${f(b.w)} ${f(b.h)}
%%Creator: Stippla Vertex
%%Title: (${esc(o.title ?? '')})
%%LanguageLevel: 3
%%DocumentProcessColors: ${cmyk ? 'Cyan Magenta Yellow Black' : 'Red Green Blue'}
%%DocumentData: Clean7Bit
%%Pages: 1
%%EndComments
%%BeginProlog
/VertexDict 40 dict def VertexDict begin
/m{moveto}bind def/l{lineto}bind def/c{curveto}bind def/h{closepath}bind def/f{fill}bind def/f*{eofill}bind def/S{stroke}bind def
/q{gsave}bind def/Q{grestore}bind def/W{clip newpath}bind def/W*{eoclip newpath}bind def
/w{setlinewidth}bind def/J{setlinecap}bind def/j{setlinejoin}bind def/M{setmiterlimit}bind def/d{setdash}bind def/k{${cmyk ? 'setcmykcolor' : 'setrgbcolor'}}bind def
end
%%EndProlog
%%Page: 1 1
VertexDict begin gsave
[1 0 0 -1 ${f(-b.x)} ${f(b.y + b.h)}] concat
${fs([b.x, b.y, b.w, b.h])} rectclip
`; return new TextEncoder().encode(head + out.join('\n') + '\ngrestore end\nshowpage\n%%Trailer\n%%EOF\n');
}
