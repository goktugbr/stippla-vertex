import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { bounds, epsToPdf, isEps, psPart } from '../src/ps/run';

const enc = (s: string) => new TextEncoder().encode(s), eps = (body: string) => enc(`%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 0 0 100 100\n%%EndComments\n${body}\nshowpage\n%%EOF\n`);
const plain = (d: Uint8Array) => { const b = Buffer.from(d); let o = b.toString('latin1'); for (let i = 0; (i = b.indexOf('stream\n', i)) >= 0;) { if (b.subarray(i - 3, i).toString() !== 'end') try { o += inflateSync(b.subarray(i + 7)).toString('latin1'); } catch { /* sıkıştırılmamış */ } i += 7; } return o; };
const run = async (body: string) => { const r = await epsToPdf(eps(body)); return { ...r, t: plain(r.pdf) }; };
describe('EPS açma', () => {
  it('örnek dosya sonuna kadar okunur, mürekkep korunur', async () => { const d = new Uint8Array(readFileSync('tests/data/ornek.eps')), r = await epsToPdf(d), t = plain(r.pdf); expect(isEps(d)).toBe(true); expect(bounds(d)).toEqual([100, 200, 400, 400]); expect(r.stopped).toBeNull(); expect(t).toMatch(/0?\.8 0?\.65 0?\.55 0?\.2 k/); });
  it('ikili başlıklı dosyada PostScript bölümünü bulur', () => { const p = eps('0 0 10 10 rectfill'), d = new Uint8Array(30 + p.length + 5), v = new DataView(d.buffer); d.set([0xc5, 0xd0, 0xd3, 0xc6]); v.setUint32(4, 30, true); v.setUint32(8, p.length, true); d.set(p, 30); expect(psPart(d)).toEqual(p); expect(isEps(d)).toBe(true); expect(isEps(enc('%PDF-1.7'))).toBe(false); });
  it('restore, save sonrasındaki sözlük değişikliklerini geri alır', async () => { const r = await run('/n 1 def /yeni 0 def 80 { save /n n 1 add def /sonra 5 def restore } repeat n 1 ne {limitcheck} if /sonra where {pop limitcheck} if 0 0 0 1 setcmykcolor 0 0 10 10 rectfill'); expect(r.stopped).toBeNull(); });
  it('gsave içindeki değişiklik grestore ile geri gelmez', async () => { expect((await run('/n 1 def gsave /n 2 def grestore n 2 ne {limitcheck} if')).stopped).toBeNull(); });
  it('sonsuz döngü durdurulur', async () => { const r = await epsToPdf(eps('0 0 10 10 rectfill {} loop'), 1e5); expect(r.stopped).toBeTruthy(); });
  it('hata olsa da çizilen bölüm açılır', async () => { const r = await run('1 0 0 0 setcmykcolor 0 0 10 10 rectfill boyle_bir_sey_yok'); expect(r.stopped).toMatch(/undefined/); expect(r.t).toMatch(/1 0 0 0 k/); });
});
