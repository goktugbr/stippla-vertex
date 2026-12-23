// Görseller.
import type { Store } from './store';
import { uid } from './types';
const bitmaps = new WeakMap<Uint8Array, { bm: ImageBitmap | null; p: Promise<ImageBitmap> }>();
export class Media {
  constructor(private s: Store, private onload: () => void) { }
  bitmap(id: string): Promise<ImageBitmap> { const a = this.s.assets.get(id)!; let b = bitmaps.get(a.data); if (!b) { const p = createImageBitmap(new Blob([a.data as BlobPart], { type: a.mime })); b = { bm: null, p }; bitmaps.set(a.data, b); p.then(x => { b!.bm = x; this.onload(); }, () => { }); } return b.p; }
  image = (id: string): CanvasImageSource | null => { const a = this.s.assets.get(id); if (!a) return null; const b = bitmaps.get(a.data); if (b?.bm) return b.bm; void this.bitmap(id).catch(() => { }); return null; };
  async addImage(data: Uint8Array, mime: string) { const id = uid(); this.s.assets.set(id, { mime, data }); try { const b = await this.bitmap(id); return { id, w: b.width, h: b.height }; } catch (e) { this.s.assets.delete(id); throw e; } }
  all = () => Promise.all([...this.s.assets.keys()].map(k => this.bitmap(k).catch(() => null)));
}
