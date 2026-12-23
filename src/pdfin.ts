// PDF ve PDF içeren AI dosyalarını düzenlenebilir nesnelere çevirir: pdf.js'in çizim komutlarını çalıştırır.
import * as pdfjs from 'pdfjs-dist';
import worker from '../node_modules/.stippla/pdf.worker.mjs?url';
import { inkHex, inkRgb } from './ink';
import type { Asset, Blend, Board, Box, Item, Mat, Paint, Path, Pt, Stop, Style, Sub, Text } from './types';
import { uid } from './types';
import { ap, boxM, cross, hits, ID, inv, mapSub, moveM, mul, ok, poly, scaleOf, subsBox } from './geom';
import { base, clone, leaves, mkGroup, mkPath, solid, STYLE, styleOf, vbox, vboxOf, xf } from './items';
import { Pen } from './shapes';
import { layout } from './text';

const { OPS } = pdfjs, OPN: string[] = []; for (const [k, v] of Object.entries(OPS)) OPN[v as number] = k;
export type Pdf = pdfjs.PDFDocumentProxy;
export const isPdf = (d: Uint8Array) => { const s = String.fromCharCode(...d.subarray(0, 1024)); return s.includes('%PDF-'); };
/** Çalışan kendi adresine göre arar: tam adres gerekir. */
const at = (k: string) => new URL(`pdfjs/${k}/`, document.baseURI).href;
/** src: denemeler, yamasız çalışanla karşılaştırmak için başka adres verir. */
export const openPdf = (d: Uint8Array, src = worker): Promise<Pdf> => { pdfjs.GlobalWorkerOptions.workerSrc = src; return pdfjs.getDocument({ data: d.slice(), fontExtraProperties: true, disableFontFace: true, isOffscreenCanvasSupported: false, isImageDecoderSupported: false, cMapUrl: at('cmaps'), cMapPacked: true, standardFontDataUrl: at('standard_fonts'), wasmUrl: at('wasm'), iccUrl: at('iccs') }).promise; };
export async function hasText(d: Pdf) { for (let i = 1; i <= Math.min(5, d.numPages); i++) if ((await (await d.getPage(i)).getTextContent()).items.some(x => 'str' in x && x.str.trim())) return true; return false; }

interface Font { loadedName: string; name: string; fontMatrix?: number[]; isType3Font?: boolean; vertical?: boolean; bold?: boolean; black?: boolean; italic?: boolean; charProcOperatorList?: { get(id: string): OpList } & Record<string, OpList> }
interface Glyph { isInFont?: boolean; fontChar: string; unicode: string; width: number; isSpace: boolean; accent?: { fontChar: string; offset: { x: number; y: number } }; vmetric?: number[]; operatorListId?: string }
interface OpList { fnArray: number[]; argsArray: unknown[][] }
type Fill = { p: Paint | null; mesh?: { ir: unknown[]; m: Mat }; tile?: { args: unknown[]; m: Mat } };
interface Soft { k: 'lum' | 'alpha'; items: Item[] }
interface GS { m: Mat; fill: Fill; stroke: Fill; fa: number; sa: number; lw: number; cap: Style['cap']; join: Style['join']; miter: number; dash: number[]; blend: Blend; soft: Soft | null; clips: Path[]; font: Font | null; fs: number; fd: 1 | -1; cs: number; ws: number; hs: number; lead: number; rise: number; mode: number; tm: Mat; x: number; y: number; lx: number; ly: number }
type Leaf = { item: Item; clips: Path[] };
interface Box_ { out: Leaf[]; base: Mat }
export interface PdfIn { boards: Pick<Board, 'w' | 'h'>[]; layers: { name: string; items: Item[]; hide?: boolean }[]; lossy: boolean; cmyk: boolean }

