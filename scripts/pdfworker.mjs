// pdf.js çalışanı bütün renkleri RGB'ye çevirir. Burada özgün CMYK oranları rengin arkasına eklenir: "#rrggbb|c,m,y,k".
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const at = p => fileURLToPath(new URL('../' + p, import.meta.url));
export async function pdfWorker() {
  const src = at('node_modules/pdfjs-dist/build/pdf.worker.mjs'), out = at('node_modules/.stippla/pdf.worker.mjs'), ver = JSON.parse(readFileSync(at('node_modules/pdfjs-dist/package.json'), 'utf8')).version, tag = `// ${ver} yama 1\n`;
  if (existsSync(out) && readFileSync(out, 'utf8').startsWith(tag)) return out;
  let s = readFileSync(src, 'utf8');
  const put = (a, b) => { if (s.split(a).length !== 2) throw new Error('pdf.js değişmiş, yama uymuyor: ' + a.slice(0, 60)); s = s.replace(a, () => b); };
  put('class ColorSpace {\n', `const inkTail = (cs, src, at) => {
  if (cs.name === "Alternate") { const b = new Float32Array(cs.base.numComps); cs.tintFn(src, at, b, 0); return inkTail(cs.base, b, 0); }
  return cs.numComps === 4 && (cs.name === "DeviceCMYK" || cs.name === "ICCBased") ? "|" + Array.from({ length: 4 }, (_, i) => Math.max(0, Math.min(1, src[at + i]))).join() : "";
};
class ColorSpace {\n`);
  put('return Util.makeHexColor(buffer[0], buffer[1], buffer[2]);', 'return Util.makeHexColor(buffer[0], buffer[1], buffer[2]) + inkTail(this, src, srcOffset);');
  put('return Util.makeHexColor(color >> 16, color >> 8 & 0xff, color & 0xff);', 'return Util.makeHexColor(color >> 16, color >> 8 & 0xff, color & 0xff) + inkTail(this, src, srcOffset);');
  put('    const background = dict.has("Background") ? cs.getRgbHex(', '    for (const q of colorStops) { ratio[0] = t0 + q[0] * (t1 - t0); fn(ratio, 0, comps, 0); q[1] += inkTail(cs, comps, 0); }\n    const background = dict.has("Background") ? cs.getRgbHex(');
  mkdirSync(at('node_modules/.stippla'), { recursive: true }); writeFileSync(out, tag + s); return out;
}
