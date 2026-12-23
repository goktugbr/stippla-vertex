// EPS → PDF: dosya başlığını çözer, yorumlayıcıyı çalıştırır. Arayüzü kilitlememek için worker'da da çalışır.
import { PDFDocument, PDFName } from 'pdf-lib';
import { File, PsError, Quit } from './core';
import { Drawer } from './draw';

export interface EpsPdf { pdf: Uint8Array; lossy: boolean; /** okuma yarıda kaldıysa nedeni */ stopped: string | null }
const text = (d: Uint8Array) => { let o = ''; for (let i = 0; i < d.length; i += 8192) o += String.fromCharCode(...d.subarray(i, i + 8192)); return o; };
/** Önizlemeli EPS'te PostScript bölümünü ayırır. */
export function psPart(d: Uint8Array): Uint8Array { if (d[0] === 0xc5 && d[1] === 0xd0 && d[2] === 0xd3 && d[3] === 0xc6) { const v = new DataView(d.buffer, d.byteOffset, d.length), a = v.getUint32(4, true); return d.subarray(a, a + v.getUint32(8, true)); } let i = 0; while (i < 1024 && !(d[i] === 37 && d[i + 1] === 33)) i++; return i < 1024 ? d.subarray(i) : d; }
export const isEps = (d: Uint8Array) => { const p = psPart(d); return p[0] === 37 && p[1] === 33; };
export function bounds(d: Uint8Array): [number, number, number, number] | null { const s = text(d.subarray(0, 65536)) + '\n' + text(d.subarray(Math.max(65536, d.length - 65536))), get = (k: string) => [...s.matchAll(new RegExp(`^%%${k}:\\s*(-?[\\d.]+)\\s+(-?[\\d.]+)\\s+(-?[\\d.]+)\\s+(-?[\\d.]+)`, 'gm'))].map(m => m.slice(1, 5).map(Number)).find(b => b[2] > b[0] && b[3] > b[1]), b = get('HiResBoundingBox') ?? get('ExactBoundingBox') ?? get('BoundingBox'); return b ? b as [number, number, number, number] : null; }
export async function epsToPdf(raw: Uint8Array, limit = 4e8): Promise<EpsPdf> {
  const d = psPart(raw); if (d[0] !== 37 || d[1] !== 33) throw new Error('format'); const doc = await PDFDocument.create(), known = bounds(d), D = new Drawer(doc, known ?? [0, 0, 612, 792]); D.limit = limit; let stopped: string | null = null;
  try { D.run(new File(d)); } catch (e) { if (e instanceof PsError || e instanceof RangeError) stopped = e.message; else if (e instanceof Quit) { if (D.steps > D.limit) stopped = 'limit'; } else if (e instanceof Error) throw e; }
  if (!stopped && D.empty && D.last) stopped = D.last.message; if (D.empty) { const i = text(d).indexOf('%PDF-'); if (i >= 0) return { pdf: d.slice(i), lossy: true, stopped: null }; if (stopped) throw new Error('eps ' + stopped); }
  const b = known ?? (D.size ? [0, 0, ...D.size] : D.box), page = doc.addPage([b[2] - b[0], b[3] - b[1]]), S = D.sheet, c = doc.context; page.node.set(PDFName.of('MediaBox'), c.obj(b as never)); const bytes = S.bytes; page.node.set(PDFName.of('Resources'), S.res); page.node.set(PDFName.of('Contents'), c.register(c.flateStream(bytes)));
  return { pdf: await doc.save({ updateFieldAppearances: false }), lossy: D.lossy || !!stopped, stopped };
}
