import { describe, expect, it } from 'vitest';
import { table } from '../src/i18n';
import { fmt, parse, setNumLang } from '../src/units';
import { flat, inside, mapSub, subBox, subsBox } from '../src/geom';
import { box, mkPath, mkGroup, solid, STYLE, xf, base } from '../src/items';
import { liveSubs, parseD, toD } from '../src/shapes';
import { boolean, cut, dropPts, join, offset, outlineStroke, simplify, align, distribute, reorder, compound, release } from '../src/ops';
import { newBoard, newDoc, Store } from '../src/store';
import { pack, unpack } from '../src/io';
import { toPdf } from '../src/pdfout';
import { toSvg } from '../src/svg';
import { density } from '../src/density';
import type { Item, Path, Text } from '../src/types';

const rect = (x: number, y: number, w: number, h: number): Path => { const l = { k: 'rect' as const, w, h, r: 0, m: [1, 0, 0, 1, x, y] as [number, number, number, number, number, number] }; return { ...mkPath(liveSubs(l), { ...STYLE, stroke: null }), live: l }; };
const area = (e: Item) => { const p = e as Path; return Math.abs(p.subs.reduce((a, s) => { const q = flat(s, 0.01); let A = 0; q.forEach((c, i) => { const d = q[(i + 1) % q.length]; A += c[0] * d[1] - d[0] * c[1]; }); return a + A / 2; }, 0)); };
const store = (...l: Item[]) => { const s = new Store(), d = newDoc([newBoard('1', 600, 400)], 'Katman'); d.layers[0].items = l; s.open(d, new Map(), null, ''); return s; };

