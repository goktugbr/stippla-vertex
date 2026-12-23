// Vektör PDF: yüzey başına bir sayfa, gerçek ölçüde.
import { PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFOperator, PDFOperatorNames as N, PDFRef, type PDFFont, type PDFObject } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import type { Asset, Blend, Board, Box, Doc, Item, Mat, Paint, Path, Style, Sub, Text } from './types';
import { cub, grow, hits, mul, ok, segs, straight } from './geom';
import { mkPath, strokeParts, STYLE, vbox } from './items';
import { inkOf, inkPixels } from './ink';
import { fontFor, layout, outlines, type FkFont } from './text';

const n = (v: number) => PDFNumber.of(+v.toFixed(5) || 0), nm = (s: string) => PDFName.of(s), O = (k: N, ...a: (PDFObject | number)[]) => PDFOperator.of(k, a.map(x => typeof x === 'number' ? n(x) : x) as never);
const cm = (m: Mat) => O(N.ConcatTransformationMatrix, ...m), Q = () => O(N.PushGraphicsState), q = () => O(N.PopGraphicsState);
const rgb = (c: string) => { const v = parseInt(c.slice(1), 16); return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255] as const; };
const BM: Record<Blend, string> = { normal: 'Normal', multiply: 'Multiply', screen: 'Screen', overlay: 'Overlay', darken: 'Darken', lighten: 'Lighten', 'color-dodge': 'ColorDodge', 'color-burn': 'ColorBurn', 'hard-light': 'HardLight', 'soft-light': 'SoftLight', difference: 'Difference', exclusion: 'Exclusion', hue: 'Hue', saturation: 'Saturation', color: 'Color', luminosity: 'Luminosity' };
/** Büyük çizimlerde push(...liste) yığını taşırıyor. */
const put = <T>(o: T[], l: T[]) => { for (const x of l) o.push(x); };
const path = (l: Sub[]): PDFOperator[] => l.flatMap(s => { if (!s.p.length) return []; const o = [O(N.MoveTo, s.p[0], s.p[1])]; for (let i = 0; i < segs(s); i++) { const c = cub(s, i); put(o, [straight(c) ? O(N.LineTo, ...c[3]) : O(N.AppendBezierCurve, ...c[1], ...c[2], ...c[3])]); } if (s.c) o.push(O(N.ClosePath)); return o; });