/** Bir belgede geçen baskı ve ekran renkleri: çoğunluk belgenin modunu belirler. */
const seen = { ink: 0, rgb: 0 };
/** "#rrggbb" ya da özgün mürekkep oranlarıyla "#rrggbb|c,m,y,k". */
const hex = (v: unknown): string | null => { if (typeof v === 'string') { if (v[7] === '|') { seen.ink++; return inkHex(v.slice(8).split(',').map(Number) as unknown as Parameters<typeof inkRgb>[0]); } if (!/^#[0-9a-f]{6}$/i.test(v)) return null; if (v[1] !== v[3] || v[2] !== v[4] || v[3] !== v[5] || v[4] !== v[6]) seen.rgb++; return v.toLowerCase(); } const a = v as ArrayLike<number>; return a && a.length >= 3 ? '#' + [a[0], a[1], a[2]].map(x => Math.round(x).toString(16).padStart(2, '0')).join('') : null; };
const lum = (c: string) => { const n = parseInt(c.slice(1), 16); return (0.3 * (n >> 16 & 255) + 0.59 * (n >> 8 & 255) + 0.11 * (n & 255)) / 255; };
const isRect = (p: Path): Box | null => { if (p.subs.length !== 1) return null; const s = p.subs[0], n = s.p.length / 6; if (n < 4 || n > 5) return null; const b = subsBox(p.subs); for (let i = 0; i < n; i++) { const [x, y, a, c, d, e] = s.p.slice(i * 6, i * 6 + 6); if (Math.abs(a - x) + Math.abs(c - y) + Math.abs(d - x) + Math.abs(e - y) > 1e-3) return null; if (Math.min(Math.abs(x - b[0]), Math.abs(x - b[2])) > 1e-2 || Math.min(Math.abs(y - b[1]), Math.abs(y - b[3])) > 1e-2) return null; } return b; };
const holds = (a: Box, b: Box, e = 0.05) => a[0] <= b[0] + e && a[1] <= b[1] + e && a[2] >= b[2] - e && a[3] >= b[3] - e;
/** Geçişin o noktasındaki renk ve saydamlık. */
const stopAt = (l: Stop[], o: number): Stop => { const j = l.findIndex(s => s.o >= o), b = l[j < 0 ? l.length - 1 : j], a = l[Math.max(0, (j < 0 ? l.length : j) - 1)], k = b.o > a.o ? Math.max(0, Math.min(1, (o - a.o) / (b.o - a.o))) : 1, A = parseInt(a.c.slice(1), 16), B = parseInt(b.c.slice(1), 16), mix = (n: number) => Math.round((A >> n & 255) + ((B >> n & 255) - (A >> n & 255)) * k); return { o, c: '#' + (mix(16) << 16 | mix(8) << 8 | mix(0)).toString(16).padStart(6, '0'), a: a.a + (b.a - a.a) * k }; };
const NOPE: Style = { ...STYLE, fill: null, stroke: null };
/** Kırpmaları iç içe gruplara toplar; kırpmayan dikdörtgenleri atar. */
function fold(l: Leaf[]): Item[] {
  const eff = l.map(({ item, clips }) => ({ item, clips: clips.filter(c => { const r = isRect(c); return !(r && holds(r, vbox(item), 0.6)); }) }));
  const go = (a: typeof eff, d: number): Item[] => { const o: Item[] = []; for (let i = 0; i < a.length;) { const c = a[i].clips[d]; if (!c) { o.push(a[i++].item); continue; } let j = i; while (j < a.length && a[j].clips[d] === c) j++; o.push(mkGroup([{ ...c, id: uid() }, ...go(a.slice(i, j), d + 1)], true)); i = j; } return o; }; return go(eff, 0);
}
const family = (n: string) => { let s = n.replace(/^[A-Z]{6}\+/, '').replace(/[,-].*$/, '').replace(/(PS)?MT$/, '').replace(/PS$/, ''); s = ({ TimesNewRoman: 'Times New Roman', CourierNew: 'Courier New', Helvetica: 'Arial', SegoeUI: 'Segoe UI' } as Record<string, string>)[s] ?? s.replace(/([a-z])([A-Z])/g, '$1 $2'); return s || 'Inter'; };
const weight = (n: string, f: Font) => /thin|hairline/i.test(n) ? 100 : /extra-?light|ultra-?light/i.test(n) ? 200 : /light/i.test(n) ? 300 : /medium/i.test(n) ? 500 : /semi-?bold|demi/i.test(n) ? 600 : /extra-?bold|ultra-?bold/i.test(n) ? 800 : /black|heavy/i.test(n) || f.black ? 900 : /bold/i.test(n) || f.bold ? 700 : 400;

async function png(w: number, h: number, rgba: Uint8ClampedArray, solidPic: boolean): Promise<Asset> { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d')!.putImageData(new ImageData(rgba as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0); const mime = solidPic && w * h > 1.5e6 ? 'image/jpeg' : 'image/png', b = await new Promise<Blob | null>(k => c.toBlob(k, mime, 0.95)); c.width = 0; if (!b) throw new Error('image'); return { mime, data: new Uint8Array(await b.arrayBuffer()) }; }

class Run {
  lossy = false; private g!: GS; private stack: GS[] = []; private cur!: Box_; private groups: { box: Box_; g: GS; pass: boolean; group: { smask?: { subtype: string } | null } }[] = []; private temp: Soft | null = null; private clipNext = 0; private oc: { from: number; name: string | null; vis: boolean; box: Box_ }[] = []; private tclip: Sub[] = []; private glyph = new Map<string, Sub[]>(); private img = new Map<string, Promise<{ id: string; w: number; h: number } | null>>(); private depth = 0; private lastText: { path: Path; clips: Path[]; key: string } | null = null; private n = 0; private hid = 0;
  named = new Map<Item, { name: string; vis: boolean }>();
  constructor(private page: pdfjs.PDFPageProxy, private assets: Map<string, Asset>, private text: boolean, private occ: { isVisible(p: unknown): boolean; getGroup(id: string): { name?: string } | null } | null, private area: Box) { }
  private obj(id: string): Promise<unknown> { const s = id.startsWith('g_') ? this.page.commonObjs : this.page.objs; return s.has(id) ? Promise.resolve(s.get(id)) : new Promise((k, no) => { const x = setTimeout(() => no(new Error('pdf object ' + id)), 20000); s.get(id, (v: unknown) => { clearTimeout(x); k(v); }); }); }
  private init(m: Mat): GS { return { m, fill: { p: solid('#000000') }, stroke: { p: solid('#000000') }, fa: 1, sa: 1, lw: 1, cap: 'butt', join: 'miter', miter: 10, dash: [], blend: 'normal', soft: null, clips: [], font: null, fs: 0, fd: 1, cs: 0, ws: 0, hs: 1, lead: 0, rise: 0, mode: 0, tm: ID, x: 0, y: 0, lx: 0, ly: 0 }; }
  async main(l: OpList, m: Mat): Promise<Item[]> { this.g = this.init(m); this.cur = { out: [], base: m }; await this.ops(l); while (this.groups.length) this.endGroup(); return fold(this.cur.out); }
  /** Başka bir komut listesini ayrı kapta çalıştırır (desen ve Type 3 harfleri). */
  private async nested(l: OpList, m: Mat, fill?: Fill): Promise<Item[]> { if (this.depth > 6) return []; const k = { g: this.g, stack: this.stack, cur: this.cur, groups: this.groups, oc: this.oc, last: this.lastText, hid: this.hid }; this.g = this.init(m); if (fill) { this.g.fill = this.g.stroke = fill; this.g.fa = 1; } this.stack = []; this.cur = { out: [], base: m }; this.groups = []; this.oc = []; this.lastText = null; this.hid = 0; this.depth++; try { await this.ops(l); while (this.groups.length) this.endGroup(); return fold(this.cur.out); } finally { this.g = k.g; this.stack = k.stack; this.cur = k.cur; this.groups = k.groups; this.oc = k.oc; this.lastText = k.last; this.hid = k.hid; this.depth--; } }

  // ---------- çıktı ----------
  private put(item: Item) { if (this.hid) item = { ...item, hide: true }; this.cur.out.push({ item, clips: this.g.clips }); }
  private style(): Style { const g = this.g, k = scaleOf(g.m); return { ...STYLE, fill: g.fill.p, stroke: g.stroke.p, sw: g.lw * k || 0.25, cap: g.cap, join: g.join, miter: g.miter, dash: g.dash.map(d => d * k) }; }
  /** Saydamlık maskesi: tek geçişse geçişin duraklarına, düz renkse opaklığa işlenir. */
  private soft(p: Paint | null, sf: Soft | null): { p: Paint | null; a: number; ok: boolean } {
    if (!sf || !p) return { p, a: 1, ok: true }; const l = leaves(sf.items); if (!l.length) return { p, a: sf.k === 'lum' ? 0 : 1, ok: true }; const e = l[l.length - 1]; if (e.t !== 'path' || !e.fill) return { p, a: 1, ok: false }; const f = e.fill, val = (c: string, a: number) => sf.k === 'lum' ? lum(c) * a : a;
    if (f.k === 'solid') return { p, a: val(f.c, e.o), ok: l.length === 1 }; const A = f.stops.map(s => ({ o: s.o, a: val(s.c, s.a) * e.o })), at = (o: number) => { let i = 0; while (i < A.length - 1 && A[i + 1].o < o) i++; const a = A[i], b = A[Math.min(i + 1, A.length - 1)]; return b.o > a.o ? a.a + (b.a - a.a) * Math.max(0, Math.min(1, (o - a.o) / (b.o - a.o))) : a.a; };
    if (p.k === 'solid') return { p: { k: f.k, m: f.m, stops: A.map(s => ({ o: s.o, c: p.c, a: s.a })) }, a: 1, ok: true };
    if (p.stops.every(s => s.c === p.stops[0].c && s.a === p.stops[0].a)) return { p: { k: f.k, m: f.m, stops: A.map(s => ({ ...p.stops[0], o: s.o, a: s.a * p.stops[0].a })) }, a: 1, ok: true };
    if (p.k === f.k && p.m.every((v, i) => Math.abs(v - f.m[i]) < 0.05 * (1 + Math.abs(v) * 0.01))) { const os = [...new Set([...p.stops, ...A].map(s => +s.o.toFixed(4)))].sort((a, b) => a - b); return { p: { ...p, stops: os.map(o => { const s = stopAt(p.stops, o); return { ...s, a: s.a * at(o) }; }) }, a: 1, ok: true }; } return { p, a: 1, ok: false };
  }
  private paint(subs: Sub[], fill: boolean, stroke: boolean, rule: Path['rule'], name?: string): Path | null {
    const g = this.g, s = this.style(), F = this.soft(fill ? s.fill : null, g.soft), S = this.soft(stroke ? s.stroke : null, g.soft); if (!F.ok || !S.ok) this.lossy = true; const fa = g.fa * F.a, sa = g.sa * S.a, x = { blend: g.blend, ...(name && { name }) };
    if (fill && g.fill.mesh) { this.tiles.push(this.mesh(subs, rule, g.fill.mesh, x)); fill = false; } if (fill && g.fill.tile) { this.tiles.push(this.tile(subs, rule, g.fill, x)); fill = false; } if (stroke && g.stroke.tile && !s.stroke) { s.stroke = solid('#808085'); S.p = s.stroke; this.lossy = true; }
    const f = fill && F.p && fa > 0 ? F.p : null, k = stroke && S.p && sa > 0 ? S.p : null; if (!subs.length || (!f && !k)) return null;
    if (f && k && Math.abs(fa - sa) > 0.004) { this.put({ ...mkPath(subs, { ...s, fill: f, stroke: null }, rule), ...x, o: fa }); const p = { ...mkPath(subs, { ...s, fill: null, stroke: k }, rule), ...x, o: sa }; this.put(p); return p; }
    const p = { ...mkPath(subs, { ...s, fill: f, stroke: k }, rule), ...x, o: f ? fa : sa }; this.put(p); return p;
  }
  private tiles: Promise<void>[] = [];
  private async tile(subs: Sub[], rule: Path['rule'], fl: Fill, x: { blend: Blend }): Promise<void> {
    const [, color, list, pm, , xs, ys, pt] = fl.tile!.args as [string, unknown, OpList, Mat | null, Box, number, number, number], M = mul(fl.tile!.m, (pm ?? ID)), g = this.g, clip = { ...mkPath(subs, NOPE, rule) }, area = cross(subsBox(subs), g.clips.reduce((b, c) => cross(b, subsBox(c.subs)), this.area)); if (!ok(area) || !xs || !ys) return; const mark = { item: clip as Item, clips: g.clips }, out = this.cur.out; out.push(mark); const a0 = g.fa; await null; // önce bu yolun çizgisi eklensin
    const kids = await this.nested(list, M, pt === 2 ? { p: solid(hex(color) ?? '#000000') } : undefined), i = out.indexOf(mark), done = (r: Item[]) => { out.splice(i, 1, ...r.map(item => ({ item: { ...item, blend: x.blend }, clips: mark.clips }))); }; if (!kids.length) { done([]); return; }
    const kb = boxM(inv(M), vboxOf(kids)), r = boxM(inv(M), area), sx = Math.abs(xs), sy = Math.abs(ys), i0 = Math.ceil((r[0] - kb[2]) / sx), i1 = Math.floor((r[2] - kb[0]) / sx), j0 = Math.ceil((r[1] - kb[3]) / sy), j1 = Math.floor((r[3] - kb[1]) / sy), n = (i1 - i0 + 1) * (j1 - j0 + 1);
    if (n * leaves(kids).length > 6000) { this.lossy = true; const k = leaves(kids).find((e): e is Path => e.t === 'path'), p = k?.fill ?? k?.stroke; done([{ ...clip, fill: p?.k === 'solid' ? p : solid('#808085'), o: 0.5 }]); return; }
    const all: Item[] = []; for (let v = j0; v <= j1; v++) for (let u = i0; u <= i1; u++) { const a = ap(M, u * sx, v * sy), d: Pt = [a[0] - M[4], a[1] - M[5]]; for (const k of kids) { const c = xf(clone(k), moveM(...d)); if (hits(vbox(c), area)) all.push(c); } } done(all.length ? [{ ...mkGroup([clip, ...all], true), o: a0 }] : []);
  }
  private async settle() { if (this.tiles.length) { const l = this.tiles; this.tiles = []; await Promise.all(l); } }
  private endGroup() {
    const t = this.groups.pop(); if (!t) return; const kids = fold(this.cur.out); this.cur = t.box; this.g = t.g; const g = t.g; if (t.group.smask) { this.temp = { k: t.group.smask.subtype === 'Luminosity' ? 'lum' : 'alpha', items: kids }; return; } if (!kids.length) return;
    let o = g.fa, bad = false; let items = kids; if (g.soft) { items = kids.map(k => { if (k.t !== 'path' || kids.length > 4) { bad = true; return k; } const f = this.soft(k.fill, g.soft), s = this.soft(k.stroke, g.soft); if (!f.ok || !s.ok) bad = true; if (f.a < 1) o *= f.a; return { ...k, fill: f.p, stroke: s.p }; }); if (bad) this.lossy = true; }
    if (o <= 0) return; const one = items.length === 1 ? items[0] : null; if (o >= 1 && g.blend === 'normal') { for (const k of items) this.put(k); return; } this.put(one && one.blend === 'normal' ? { ...one, o: one.o * o, blend: g.blend } : { ...mkGroup(items), o, blend: g.blend });
  }

  // ---------- komutlar ----------
  private async ops(l: OpList) {
    for (let i = 0; i < l.fnArray.length; i++) {
      if (++this.n % 4000 === 0) await new Promise(k => setTimeout(k)); const g = this.g, a = (l.argsArray[i] ?? []) as never[], op = OPN[l.fnArray[i]];
      if (this.lastText && (op === 'endText' || op === 'save' || op === 'restore' || op === 'constructPath')) this.lastText = null;
      switch (op) {
        case 'save': this.stack.push(g); this.g = { ...g }; break; case 'restore': { const p = this.stack.pop(); if (p) this.g = p; break; } case 'transform': g.m = mul(g.m, a as unknown as Mat); break;
        case 'setLineWidth': g.lw = a[0]; break; case 'setLineCap': g.cap = (['butt', 'round', 'square'] as const)[a[0]] ?? 'butt'; break; case 'setLineJoin': g.join = (['miter', 'round', 'bevel'] as const)[a[0]] ?? 'miter'; break; case 'setMiterLimit': g.miter = a[0]; break; case 'setDash': g.dash = this.dash(a[0]); break;
        case 'setGState': this.gstate(a[0]); break;
        case 'setFillRGBColor': g.fill = { p: this.col(a[0]) }; break; case 'setStrokeRGBColor': g.stroke = { p: this.col(a[0]) }; break; case 'setFillTransparent': g.fill = { p: null }; break; case 'setStrokeTransparent': g.stroke = { p: null }; break;
        case 'setFillColorN': g.fill = await this.pattern(a); break; case 'setStrokeColorN': g.stroke = await this.pattern(a); break;
        case 'clip': this.clipNext = 1; break; case 'eoClip': this.clipNext = 2; break; case 'constructPath': this.construct(a[0], (a[1] as unknown as [ArrayLike<number> | null])?.[0]); await this.settle(); break;
        case 'shadingFill': { const o = await this.obj(a[0]), k = g.clips.at(-1), rc = g.fill; g.fill = this.shaded(o as unknown[], g.m); if (k) { g.clips = g.clips.slice(0, -1); this.paint(k.subs, true, false, k.rule); g.clips = [...g.clips, k]; } else { const [x0, y0, x1, y1] = this.area; this.paint([poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], true)], true, false, 'nonzero'); } await this.settle(); g.fill = rc; break; }
        case 'paintFormXObjectBegin': { this.stack.push(g); const n = this.g = { ...g }; if (a[0]) n.m = mul(n.m, a[0] as unknown as Mat); if (a[1]) this.clipBox(a[1]); this.bases.push(this.cur.base); this.cur.base = n.m; break; } case 'paintFormXObjectEnd': { const p = this.stack.pop(); if (p) this.g = p; const b = this.bases.pop(); if (b) this.cur.base = b; break; }
        case 'beginGroup': { const q = a[0] as { matrix?: Mat; bbox?: Box; isolated: boolean; knockout: boolean; smask?: { subtype: string } | null }; this.stack.push(g); const n = this.g = { ...g }; if (q.bbox) { n.m = mul(n.m, q.matrix ?? ID); this.clipBox(q.bbox); n.m = g.m; } this.groups.push({ box: this.cur, g, pass: false, group: q }); this.cur = { out: [], base: this.cur.base }; n.fa = n.sa = 1; n.blend = 'normal'; n.soft = null; break; }
        case 'endGroup': { this.endGroup(); const p = this.stack.pop(); if (p) this.g = p; break; }
        case 'beginAnnotation': { this.stack.push(g); const n = this.g = this.init(this.pageM); if (a[1]) this.clipBox(a[1]); n.m = mul(mul(n.m, a[2] as unknown as Mat), a[3] as unknown as Mat); this.bases.push(this.cur.base); this.cur.base = n.m; break; } case 'endAnnotation': { const p = this.stack.pop(); if (p) this.g = p; const b = this.bases.pop(); if (b) this.cur.base = b; break; }
        case 'beginMarkedContent': this.oc.push({ from: 0, name: null, vis: true, box: this.cur }); break;
        case 'beginMarkedContentProps': { const p = a[1] as { type?: string; id?: string } | null, on = (a[0] as string) === 'OC' && !!p; let name: string | null = null, vis = true; if (on && this.occ) { vis = this.occ.isVisible(p); name = (p!.id && this.occ.getGroup(p!.id)?.name) || null; } if (!vis) this.hid++; this.oc.push({ from: this.cur.out.length, name, vis, box: this.cur }); this.lastText = null; break; }
        case 'endMarkedContent': { const o = this.oc.pop(); if (!o) break; if (!o.vis) this.hid--; if (o.name !== null && o.box === this.cur && this.cur.out.length > o.from) { const items = fold(this.cur.out.splice(o.from)), q: Item = { ...mkGroup(o.vis ? items : items.map(k => ({ ...k, hide: undefined }))), name: o.name, ...(!o.vis && { hide: true }) }; this.named.set(q, { name: o.name, vis: o.vis }); this.cur.out.push({ item: q, clips: [] }); this.lastText = null; } break; }
        case 'beginText': g.tm = ID; g.x = g.y = g.lx = g.ly = 0; this.tclip = []; break; case 'endText': if (this.tclip.length) { g.clips = [...g.clips, mkPath(this.tclip, NOPE)]; this.tclip = []; } break;
        case 'setCharSpacing': g.cs = a[0]; break; case 'setWordSpacing': g.ws = a[0]; break; case 'setHScale': g.hs = a[0] / 100; break; case 'setLeading': g.lead = -a[0]; break; case 'setTextRenderingMode': g.mode = a[0]; break; case 'setTextRise': g.rise = a[0]; break; case 'setFont': await this.font(a[0], a[1]); break;
        case 'moveText': this.move(a[0], a[1]); break; case 'setLeadingMoveText': g.lead = a[1]; this.move(a[0], a[1]); break; case 'nextLine': this.move(0, g.lead); break; case 'setTextMatrix': g.tm = (Array.isArray(a[0]) || ArrayBuffer.isView(a[0]) ? [...(a[0] as unknown as number[])] : a) as unknown as Mat; g.x = g.y = g.lx = g.ly = 0; break;
        case 'showText': await this.show(a[0]); await this.settle(); break;
        case 'paintImageXObject': case 'paintInlineImageXObject': await this.image(a[0], g.m); break; case 'paintImageXObjectRepeat': for (let k = 0, p = a[3] as unknown as number[]; k < p.length; k += 2) await this.image(a[0], mul(g.m, [a[1], 0, 0, a[2], p[k], p[k + 1]])); break; case 'paintInlineImageXObjectGroup': this.lossy = true; break;
        case 'paintImageMaskXObject': await this.mask(a[0], g.m); break; case 'paintImageMaskXObjectRepeat': for (let k = 0, p = a[5] as unknown as number[]; k < p.length; k += 2) await this.mask(a[0], mul(g.m, [a[1], a[2] ?? 0, a[3] ?? 0, a[4], p[k], p[k + 1]])); break; case 'paintImageMaskXObjectGroup': for (const q of a[0] as { transform: Mat }[]) await this.mask(q as never, mul(g.m, q.transform)); break;
        case 'paintSolidColorImageMask': this.paint([mapSub(poly([[0, 0], [1, 0], [1, 1], [0, 1]], true), g.m)], true, false, 'nonzero'); await this.settle(); break;
      }
    }
  }
  pageM: Mat = ID; private bases: Mat[] = [];
  private col(v: unknown): Paint | null { const c = hex(v); return c ? solid(c) : null; }
  private dash(d: unknown) { const l = [...(d as number[])]; return l.some(x => x > 0) ? l : []; }
  private gstate(l: [string, never][]) { const g = this.g; for (const [k, v] of l) switch (k) { case 'LW': g.lw = v; break; case 'LC': g.cap = (['butt', 'round', 'square'] as const)[v] ?? 'butt'; break; case 'LJ': g.join = (['miter', 'round', 'bevel'] as const)[v] ?? 'miter'; break; case 'ML': g.miter = v; break; case 'D': g.dash = this.dash(v[0]); break; case 'CA': g.sa = v; break; case 'ca': g.fa = v; break; case 'BM': { const b = String(Array.isArray(v) ? v[0] : v); g.blend = b === 'source-over' ? 'normal' : b as Blend; break; } case 'SMask': g.soft = v ? this.temp : null; this.temp = null; break; } }
  private clipBox(b: ArrayLike<number>) { const [x0, y0, x1, y1] = Array.from(b), g = this.g; g.clips = [...g.clips, mkPath([mapSub(poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], true), g.m)], NOPE)]; }
  private construct(op: number, d: ArrayLike<number> | null | undefined) {
    const g = this.g, subs = d ? pathOf(d).done(g.m) : [], n = OPN[op], close = /^close/i.test(n), k = n.toLowerCase(); if (close) { const s = subs.at(-1); if (s) s.c = true; }
    const cl = this.clipNext; this.clipNext = 0; if (k.includes('fill') || k.includes('stroke')) this.paint(subs, k.includes('fill'), k.includes('stroke'), k.includes('eofill') ? 'evenodd' : 'nonzero'); if (cl) g.clips = [...g.clips, mkPath(subs.map(s => ({ c: true, p: s.p })), NOPE, cl === 2 ? 'evenodd' : 'nonzero')];
  }
  private async pattern(a: unknown[]): Promise<Fill> { if (a[0] === 'Shading') { const o = await this.obj(a[1] as string), m = a[2] as Mat | null; return this.shaded(o as unknown[], m ? mul(this.cur.base, m) : this.cur.base); } if (a[0] === 'TilingPattern') return { p: null, tile: { args: a, m: this.cur.base } }; return { p: this.col(a[0]) }; }
  private shaded(ir: unknown[], m: Mat): Fill { return ir?.[0] === 'Mesh' && Number(ir[4]) > 2 ? { p: null, mesh: { ir, m } } : { p: this.shade(ir, m) }; }
  /** Örgülü geçiş görsele çevrilir ve yolun içine kırpılır. */
  private async mesh(subs: Sub[], rule: Path['rule'], { ir, m }: { ir: unknown[]; m: Mat }, x: { blend: Blend }) {
    this.lossy = true; const pos = ir[2] as Float32Array, col = ir[3] as Uint8Array, n = Math.min(ir[4] as number, pos.length / 2), b = Array.from(ir[5] as ArrayLike<number>), w = b[2] - b[0], h = b[3] - b[1]; if (!(w > 0) || !(h > 0)) return; const g = this.g, out = this.cur.out, mark = { item: mkPath(subs, NOPE, rule) as Item, clips: g.clips }, a = g.fa; out.push(mark);
    const z = Math.min(1400 / Math.max(w, h), 4 * scaleOf(m)), c = document.createElement('canvas'), W = c.width = Math.max(1, Math.ceil(w * z)), H = c.height = Math.max(1, Math.ceil(h * z)), k = c.getContext('2d')!, X = (i: number) => (pos[i * 2] - b[0]) * z, Y = (i: number) => (pos[i * 2 + 1] - b[1]) * z; k.lineWidth = 1; k.lineJoin = 'round';
    for (let i = 0; i + 2 < n; i += 3) { const v = (o: number) => Math.round((col[i * 4 + o] + col[i * 4 + 4 + o] + col[i * 4 + 8 + o]) / 3); k.fillStyle = k.strokeStyle = `rgb(${v(0)},${v(1)},${v(2)})`; k.beginPath(); k.moveTo(X(i), Y(i)); k.lineTo(X(i + 1), Y(i + 1)); k.lineTo(X(i + 2), Y(i + 2)); k.closePath(); k.fill(); k.stroke(); }
    const id = uid(); this.assets.set(id, await png(W, H, k.getImageData(0, 0, W, H).data, false)); c.width = 0; const i = out.indexOf(mark); out[i] = { clips: mark.clips, item: { ...mkGroup([mark.item, { t: 'img', ...base(), asset: id, w: W, h: H, m: mul(m, [w / W, 0, 0, h / H, b[0], b[1]]) }], true), o: a, blend: x.blend } };
  }
  private shade(ir: unknown[], m: Mat): Paint | null {
    if (ir?.[0] === 'RadialAxial') {
      const [, kind, , cs, p0, p1, r0, r1] = ir as [string, string, unknown, [number, string][], Pt, Pt, number, number]; let stops: Stop[] = cs.map(([o, c]) => { const x = hex(c); return { o, c: x ?? '', a: x ? 1 : 0 }; }); stops.forEach((s, i) => { if (!s.c) s.c = stops.slice(i + 1).find(k => k.c)?.c ?? stops.slice(0, i).reverse().find(k => k.c)?.c ?? '#ffffff'; }); if (!stops.length) return null; const thin = stops.length > 12 ? slim(stops) : stops; stops = thin;
      if (kind === 'axial') { const x = p1[0] - p0[0], y = p1[1] - p0[1]; return { k: 'lin', stops, m: mul(m, [x, y, -y, x, p0[0], p0[1]]) }; } const [R, r, c] = r1 >= r0 ? [r1, r0, p1] : [r0, r1, p0]; if (r1 < r0) stops = stops.map(s => ({ ...s, o: 1 - s.o })).reverse(); if (r > 0) stops = stops.map(s => ({ ...s, o: (r + s.o * (R - r)) / R })); if (Math.hypot(p0[0] - p1[0], p0[1] - p1[1]) > R * 0.05) this.lossy = true; return { k: 'rad', stops, m: mul(m, [R, 0, 0, R, c[0], c[1]]) };
    }
    this.lossy = true; const c = ir?.[3] as Uint8Array | undefined; if (ir?.[0] === 'Mesh' && c && c.length >= 4) { let r = 0, g = 0, b = 0, n = 0; for (let i = 0; i + 3 < c.length; i += 4) { r += c[i]; g += c[i + 1]; b += c[i + 2]; n++; } return solid(hex([r / n, g / n, b / n])!); } return null;
  }

  // ---------- metin ----------
  private move(x: number, y: number) { const g = this.g; g.x = g.lx += x; g.y = g.ly += y; }
  private async font(id: string, size: number) { const g = this.g, f = await this.obj(id).catch(() => null) as Font | null; g.font = f; g.fd = size < 0 ? -1 : 1; g.fs = Math.abs(size); }
  private async outline(f: Font, ch: string): Promise<Sub[]> { const k = f.loadedName + '_path_' + ch; let s = this.glyph.get(k); if (!s) { const o = await (this.page.commonObjs.has(k) ? this.obj(k) : Promise.resolve(null)) as { path?: ArrayLike<number> } | ArrayLike<number> | null, d = o && ('path' in o ? o.path : o as ArrayLike<number>); s = d ? pathOf(d).done() : []; this.glyph.set(k, s); } return s; }
  private async show(gl: (Glyph | number)[]) {
    const g = this.g, f = g.font; if (!f || !g.fs) return; const fm = f.fontMatrix ?? [0.001, 0, 0, 0.001, 0, 0], H = g.hs * g.fd, T = mul(g.m, mul(g.tm, [1, 0, 0, 1, g.x, g.y + g.rise])), W = g.fs * fm[0], vert = !!f.vertical, subs: Sub[] = []; let x = 0, str = ''; const mode = g.mode & 3, paint = mode !== 3;
    if (f.isType3Font) {
      const M = mul(T, [H, 0, 0, g.fd, 0, 0]); for (const q of gl) { if (typeof q === 'number') { x -= q * g.fs / 1000; continue; } const l = f.charProcOperatorList, op = l && (typeof l.get === 'function' ? l.get(q.operatorListId!) : l[q.operatorListId!]); if (op && paint) for (const e of await this.nested(op, mul(M, mul([g.fs, 0, 0, g.fs, x, 0], fm as Mat)), { p: g.fill.p })) this.put({ ...e, o: e.o * g.fa }); x += q.width * W + (q.isSpace ? g.ws : 0) + g.cs; } g.x += x * H; return;
    }
    const S = mul(T, [H, 0, 0, g.fd < 0 ? -1 : 1, 0, 0]);
    for (const q of gl) {
      if (typeof q === 'number') { const d = (vert ? 1 : -1) * q * g.fs / 1000; if (!vert && d > g.fs * 0.18 && str && !str.endsWith(' ')) str += ' '; x += d; continue; } const sp = (q.isSpace ? g.ws : 0) + g.cs; let w = q.width, sx = x, sy = 0; if (vert && q.vmetric) { w = -q.vmetric[0]; sx = -q.vmetric[1] * W; sy = -(x + q.vmetric[2] * W); } str += q.unicode;
      if ((!this.text || vert || g.mode > 3) && q.isInFont !== false && q.unicode.trim()) { for (const s of await this.outline(f, q.fontChar)) subs.push(mapSub(s, mul(S, [g.fs, 0, 0, g.fs, sx, sy]))); if (q.accent) for (const s of await this.outline(f, q.accent.fontChar)) subs.push(mapSub(s, mul(S, [g.fs, 0, 0, g.fs, sx + g.fs * q.accent.offset.x, sy + g.fs * q.accent.offset.y]))); } x += vert ? w * W - sp * g.fd : w * W + sp * g.fd;
    }
    if (vert) g.y -= x; else g.x += x * H; if (g.mode > 3) this.tclip.push(...subs); if (!paint) return; const fill = mode === 0 || mode === 2, stroke = mode === 1 || mode === 2;
    /* dosyada gömülü olmayan yazı tipinin eğrisi yoktur: metin olarak kalır */ const bare = !subs.length && !!str.trim() && gl.some(q => typeof q !== 'number' && q.isInFont !== false); if ((this.text || bare) && !vert && g.mode < 4) { if (str.trim()) this.words(str, S, x, f, fill, stroke); return; } if (!subs.length) return;
    const key = JSON.stringify([g.fill.p, g.stroke.p, fill, stroke, g.fa, g.sa, g.blend, g.lw]), L = this.lastText, end = this.cur.out.at(-1); if (L && end?.item === L.path && L.key === key && L.clips === g.clips && !g.fill.tile && !g.soft) { L.path.subs.push(...subs); if ((L.path.name?.length ?? 0) < 40) L.path.name = ((L.path.name ?? '') + str).slice(0, 40); return; }
    const p = this.paint(subs, fill, stroke, 'nonzero', str.trim().slice(0, 40)); this.lastText = p && this.cur.out.at(-1)?.item === p ? { path: p, clips: g.clips, key } : null;
  }
  /** Düzenlenebilir metin: aynı satırın parçaları birleşir, genişlik harf aralığıyla tutturulur. */
  private words(s: string, S: Mat, w: number, f: Font, fill: boolean, stroke: boolean) {
    const g = this.g, st = this.style(), n = f.name ?? '', M = mul(S, [1, 0, 0, -1, 0, 0]), z = Math.hypot(M[2], M[3]) || 1, hx = Math.hypot(M[0], M[1]), F = this.soft(fill ? st.fill : st.stroke, g.soft); if (!F.ok) this.lossy = true;
    const t: Text = { t: 'text', ...base(), ...styleOf(NOPE), ...(stroke && { stroke: st.stroke, sw: st.sw }), ...(fill && { fill: F.p }), o: (fill ? g.fa : g.sa) * F.a, blend: g.blend, text: s, m: [M[0] / hx, M[1] / hx, M[2] / z, M[3] / z, M[4], M[5]], font: family(n), wt: weight(n, f), it: !!f.italic || /italic|oblique/i.test(n), size: g.fs * z, lead: 1.2, track: 0, align: 'l' }; (this.spans.get(this.cur.out) ?? this.spans.set(this.cur.out, new Map()).get(this.cur.out)!).set(t, w * hx);
    const q = this.cur.out.at(-1), P = q?.item, m = this.spans.get(this.cur.out)!; if (P?.t === 'text' && q!.clips === g.clips && P.font === t.font && P.wt === t.wt && P.it === t.it && Math.abs(P.size - t.size) < 0.01 && P.o === t.o && JSON.stringify([P.fill, P.stroke]) === JSON.stringify([t.fill, t.stroke])) {
      const d = ap(inv(P.m), t.m[4], t.m[5]), pw = m.get(P) ?? 0, gap = d[0] - pw; if (Math.abs(d[1]) < P.size * 0.02 && gap > -P.size * 0.25 && gap < P.size * 1.2 && Math.abs(P.m[0] - t.m[0]) < 1e-3) { P.text += (gap > P.size * 0.15 && !P.text.endsWith(' ') && !s.startsWith(' ') ? ' ' : '') + s; m.set(P, d[0] + m.get(t)!); return; } }
    this.put(t);
  }
  private spans = new Map<Leaf[], Map<Text, number>>();
  /** Yazı tipi farkını harf aralığıyla kapatır, alt alta satırları tek metin yapar. */
  finish(l: Item[]): Item[] {
    const W = new Map<Text, number>(); for (const m of this.spans.values()) for (const [k, v] of m) W.set(k, v); const go = (a: Item[]): Item[] => { const o: Item[] = []; for (const e of a) { if (e.t === 'group') { o.push({ ...e, kids: go(e.kids) }); continue; } if (e.t !== 'text') { o.push(e); continue; } const w = W.get(e); let x = { ...e, text: e.text.replace(/\s+$/, '') }; if (!x.text) continue; if (w && x.text.length > 1) { const q = layout(x), d = (w - (q.x1 - q.x0)) / (x.text.length - 0.5) / x.size * 1000; x = { ...x, track: Math.round(Math.max(-80, Math.min(120, d))) }; }
      const P = o.at(-1); if (P?.t === 'text' && P.font === x.font && P.wt === x.wt && P.it === x.it && Math.abs(P.size - x.size) < 0.01 && P.o === x.o && Math.abs(P.track - x.track) < 25 && JSON.stringify(P.fill) === JSON.stringify(x.fill)) { const d = ap(inv(P.m), x.m[4], x.m[5]), n = P.text.split('\n').length, L = d[1] / n / P.size; if (Math.abs(d[0]) < P.size * 0.05 && L > 0.7 && L < 2.2 && (n === 1 || Math.abs(L - P.lead) < 0.03)) { o[o.length - 1] = { ...P, lead: Math.round(L * 1000) / 1000, text: P.text + '\n' + x.text }; continue; } } o.push(x); } return o; }; return go(l);
  }

  // ---------- görseller ----------
  private async load(a: unknown): Promise<{ id: string; w: number; h: number } | null> {
    const o = (typeof a === 'string' ? await this.obj(a) : a) as { width: number; height: number; kind?: number; data?: Uint8Array; bitmap?: ImageBitmap } | null; if (!o) return null; const { width: w, height: h } = o; let as: Asset;
    if (o.bitmap) { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d')!.drawImage(o.bitmap, 0, 0); as = await png(w, h, c.getContext('2d')!.getImageData(0, 0, w, h).data, false); }
    else { const d = o.data!, r = new Uint8ClampedArray(w * h * 4); let opaque = true; if (o.kind === 1) { const s = (w + 7) >> 3; for (let y = 0, k = 0; y < h; y++) for (let x = 0; x < w; x++, k += 4) { const v = d[y * s + (x >> 3)] >> (7 - (x & 7)) & 1 ? 255 : 0; r[k] = r[k + 1] = r[k + 2] = v; r[k + 3] = 255; } } else if (o.kind === 2) for (let i = 0, k = 0; k < r.length; i += 3, k += 4) { r[k] = d[i]; r[k + 1] = d[i + 1]; r[k + 2] = d[i + 2]; r[k + 3] = 255; } else { r.set(d.subarray(0, r.length)); for (let k = 3; k < r.length; k += 4) if (r[k] < 255) { opaque = false; break; } } as = await png(w, h, r, opaque); }
    const id = uid(); this.assets.set(id, as); return { id, w, h };
  }
  private async image(a: unknown, m: Mat) { const g = this.g; let p: Promise<{ id: string; w: number; h: number } | null>; if (typeof a === 'string') { p = this.img.get(a) ?? this.load(a); this.img.set(a, p); } else p = this.load(a); const r = await p.catch(() => null); if (!r) { this.lossy = true; return; } if (g.soft) { const s = this.soft(solid('#000000'), g.soft); if (!s.ok || s.p?.k !== 'solid') this.lossy = true; } this.put({ t: 'img', ...base(), o: g.fa, blend: g.blend, asset: r.id, w: r.w, h: r.h, m: mul(m, [1 / r.w, 0, 0, -1 / r.h, 0, 1]) }); }
  private async mask(a: { data: string | Uint8Array; width: number; height: number; inverseDecode?: boolean }, m: Mat) {
    const g = this.g, o = (typeof a.data === 'string' ? await this.obj(a.data) : a) as { data?: Uint8Array; width: number; height: number; inverseDecode?: boolean } | null; if (!o?.data) { this.lossy = true; return; } const { width: w, height: h, data: d } = o, f = g.fill.p, c = f ? f.k === 'solid' ? f.c : f.stops[0].c : '#000000', n = parseInt(c.slice(1), 16), r = new Uint8ClampedArray(w * h * 4), s = (w + 7) >> 3, on = o.inverseDecode ? 1 : 0; if (f?.k !== 'solid') this.lossy = true;
    for (let y = 0, k = 0; y < h; y++) for (let x = 0; x < w; x++, k += 4) if ((d[y * s + (x >> 3)] >> (7 - (x & 7)) & 1) === on) { r[k] = n >> 16 & 255; r[k + 1] = n >> 8 & 255; r[k + 2] = n & 255; r[k + 3] = 255; } const id = uid(); this.assets.set(id, await png(w, h, r, false)); this.put({ t: 'img', ...base(), o: g.fa, blend: g.blend, asset: id, w, h, m: mul(m, [1 / w, 0, 0, -1 / h, 0, 1]) });
  }
}
const pathOf = (d: ArrayLike<number>) => { const p = new Pen(); for (let i = 0; i < d.length;) switch (d[i++]) { case 0: p.move(d[i++], d[i++]); break; case 1: p.line(d[i++], d[i++]); break; case 2: p.curve(d[i++], d[i++], d[i++], d[i++], d[i++], d[i++]); break; case 3: p.quad(d[i++], d[i++], d[i++], d[i++]); break; case 4: p.close(); break; default: return p; } return p; };
/** pdf.js geçişi örnekleyerek verir: ara durakların doğrusal olanlarını atar. */
function slim(l: Stop[]): Stop[] {
  const rgb = l.map(s => { const n = parseInt(s.c.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255, s.a * 255]; }), keep = new Set([0, l.length - 1]);
  const go = (a: number, b: number) => { let m = 2.5, w = -1; for (let i = a + 1; i < b; i++) { const t = (l[i].o - l[a].o) / (l[b].o - l[a].o || 1); for (let c = 0; c < 4; c++) { const d = Math.abs(rgb[i][c] - (rgb[a][c] + (rgb[b][c] - rgb[a][c]) * t)); if (d > m) { m = d; w = i; } } } if (w > 0) { keep.add(w); go(a, w); go(w, b); } }; go(0, l.length - 1); return l.filter((_, i) => keep.has(i));
}
/** Seçilen sayfaları yan yana yüzeylere açar. Katmanlı dosyada katmanlar korunur. */
export async function importPdf(d: Pdf, pages: number[], text: boolean, assets: Map<string, Asset>, pageName: (n: number) => string): Promise<PdfIn & { at: Pt[] }> {
  const boards: PdfIn['boards'] = [], at: Pt[] = [], layers: PdfIn['layers'] = []; seen.ink = seen.rgb = 0; let lossy = false, x = 0, y = 0, rowH = 0; const cols = Math.ceil(Math.sqrt(pages.length)), occ = await d.getOptionalContentConfig().catch(() => null) as never;
  for (const [i, n] of pages.entries()) {
    const pg = await d.getPage(n), v = pg.getViewport({ scale: 1 }); if (i && i % cols === 0) { x = 0; y += rowH + 40; rowH = 0; } const area: Box = [x, y, x + v.width, y + v.height], M = mul(moveM(x, y), v.transform as Mat), r = new Run(pg, assets, text, occ, area); r.pageM = M; const l = await pg.getOperatorList() as unknown as OpList; let items = await r.main(l, M); items = r.finish(items); lossy ||= r.lossy; boards.push({ w: v.width, h: v.height }); at.push([x, y]);
    const names = new Map([...r.named].map(([k, q]) => [k.id, q])), rest: Item[] = [], solo = items.length === 1 && items[0].t === 'group' && !items[0].clip && !names.has(items[0].id) ? (items[0] as Extract<Item, { t: 'group' }>).kids : items; const put = (name: string, hide: boolean, l: Item[]) => { const q = layers.find(k => k.name === name && !!k.hide === hide); if (q) q.items.push(...l); else layers.push({ name, items: l, ...(hide && { hide }) }); };
    if (solo.some(e => names.has(e.id))) { for (const e of solo) { const q = names.get(e.id); if (q) { if (rest.length) put(pageName(n), false, rest.splice(0)); put(q.name, !q.vis, (e as Extract<Item, { t: 'group' }>).kids); } else rest.push(e); } if (rest.length) put(pageName(n), false, rest); } else put(pageName(n), false, items);
    x += v.width + 40; rowH = Math.max(rowH, v.height); pg.cleanup();
  } void d.loadingTask.destroy(); return { boards, layers, lossy, at, cmyk: seen.ink > seen.rgb };
}
