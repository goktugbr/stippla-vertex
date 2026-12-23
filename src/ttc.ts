/** Yazı tipi koleksiyonundan (.ttc) tek yazı tipini ayrı dosya olarak çıkarır. */
export function ttcFace(d: Uint8Array, index: number): Uint8Array {
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength); if (v.getUint32(0) !== 0x74746366 || index >= v.getUint32(8)) throw new Error('ttc');
  const at = v.getUint32(12 + index * 4), n = v.getUint16(at + 4), head = 12 + n * 16, pad = (x: number) => x + 3 & ~3; let size = head;
  for (let i = 0; i < n; i++) size += pad(v.getUint32(at + 12 + i * 16 + 12));
  const o = new Uint8Array(size), w = new DataView(o.buffer); o.set(d.subarray(at, at + head)); let p = head;
  for (let i = 0; i < n; i++) { const r = 12 + i * 16, off = v.getUint32(at + r + 8), len = v.getUint32(at + r + 12); o.set(d.subarray(off, off + len), p); w.setUint32(r + 8, p); p += pad(len); }
  return o;
}