class Page {
  readonly cs: string; res: PDFDict; private maps = new Map<string, PDFDict>(); private gs = new Map<string, PDFName>(); private fonts = new Map<string, PDFName>(); private i = 0;
  constructor(private W: Writer, public base: Mat) { this.cs = W.cmyk ? 'DeviceCMYK' : 'DeviceRGB'; this.res = W.out.context.obj({}); }
  add(kind: string, o: PDFObject): PDFName { let d = this.maps.get(kind); if (!d) { d = this.W.out.context.obj({}) as PDFDict; this.maps.set(kind, d); this.res.set(nm(kind), d); } const k = nm(kind[0] + (++this.i)); d.set(k, o); return k; }
  state(o: { ca?: number; CA?: number; bm?: Blend; smask?: PDFRef | null }): PDFOperator { const key = JSON.stringify([o.ca, o.CA, o.bm, o.smask?.toString()]); let k = this.gs.get(key); if (!k) { const d = this.W.out.context.obj({ Type: 'ExtGState', ...(o.ca !== undefined && { ca: +o.ca.toFixed(4) }), ...(o.CA !== undefined && { CA: +o.CA.toFixed(4) }), ...(o.bm && { BM: BM[o.bm] }), AIS: false }) as PDFDict; if (o.smask) d.set(nm('SMask'), this.W.out.context.obj({ Type: 'Mask', S: 'Luminosity', G: o.smask })); this.gs.set(key, k = this.add('ExtGState', d)); } return O(N.SetGraphicsStateParams, k); }
  form(ops: PDFOperator[], b: Box, gray = false): PDFRef { const c = this.W.out.context, s = c.formXObject(ops, { BBox: c.obj([...b]), Resources: this.res, Group: c.obj({ Type: 'Group', S: 'Transparency', CS: gray ? 'DeviceGray' : this.cs, I: true }) }); return c.register(s); }
  font(f: PDFFont) { let k = this.fonts.get(f.name + f.ref); if (!k) this.fonts.set(f.name + f.ref, k = this.add('Font', f.ref)); return k; }
  /** Geçiş; gray ise saydamlığı gri olarak verir. */
  shading(p: Exclude<Paint, { k: 'solid' }>, gray = false) {
    const c = this.W.out.context, st = p.stops.slice().sort((a, b) => a.o - b.o), v = (i: number) => gray ? [st[i].a] : [...this.W.nums(st[i].c)]; if (st[0].o > 0) st.unshift({ ...st[0], o: 0 }); if (st[st.length - 1].o < 1) st.push({ ...st[st.length - 1], o: 1 });
    const fn = st.slice(1).map((_, i) => c.obj({ FunctionType: 2, Domain: [0, 1], C0: v(i), C1: v(i + 1), N: 1 })), F = fn.length === 1 ? fn[0] : c.obj({ FunctionType: 3, Domain: [0, 1], Functions: fn, Bounds: st.slice(1, -1).map(s => +s.o.toFixed(5)), Encode: fn.flatMap(() => [0, 1]) });
    return c.register(c.obj({ ShadingType: p.k === 'lin' ? 2 : 3, ColorSpace: gray ? 'DeviceGray' : this.cs, Coords: p.k === 'lin' ? [0, 0, 1, 0] : [0, 0, 0, 0, 0, 1], Function: F, Extend: [true, true] }));
  }
  /** Boyayı ayarlar. m: içinde bulunulan akışın başlangıç uzayına götüren matris. */
  paint(p: Paint, stroke: boolean, m: Mat): PDFOperator[] { if (p.k === 'solid') return [this.W.colour(p.c, stroke)]; const d = this.W.out.context.obj({ Type: 'Pattern', PatternType: 2, Matrix: mul(m, p.m).map(v => +v.toFixed(6)) }) as PDFDict; d.set(nm('Shading'), this.shading(p)); const k = this.add('Pattern', this.W.out.context.register(d)); return [O(stroke ? N.StrokingColorspace : N.NonStrokingColorspace, nm('Pattern')), O(stroke ? N.StrokingColorN : N.NonStrokingColorN, k)]; }
  fade(p: Paint, b: Box): PDFOperator[] { if (p.k === 'solid' || p.stops.every(s => s.a >= 1)) return []; const s = this.add('Shading', this.shading(p, true)); return [this.state({ smask: this.form([Q(), cm(p.m), O(N.ShadingFill, s), q()], b, true) })]; }
}
/** Kütüphane harf verisini hizalamadan yazıyor; kısa konum tablosu tek sayılı uzunlukta bozuluyor. 4 bayta tamamlar. */
function pad(f: PDFFont) {
  const s = (f as unknown as { embedder: { subset?: { _addGlyph?(g: number): number; glyf: Uint8Array[]; offset: number } } }).embedder.subset, add = s?._addGlyph; if (!s || !add) return;
  s._addGlyph = g => { const i = add.call(s, g), b = s.glyf[i], n = (4 - b.length % 4) % 4; if (n) { const q = new Uint8Array(b.length + n); q.set(b); Object.setPrototypeOf(q, Object.getPrototypeOf(b) as object); s.glyf[i] = q; s.offset += n; } return i; };
}
class Writer {
  out!: PDFDocument; private imgs = new Map<string, { ref: PDFRef } | null>(); private fonts = new Map<Uint8Array, PDFFont>(); textPaths = false; cmyk = false;
  nums(c: string): readonly number[] { return this.cmyk ? inkOf(c) : rgb(c); }
  colour(c: string, stroke = false) { return O(this.cmyk ? stroke ? N.StrokingColorCmyk : N.NonStrokingColorCmyk : stroke ? N.StrokingColorRgb : N.NonStrokingColorRgb, ...this.nums(c)); }
  constructor(private assets: Map<string, Asset>) { }
  /** Görseli CMYK piksellere çevirir; saydamlık ayrı maske olur. */
  private async inkImage(a: Asset): Promise<{ ref: PDFRef }> {
    const b = await createImageBitmap(new Blob([a.data as BlobPart], { type: a.mime })), c = document.createElement('canvas'), w = c.width = b.width, h = c.height = b.height, g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(b, 0, 0); b.close(); const d = g.getImageData(0, 0, w, h).data; c.width = 0; const x = this.out.context, dict = (cs: string) => ({ Type: 'XObject', Subtype: 'Image', Width: w, Height: h, BitsPerComponent: 8, ColorSpace: cs }); let al: Uint8Array | null = null; for (let i = 3; i < d.length; i += 4) if (d[i] < 255) { al = new Uint8Array(w * h); break; } if (al) for (let i = 0; i < al.length; i++) al[i] = d[i * 4 + 3];
    const s = x.flateStream(inkPixels(d), dict('DeviceCMYK')); if (al) s.dict.set(nm('SMask'), x.register(x.flateStream(al, dict('DeviceGray')))); return { ref: x.register(s) };
  }
  async image(id: string): Promise<{ ref: PDFRef } | null> { let r = this.imgs.get(id); if (r !== undefined) return r; const a = this.assets.get(id); r = null; if (a && this.cmyk) { r = await this.inkImage(a); this.imgs.set(id, r); return r; } if (a) try { if (a.mime === 'image/jpeg') r = await this.out.embedJpg(a.data); else if (a.mime === 'image/png') r = await this.out.embedPng(a.data); } catch { r = null; } if (a && !r) { const b = await createImageBitmap(new Blob([a.data as BlobPart], { type: a.mime })), c = document.createElement('canvas'); c.width = b.width; c.height = b.height; c.getContext('2d')!.drawImage(b, 0, 0); r = await this.out.embedPng(await (await new Promise<Blob>(k => c.toBlob(x => k(x!), 'image/png'))).arrayBuffer()); } this.imgs.set(id, r); return r; }
  async font(data: Uint8Array, fk: FkFont) { let f = this.fonts.get(data); if (!f) { f = await this.out.embedFont(data, { subset: !(fk as unknown as Record<string, unknown>)['CFF '] }); pad(f); this.fonts.set(data, f); } return f; }

