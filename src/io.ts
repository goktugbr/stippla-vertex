// .stpvertex: zip içinde doc.json + assets/.
import { strFromU8, strToU8, unzipSync, zip } from 'fflate';
import type { Asset, Doc, Item } from './types';
import { leaves } from './items';
import { inksIn, learnInks, type Ink } from './ink';

const round = (_k: string, v: unknown) => typeof v === 'number' ? Math.round(v * 1e5) / 1e5 : v;
const texts = new WeakMap<object, string>();
/** Öğe değişmezdir: metni bir kez üretilir, sonraki kayıtlar yalnız yenileri yazar. */
const elText = (e: Item) => { let t = texts.get(e); if (!t) texts.set(e, t = JSON.stringify(e, round)); return t; };
const withList = (o: object, key: string, list: string[]) => `${JSON.stringify(o, round).slice(0, -1)},"${key}":[${list.join(',')}]}`;
export async function pack(doc: Doc, assets: Map<string, Asset>): Promise<Uint8Array> {
  const used = new Set(leaves(doc.layers.flatMap(l => l.items)).flatMap(e => e.t === 'img' ? [e.asset] : [])), files: Record<string, [Uint8Array, { level: 0 | 6 }]> = {}, meta: Record<string, string> = {};
  for (const id of used) { const a = assets.get(id); if (a) { files['assets/' + id] = [a.data, { level: 0 }]; meta[id] = a.mime; } }
  const { layers, ...rest } = doc, body = layers.map(({ items, ...l }) => withList(l, 'items', items.map(elText))), inks = inksIn([...body, JSON.stringify(rest)]); files['doc.json'] = [strToU8(withList({ app: 'stippla-vertex', ...rest, ...(Object.keys(inks).length && { inks }), assets: meta }, 'layers', body)), { level: 6 }];
  return new Promise((ok, no) => zip(files, { consume: false }, (e, d) => e ? no(e) : ok(d)));
}
export function unpack(data: Uint8Array): { doc: Doc; assets: Map<string, Asset> } {
  const z = unzipSync(data), raw = z['doc.json']; if (!raw) throw new Error('format');
  const text = strFromU8(raw), first = JSON.parse(text), known = first.inks ? learnInks(text, first.inks as Record<string, Ink>) : text;
  const { app, assets: meta, inks: _, ...doc } = known === text ? first : JSON.parse(known); if (app !== 'stippla-vertex' || doc.v !== 1 || !doc.boards?.length || !doc.layers?.length) throw new Error('format');
  const assets = new Map<string, Asset>(); for (const [id, mime] of Object.entries(meta as Record<string, string>)) if (z['assets/' + id]) assets.set(id, { mime, data: z['assets/' + id] });
  return { doc, assets };
}
export const IMG: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp' };
export const extOf = (n: string) => n.split('.').pop()!.toLowerCase();
/** Kurtarma dosyası: kaydedilmemiş belgelerin hepsi. */
export interface Kept { name: string; path: string | null; doc: Doc; assets: Map<string, Asset> }
export async function packAll(l: Kept[]): Promise<Uint8Array> { const f: Record<string, [Uint8Array, { level: 0 }]> = {}, list: { name: string; path: string | null }[] = []; for (const [i, d] of l.entries()) { f[`${i}.stpvertex`] = [await pack(d.doc, d.assets), { level: 0 }]; list.push({ name: d.name, path: d.path }); } f['list.json'] = [strToU8(JSON.stringify(list)), { level: 0 }]; return new Promise((ok, no) => zip(f, { consume: false }, (e, d) => e ? no(e) : ok(d))); }
export function unpackAll(d: Uint8Array): Kept[] { const z = unzipSync(d); if (!z['list.json']) return [{ name: '', path: null, ...unpack(d) }]; return (JSON.parse(strFromU8(z['list.json'])) as { name: string; path: string | null }[]).map((x, i) => ({ ...x, ...unpack(z[`${i}.stpvertex`]) })); }
