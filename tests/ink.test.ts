import { describe, expect, it } from 'vitest';
import { inkHex, inkOf, inkPixels, inkRgb, learnInks, setMode, snapInk, toInk } from '../src/ink';
import { newBoard, newDoc } from '../src/store';
import { pack, unpack } from '../src/io';
import { toPdf } from '../src/pdfout';
import { mkPath, STYLE } from '../src/items';
import { liveSubs } from '../src/shapes';
import { inflateSync } from 'node:zlib';

const plain = (d: Uint8Array) => { const b = Buffer.from(d); let o = b.toString('latin1'); for (let i = 0; (i = b.indexOf('stream\n', i)) >= 0;) { if (b.subarray(i - 3, i).toString() === 'end') { i += 7; continue; } try { o += inflateSync(b.subarray(i + 7)).toString('latin1'); } catch { /* sıkıştırılmamış */ } i += 7; } return o; };
describe('CMYK', () => {
  it('siyah ve beyaz tam, griler yalnız siyahla', () => { expect(toInk('#000000')).toEqual([0, 0, 0, 1]); expect(toInk('#ffffff')).toEqual([0, 0, 0, 0]); expect(inkHex([0, 0, 0, 1])).toBe('#000000'); const g = toInk('#808080'); expect(g.slice(0, 3)).toEqual([0, 0, 0]); expect(inkRgb(g)[0]).toBeGreaterThan(120); expect(inkRgb(g)[0]).toBeLessThan(136); });
  it('gidip gelen renk yerinde kalır', () => { for (const c of ['#d6402b', '#4d9a4f', '#f2c230', '#8a5a34']) { const q = inkRgb(toInk(c)), n = parseInt(c.slice(1), 16); [n >> 16 & 255, n >> 8 & 255, n & 255].forEach((v, i) => expect(Math.abs(v - q[i]), c + ' ' + q.join()).toBeLessThan(24)); } });
  it('her karışım kendi adını alır', () => { const l = Array.from({ length: 60 }, (_, i) => [0.5, 0.4, 0.4, 0.5 + i / 1000] as const), h = l.map(inkHex); expect(new Set(h).size).toBe(60); h.forEach((x, i) => expect(inkOf(x)[3]).toBeCloseTo(l[i][3], 3)); });
  it('dosyada saklanır, çakışan ad değişir', async () => {
    const c = inkHex([0.123, 0.9, 0.31, 0.02]), d = setMode(newDoc([newBoard('1', 100, 100)], 'K'), true); d.layers[0].items = [{ ...mkPath(liveSubs({ k: 'rect', w: 50, h: 50, r: 0, m: [1, 0, 0, 1, 0, 0] }), { ...STYLE, stroke: null, fill: { k: 'solid', c } }) }]; const r = unpack(await pack(d, new Map())).doc; expect(r.mode).toBe('cmyk'); expect('inks' in r).toBe(false); expect(JSON.stringify(r)).toContain(c);
    const x = learnInks(`{"c":"${c}"}`, { [c]: [0.9, 0.1, 0.1, 0.1] }), n = x.slice(6, 13); expect(n).not.toBe(c); expect(inkOf(n)).toEqual([0.9, 0.1, 0.1, 0.1]);
    const p = plain(await toPdf(d, d.boards, new Map())); expect(p).toContain('0.123 0.9 0.31 0.02 k'); expect(p).toContain('/DeviceCMYK'); expect(p).not.toContain('DeviceRGB'); expect(p).not.toMatch(/ rg\b/);
    const q = plain(await toPdf(d, d.boards, new Map(), { cmyk: false })); expect(q).not.toContain('DeviceCMYK');
  });
  it('görsel pikseli tablodaki renkle aynı', () => { const o = inkPixels(new Uint8ClampedArray([214, 64, 43, 255, 0, 0, 0, 255, 255, 255, 255, 255])), k = toInk('#d6402b'); k.forEach((v, i) => expect(Math.abs(o[i] / 255 - v)).toBeLessThan(0.02)); expect([...o.slice(4, 8)]).toEqual([0, 0, 0, 255]); expect(o.slice(8, 12).every(v => v === 0)).toBe(true); });
  it('moda geçiş swatch ve yüzeyi de çevirir', () => { const d = setMode(newDoc([newBoard('1', 9, 9)], 'K'), true); for (const c of d.swatches) expect(snapInk(c)).toBe(c); expect(setMode(d, false).mode).toBeUndefined(); });
});
