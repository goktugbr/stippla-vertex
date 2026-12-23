// Görsel dosyasına çözünürlük bilgisi.
const crc = (d: Uint8Array) => { let c = ~0; for (const b of d) { c ^= b; for (let k = 0; k < 8; k++) c = c & 1 ? c >>> 1 ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; };
/** Görsele gerçek ölçüsünü (dpi) yazar. */
export function density(d: Uint8Array, dpi: number): Uint8Array {
  if (d[0] === 0x89) { const c = new Uint8Array(21), v = new DataView(c.buffer), m = Math.round(dpi / 0.0254); v.setUint32(0, 9); c.set([112, 72, 89, 115], 4); v.setUint32(8, m); v.setUint32(12, m); c[16] = 1; v.setUint32(17, crc(c.subarray(4, 17))); const o = new Uint8Array(d.length + 21); o.set(d.subarray(0, 33)); o.set(c, 33); o.set(d.subarray(33), 54); return o; }
  if (d[0] === 0xff && d[6] === 0x4a && d[7] === 0x46) { const o = d.slice(); o[13] = 1; o[14] = o[16] = dpi >> 8; o[15] = o[17] = dpi & 255; return o; } return d;
}