  /** m: belge uzayından akışın başlangıç uzayına (sayfada taban, formda birim). */
  async item(P: Page, e: Item, m: Mat, clip: Box): Promise<PDFOperator[]> {
    if (e.hide || !hits(vbox(e), clip) || e.o <= 0) return []; const ID: Mat = [1, 0, 0, 1, 0, 0];
    const parts = e.t === 'group' ? !(e.kids.length === 1 && !e.clip) : (e.t === 'path' || e.t === 'text') && !!e.fill && !!e.stroke, faded = e.o < 1 || e.blend !== 'normal';
    if (faded && parts) { const b = grow(vbox(e), 1); if (!ok(b)) return []; const f = P.add('XObject', P.form(await this.body(P, e, ID, clip), b)); return [Q(), P.state({ ca: e.o, CA: e.o, bm: e.blend }), O(N.DrawObject, f), q()]; }
    if (e.t === 'group' && faded) { const k = e.kids[0]; if (k) return this.item(P, { ...k, o: k.o * e.o, blend: e.blend === 'normal' ? k.blend : e.blend }, m, clip); }
    const b = await this.body(P, e, m, clip); return b.length ? [Q(), ...(faded ? [P.state({ ca: e.o, CA: e.o, bm: e.blend })] : []), ...b, q()] : [];
  }
  private pen(e: Style, k = 1) { return [O(N.SetLineWidth, e.sw * k), O(N.SetLineCapStyle, { butt: 0, round: 1, square: 2 }[e.cap]), O(N.SetLineJoinStyle, { miter: 0, round: 1, bevel: 2 }[e.join]), O(N.SetLineMiterLimit, Math.max(1, e.miter)), O(N.SetLineDashPattern, this.out.context.obj(e.dash.map(d => +(d * k).toFixed(4))), 0)]; }
  private async body(P: Page, e: Item, m: Mat, clip: Box): Promise<PDFOperator[]> {
    switch (e.t) {
      case 'path': return this.path(P, e, m);
      case 'img': { const i = await this.image(e.asset); return i ? [cm(e.m), cm([e.w, 0, 0, -e.h, 0, e.h]), O(N.DrawObject, P.add('XObject', i.ref))] : []; }
      case 'text': return this.text(P, e, m);
      case 'group': { const o: PDFOperator[] = []; if (!e.clip) { for (const k of e.kids) for (const x of await this.item(P, k, m, clip)) o.push(x); return o; } const k = e.kids[0]; if (!k) return o; const c = k.t === 'path' ? k.subs : k.t === 'text' ? await outlines(k) : null; if (!c) return o; put(o, [Q(), ...path(c.map(s => ({ c: true, p: s.p }))), O(k.t === 'path' && k.rule === 'evenodd' ? N.ClipEvenOdd : N.ClipNonZero), O(N.EndPath)]); for (const x of e.kids.slice(1)) for (const y of await this.item(P, x, m, clip)) o.push(y); o.push(q()); if ((k.t === 'path' || k.t === 'text') && (k.fill || k.stroke)) put(o, [...await this.item(P, k, m, clip)]); return o; }
    }
  }
  private path(P: Page, e: Path, m: Mat): PDFOperator[] {
    const o: PDFOperator[] = [], b = grow(vbox(e), 1), eo = e.rule === 'evenodd', sp = strokeParts(e), S = e.stroke && e.sw > 0 ? e.stroke : null, plain = (p: Paint | null) => !p || p.k === 'solid' || p.stops.every(s => s.a >= 1);
    if (e.fill && S && !sp.heads.length && sp.subs === e.subs && plain(e.fill) && plain(S)) return [...P.paint(e.fill, false, m), ...P.paint(S, true, m), ...this.pen(e), ...path(e.subs), O(eo ? N.FillEvenOddAndStroke : N.FillNonZeroAndStroke)];
    if (e.fill) put(o, [Q(), ...P.fade(e.fill, b), ...P.paint(e.fill, false, m), ...path(e.subs), O(eo ? N.FillEvenOdd : N.FillNonZero), q()]);
    if (S) { put(o, [Q(), ...P.fade(S, b), ...P.paint(S, true, m), ...this.pen(e), ...path(sp.subs), O(N.StrokePath)]); if (sp.heads.length) { put(o, [...P.paint(S, false, m), O(N.SetLineDashPattern, this.out.context.obj([]), 0)]); for (const h of sp.heads) put(o, [...path(h.subs), O(h.fill ? N.FillNonZero : N.StrokePath)]); } o.push(q()); } return o;
  }
  private async text(P: Page, e: Text, m: Mat): Promise<PDFOperator[]> {
    if (!e.text.trim()) return []; const f = await fontFor(e), locked = (f.fk as unknown as { 'OS/2'?: { fsType?: { noEmbedding?: boolean } } })['OS/2']?.fsType?.noEmbedding; const paths = async () => this.path(P, { ...mkPath(await outlines(e), { ...STYLE, ...e }), a0: 'none', a1: 'none' }, m);
    if (this.textPaths || !f.embed || locked || ![...e.text].every(c => c === '\n' || c === '\t' || f.fk.hasGlyphForCodePoint(c.codePointAt(0)!))) return paths();
    let F: PDFFont; try { F = await this.font(f.data, f.fk); } catch { return paths(); } const key = P.font(F), em = f.fk.unitsPerEm, tr = e.track / 1000 * e.size, T: PDFOperator[] = [];
    for (const l of layout(e).lines) {
      const s = l.s.replace(/\t/g, ' '); if (!s.trim()) continue; let run = f.fk.layout(s), feat: Record<string, boolean> | undefined; if (run.glyphs.some(g => !g.codePoints.length)) { const r = f.fk.layout(s, { ccmp: false }); if (r.glyphs.every(g => g.codePoints.length)) { run = r; feat = { ccmp: false }; } } (F as unknown as { embedder: { fontFeatures?: Record<string, boolean> } }).embedder.fontFeatures = feat; const codes = F.encodeText(s).asString().match(/.{4}/g) ?? []; if (codes.length !== run.glyphs.length) return paths(); let w = -tr; run.positions.forEach(p => w += p.xAdvance * e.size / em + tr); const x = e.align === 'l' ? l.x : e.align === 'c' ? l.x + (l.w - w) / 2 : l.x + l.w - w;
      const a: PDFObject[] = []; let h = ''; run.glyphs.forEach((g, i) => { const p = run.positions[i], b = -p.xOffset * 1000 / em, d = (g.advanceWidth - p.xAdvance + p.xOffset) * 1000 / em; if (Math.abs(b) > 0.05) { if (h) a.push(PDFHexString.of(h)); h = ''; a.push(n(b)); } h += codes[i]; if (Math.abs(d) > 0.05) { a.push(PDFHexString.of(h), n(d)); h = ''; } }); if (h) a.push(PDFHexString.of(h));
      T.push(O(N.SetTextMatrix, ...mul(e.m, [1, 0, 0, -1, x, l.y])), O(N.ShowTextAdjusted, this.out.context.obj(a as never)));
    }
    if (!T.length) return []; const b = grow(vbox(e), 1), show = (mode: number) => [O(N.BeginText), O(N.SetTextRenderingMode, mode), O(N.SetFontAndSize, key, e.size), O(N.SetCharacterSpacing, tr), ...T, O(N.EndText)], S = e.stroke && e.sw > 0 ? e.stroke : null;
    return [...(e.fill ? [Q(), ...P.fade(e.fill, b), ...P.paint(e.fill, false, m), ...show(0), q()] : []), ...(S ? [Q(), ...P.fade(S, b), ...P.paint(S, true, m), ...this.pen(e), ...show(1), q()] : [])];
  }
}
export interface PdfOpts { textPaths?: boolean; title?: string; /** yoksa belgenin modu */ cmyk?: boolean; /** baskı koşulu profili (ICC) */ icc?: Uint8Array | null }
export async function toPdf(doc: Doc, boards: Pick<Board, 'x' | 'y' | 'w' | 'h' | 'color'>[], assets: Map<string, Asset>, o: PdfOpts = {}): Promise<Uint8Array> {
  const W = new Writer(assets), out = W.out = await PDFDocument.create(), c = out.context; W.textPaths = !!o.textPaths; W.cmyk = o.cmyk ?? doc.mode === 'cmyk'; out.registerFontkit(fontkit); out.setProducer('Stippla Vertex'); out.setCreator('Stippla Vertex'); if (o.title) out.setTitle(o.title);
  const ls = doc.layers.filter(l => l.visible && l.items.length), oc = ls.length > 1 ? ls.map(l => c.register(c.obj({ Type: 'OCG', Name: PDFHexString.fromText(l.name) }))) : []; if (oc.length) out.catalog.set(nm('OCProperties'), c.obj({ OCGs: oc, D: { Order: oc.slice().reverse(), ON: oc } }));
  for (const b of boards) {
    const base: Mat = [1, 0, 0, -1, -b.x, b.y + b.h], pg = out.addPage([b.w, b.h]), P = new Page(W, base), clip: Box = [b.x, b.y, b.x + b.w, b.y + b.h], ops: PDFOperator[] = [Q(), cm(base)]; if (b.color) put(ops, [Q(), W.colour(b.color), O(N.AppendRectangle, b.x, b.y, b.w, b.h), O(N.FillNonZero), q()]);
    for (const [i, l] of ls.entries()) { const k: PDFOperator[] = []; for (const e of l.items) put(k, [...await W.item(P, e, base, clip)]); if (!k.length) continue; if (oc.length) ops.push(O(N.BeginMarkedContentSequence, nm('OC'), P.add('Properties', oc[i]))); for (const x of k) ops.push(x); if (oc.length) ops.push(O(N.EndMarkedContent)); } ops.push(q());
    pg.node.set(nm('Contents'), c.register(c.contentStream(ops))); pg.node.set(nm('Resources'), P.res); pg.node.set(nm('Group'), c.obj({ Type: 'Group', S: 'Transparency', CS: P.cs }));
  }
  if (W.cmyk && o.icc) { const p = c.register(c.flateStream(o.icc, { N: 4, Alternate: 'DeviceCMYK' })); out.catalog.set(nm('OutputIntents'), c.obj([c.obj({ Type: 'OutputIntent', S: 'GTS_PDFX', OutputConditionIdentifier: PDFHexString.fromText('FOGRA39'), RegistryName: PDFHexString.fromText('http://www.color.org'), Info: PDFHexString.fromText('Coated FOGRA39'), DestOutputProfile: p })])); }
  return out.save();
}
