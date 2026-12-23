import type { Unit } from './types';
export const PT: Record<Unit, number> = { mm: 72 / 25.4, cm: 720 / 25.4, in: 72, pt: 1, px: 1 };
export let numLang = 'en'; export const setNumLang = (l: string) => { numLang = l; };
const DEC: Record<Unit, number> = { mm: 2, cm: 3, in: 3, pt: 2, px: 2 };
export const num = (v: number, d = 2) => (Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toLocaleString(numLang, { maximumFractionDigits: d, useGrouping: false });
export const fmt = (pt: number, u: Unit, unit = true) => num(pt / PT[u], DEC[u]) + (unit ? ' ' + u : '');
/** "120", "12,5 cm", "210/2", "100+5" → punto. Birim yazılmazsa u. */
export function parse(s: string, u: Unit): number | null { const r = calc(s, x => x ? PT[x as Unit] ?? null : null, PT[u]); return r; }
export const parseNum = (s: string): number | null => calc(s.replace(/[%°]/g, ''), () => null, 1);
function calc(src: string, unit: (u: string) => number | null, def: number): number | null {
  const k = src.toLowerCase().replace(/,/g, '.').match(/\d*\.?\d+|\d+\.|[a-z"]+|[-+*/()]/g); if (!k || k.join('') !== src.toLowerCase().replace(/,/g, '.').replace(/\s/g, '')) return null; let i = 0, bad = false;
  // [değer, uzunluk mu]
  type V = [number, boolean]; const len = (v: V) => v[1] ? v[0] : v[0] * def;
  const atom = (): V => { const t = k[i++]; if (t === '-') { const v = atom(); return [-v[0], v[1]]; } if (t === '(') { const v = sum(); if (k[i++] !== ')') bad = true; return v; } const v = parseFloat(t); if (isNaN(v)) { bad = true; return [0, false]; } if (i < k.length && /^[a-z"]/.test(k[i])) { const m = unit(k[i] === '"' ? 'in' : k[i]); i++; if (m === null) bad = true; return [v * (m ?? 1), true]; } return [v, false]; };
  const prod = (): V => { let v = atom(); while (k[i] === '*' || k[i] === '/') { const o = k[i++], w = atom(); if (w[1]) { if (o === '/' || v[1]) bad = true; } v = o === '*' ? [v[0] * w[0], v[1] || w[1]] : [v[0] / w[0], v[1]]; } return v; };
  const sum = (): V => { let v = prod(); while (k[i] === '+' || k[i] === '-') { const o = k[i++], w = prod(); v = [len(v) + (o === '+' ? 1 : -1) * len(w), true]; } return v; };
  const v = len(sum()); return bad || i < k.length || !isFinite(v) ? null : v;
}