describe('dil', () => {
  it('her metin üç dilde', () => { for (const [k, v] of Object.entries(table)) { expect(v.length, k).toBe(3); for (const x of v) expect(x.trim(), k).not.toBe(''); } });
  it('başka ürün adı yok', () => { expect(JSON.stringify(table)).not.toMatch(/adobe|illustrator|photoshop|indesign|acrobat|affinity|inkscape|corel|figma|krita/i); });
});
describe('birim', () => { it('hesap ve çeviri', () => { setNumLang('en-GB'); expect(parse('10', 'mm')).toBeCloseTo(720 / 25.4); expect(parse('1 in', 'mm')).toBeCloseTo(72); expect(parse('10+5', 'pt')).toBeCloseTo(15); expect(parse('2,5 cm', 'mm')).toBeCloseTo(1800 / 25.4); expect(parse('x', 'mm')).toBeNull(); expect(fmt(72, 'mm')).toBe('25.4 mm'); }); });
describe('yol', () => {
  it('SVG yolu gidip gelir', () => { const d = 'M10 10L50 10C60 10 70 20 70 30Z M5 5L9 9'; expect(toD(parseD(d))).toBe('M10 10L50 10C60 10 70 20 70 30ZM5 5L9 9'); });
  it('bağıl, yay ve bitişik sayılar', () => { const b = subsBox(parseD('m10-10h20v20h-20z')); expect(b).toEqual([10, -10, 30, 10]); const c = subsBox(parseD('M0 50A50 50 0 11100 50A50 50 0 110 50Z')); c.forEach((v, i) => expect(v).toBeCloseTo([0, 0, 100, 100][i], 1)); });
  it('eğri sınırı tam', () => { const b = subBox(parseD('M0 0C0 100 100 100 100 0')[0]); expect(b[3]).toBeCloseTo(75); });
  it('içinde mi: delik', () => { const s = [...parseD('M0 0H100V100H0Z'), ...parseD('M25 25H75V75H25Z')]; expect(inside(s, [50, 50], 'evenodd')).toBe(false); expect(inside(s, [10, 10], 'evenodd')).toBe(true); });
  it('dönmüş dikdörtgenin yarıçapı ölçeklenmez', () => { const r = rect(0, 0, 100, 50); (r.live as { r: number }).r = 10; const q = xf(r, [2, 0, 0, 1, 0, 0], false); expect(q.live).toMatchObject({ w: 200, h: 50, r: 10 }); });
});
describe('yol işlemleri', () => {
  const a = rect(0, 0, 100, 100), b = rect(50, 50, 100, 100);
  it('boolean alanları', () => { expect(area(boolean([a, b], 'unite')!)).toBeCloseTo(17500, 0); expect(area(boolean([a, b], 'intersect')!)).toBeCloseTo(2500, 0); expect(area(boolean([a, b], 'subtract')!)).toBeCloseTo(7500, 0); expect(area(boolean([a, b], 'exclude')!)).toBeCloseTo(15000, 0); const d = boolean([a, b], 'divide')!; expect(d.t).toBe('group'); expect((d as { kids: Item[] }).kids.length).toBe(3); expect(boolean([a, rect(500, 0, 5, 5)], 'intersect')).toBeNull(); });
  it('ötele', () => { expect(box(offset(a, 10)!).map(Math.round)).toEqual([-10, -10, 110, 110]); expect(box(offset(a, -10)!).map(Math.round)).toEqual([10, 10, 90, 90]); });
  it('çizgiyi yola çevir', () => { const l = mkPath(parseD('M0 0H100'), { ...STYLE, fill: null, sw: 10 }), r = outlineStroke(l)!; expect(box(r).map(Math.round)).toEqual([0, -5, 100, 5]); });
  it('birleştir, kes, sil', () => { const o = { ...STYLE, fill: null }, r = join([mkPath(parseD('M0 0L50 0'), o), mkPath(parseD('M52 0L100 40'), o)])!; expect(r.subs.length).toBe(1); expect(r.subs[0].c).toBe(false); expect(join([r])!.subs[0].c).toBe(true); const c = cut(a, new Set(['0:0'])) as Path; expect(c.subs[0].c).toBe(false); expect(c.subs[0].p.length).toBe(30); expect((dropPts(a, new Set(['0:0'])) as Path).subs[0].p.length).toBe(18); });
  it('sadeleştir', () => { let d = 'M0 0'; for (let i = 1; i <= 100; i++) d += `L${i} ${10 * Math.sin(i / 16)}`; const r = simplify(mkPath(parseD(d), STYLE), 0.5) as Path; expect(r.subs[0].p.length / 6).toBeLessThan(20); });
  it('bileşik yol', () => { const c = compound([a, b])!; expect(c.subs.length).toBe(2); expect((release(c) as Item[]).length).toBe(2); });
  it('hizala, dağıt, sırala', () => { const l = [rect(0, 0, 10, 10), rect(30, 5, 10, 10), rect(100, 9, 10, 10)], m = align(l, 't', [0, 0, 110, 19]); expect(l.map(e => box(m.get(e.id)!)[1])).toEqual([0, 0, 0]); const d = distribute(l, false); expect(box(d.get(l[1].id)!)[0]).toBeCloseTo(50); expect(reorder(l, new Set([l[0].id]), 'front').map(e => l.indexOf(e as Path))).toEqual([1, 2, 0]); });
});
describe('belge', () => {
  it('geri al, seçim ve boşalan grup', () => { const a = rect(0, 0, 10, 10), g = mkGroup([rect(0, 0, 5, 5)]), s = store(a, g); s.select([a.id]); s.mapSel(e => xf(e, [1, 0, 0, 1, 5, 0])); expect(box(s.get(a.id)!)[0]).toBe(5); s.undo(); expect(box(s.get(a.id)!)[0]).toBe(0); s.redo(); expect(box(s.get(a.id)!)[0]).toBe(5); s.select([g.kids[0].id]); s.mapSel(() => null); expect(s.get(g.id)).toBeUndefined(); s.undo(); expect(s.get(g.id)).toBeDefined(); });
  it('dosya gidip gelir, kullanılmayan görsel atılır', async () => { const s = store({ t: 'img', ...base(), asset: 'x', w: 1, h: 1, m: [1, 0, 0, 1, 0, 0] }, rect(0, 0, 1 / 3, 1)); s.assets.set('x', { mime: 'image/png', data: new Uint8Array([1, 2]) }).set('y', { mime: 'image/png', data: new Uint8Array([3]) }); const r = unpack(await pack(s.doc, s.assets)); expect([...r.assets.keys()]).toEqual(['x']); expect(r.doc.layers[0].items.length).toBe(2); expect(() => unpack(new Uint8Array([1, 2, 3]))).toThrow(); });
});
describe('dışa aktarma', () => {
  it('SVG kaçışları ve geçiş', () => { const e = { ...rect(0, 0, 10, 10), fill: { k: 'lin' as const, stops: [{ o: 0, c: '#ff0000', a: 1 }, { o: 1, c: '#0000ff', a: 0.5 }], m: [10, 0, 0, 10, 0, 0] as never } }, x = { t: 'text', ...base(), ...STYLE, stroke: null, text: 'a<b & "c"', m: [1, 0, 0, 1, 0, 0], font: 'Inter', wt: 400, it: false, size: 10, lead: 1.2, track: 0, align: 'l' } as Text, s = toSvg(store(e, x).doc.layers, [0, 0, 10, 10], { assets: new Map() }); expect(s).toContain('a&lt;b &amp; &quot;c&quot;'); expect(s).toContain('linearGradient'); expect(s).toContain('stop-opacity="0.5"'); });
  it('PDF sayfaları gerçek ölçüde', async () => { const s = store(rect(0, 0, 50, 50), { ...rect(10, 10, 50, 50), o: 0.5, stroke: solid('#000000') }), d = await toPdf(s.doc, [...s.doc.boards, newBoard('2', 100, 50)], new Map()); const { PDFDocument } = await import('pdf-lib'), p = await PDFDocument.load(d); expect(p.getPageCount()).toBe(2); expect(p.getPage(0).getSize()).toEqual({ width: 600, height: 400 }); });
  it('PNG çözünürlüğü', () => { const p = new Uint8Array(60); p.set([0x89, 0x50, 0x4e, 0x47]); const d = density(p, 300); expect(d.length).toBe(81); expect(new DataView(d.buffer).getUint32(41)).toBe(11811); });
  it('matris yoksa altyol aynı kalır', () => { const s = parseD('M1 2L3 4')[0]; expect(mapSub(s, [1, 0, 0, 1, 0, 0])).toEqual(s); });
});
