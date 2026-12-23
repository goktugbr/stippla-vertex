// Dışa aktarma penceresi: SVG, PDF, PNG, JPG, WebP.
import type { App } from './app';
import type { Media } from './assets';
import type { Board, Box, Layer, Sub, Text } from './types';
import { leaves, vboxOf } from './items';
import { dialog, h, row, segment, select, slider, toggle } from './ui';
import { t } from './i18n';
import { toSvg } from './svg';
import { outlines } from './text';
import { isCmyk } from './ink';
import { density } from './density';
import { raster } from './paint';
import { desktop, saveAs, writePath } from './platform';

type Format = 'svg' | 'pdf' | 'eps' | 'png' | 'jpg' | 'webp'; type Area = 'board' | 'all' | 'sel';
const last = { format: 'svg' as Format, dpi: 300, scale: 1, quality: 0.9, paths: false, clear: false, ink: null as boolean | null };
const MAX = 16000;
export interface Job { box: Box; name: string; color: string | null; layers: Layer[] }
/** Seçilenler, ait oldukları katman sırasıyla. */
export function jobs(A: App, area: Area, name: string): Job[] {
  const { s } = A, B = (b: Board, nm: string): Job => ({ box: [b.x, b.y, b.x + b.w, b.y + b.h], name: nm, color: b.color, layers: s.doc.layers });
  if (area === 'sel') { const l = s.picked; return [{ box: vboxOf(l), name, color: null, layers: [{ id: '', name: '', color: '', visible: true, locked: false, items: l }] }]; }
  if (area === 'board') return [B(s.B, name)]; return s.doc.boards.map((b, i) => B(b, `${name}-${String(i + 1).padStart(s.doc.boards.length > 9 ? 2 : 1, '0')}`));
}
export async function render(A: App, media: Media, j: Job, f: Format, o: typeof last): Promise<Uint8Array> {
  const u = A.s.doc.unit; if (f === 'svg') { let paths: Map<string, Sub[]> | undefined; if (o.paths) { paths = new Map(); for (const e of leaves(j.layers.flatMap(l => l.items))) if (e.t === 'text') paths.set(e.id, await outlines(e as Text)); } return new TextEncoder().encode(toSvg(j.layers, j.box, { assets: A.s.assets, unit: u === 'px' ? 'px' : 'pt', paths, back: j.color && j.color !== '#ffffff' ? j.color : null })); }
  if (f === 'pdf') { const { toPdf } = await import('./pdfout'); return toPdf({ ...A.s.doc, layers: j.layers }, [{ x: j.box[0], y: j.box[1], w: j.box[2] - j.box[0], h: j.box[3] - j.box[1], color: j.color }], A.s.assets, await pdfOpts(A, o, j.name)); }
  if (f === 'eps') { const { toEps } = await import('./epsout'); return toEps({ ...A.s.doc, layers: j.layers }, { x: j.box[0], y: j.box[1], w: j.box[2] - j.box[0], h: j.box[3] - j.box[1], color: j.color }, A.s.assets, { title: j.name, cmyk: inked(A, o) }); }
  await media.all(); const k = scaleFor(A, j, o), cv = raster(j.layers, j.box, k, media.image, f === 'jpg' ? j.color ?? '#ffffff' : o.clear ? null : j.color), b = await new Promise<Blob | null>(r => cv.toBlob(r, { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' }[f], o.quality)); if (!b) throw new Error('render'); return density(new Uint8Array(await b.arrayBuffer()), Math.round(k * 72));
}
const inked = (A: App, o: typeof last) => o.ink ?? isCmyk(A.s.doc);
export async function pdfOpts(A: App, o: typeof last, title: string) { const cmyk = inked(A, o); return { textPaths: o.paths, title, cmyk, icc: cmyk ? new Uint8Array(await (await fetch('icc/FOGRA39L_coated.icc')).arrayBuffer()) : null }; }
const scaleFor = (A: App, j: Job, o: typeof last) => Math.min(A.s.doc.unit === 'px' ? o.scale : o.dpi / 72, MAX / (j.box[2] - j.box[0]), MAX / (j.box[3] - j.box[1]));
export async function exportDialog(A: App & { busy(on: boolean): void }, media: Media, name: string) {
  const { s } = A, o = last; o.ink = null; let area = 'board' as Area; const body = h('div', { className: 'expd' }), pic = () => !['svg', 'pdf', 'eps'].includes(o.format);
  const draw = () => {
    const j = jobs(A, area, name)[0], px = h('span', { className: 'muted' }), size = () => { const z = scaleFor(A, j, o); px.textContent = `${Math.round((j.box[2] - j.box[0]) * z)} × ${Math.round((j.box[3] - j.box[1]) * z)} px`; }; size();
    body.replaceChildren(segment([['svg', 'SVG'], ['pdf', 'PDF'], ['eps', 'EPS'], ['png', 'PNG'], ['jpg', 'JPG'], ['webp', 'WebP']], o.format, v => { o.format = v; draw(); }), h('p', { className: 'muted' }, t(o.format === 'svg' ? 'svgNote' : o.format === 'pdf' ? 'pdfNote' : o.format === 'eps' ? 'epsNote' : 'picNote')),
      row(t('area'), select<Area>([['board', t('thisBoard')], ...(s.doc.boards.length > 1 ? [['all', `${t('everyBoard')} (${s.doc.boards.length})`] as [Area, string]] : []), ...(s.sel.size ? [['sel', t('onlySel')] as [Area, string]] : [])], area, v => { area = v; draw(); }, t('area'))),
      ...(pic() ? [row(t('resolution'), s.doc.unit === 'px' ? select([1, 2, 3, 4].map(v => [String(v), v + '×'] as [string, string]), String(o.scale), v => { o.scale = +v; size(); }, t('resolution')) : select([72, 96, 150, 300, 600].map(v => [String(v), v + ' dpi'] as [string, string]), String(o.dpi), v => { o.dpi = +v; size(); }, t('resolution'))), row('', px), ...(o.format !== 'png' ? [slider(t('quality'), o.quality * 100, 40, 100, 1, v => v + '%', v => { o.quality = v / 100; })] : []), ...(o.format !== 'jpg' && area !== 'sel' ? [toggle(t('transparent'), o.clear, v => { o.clear = v; })] : [])]
        : [...(o.format === 'pdf' || o.format === 'eps' ? [row(t('outColour'), segment([['rgb', t('rgbMode')], ['cmyk', t('cmykMode')]], inked(A, o) ? 'cmyk' : 'rgb', v => { o.ink = v === 'cmyk'; draw(); })), ...(inked(A, o) ? [h('p', { className: 'muted' }, t('cmykNote'))] : [])] : []), ...(o.format === 'eps' ? [] : [row(t('textAs'), segment([['t', t('asText')], ['p', t('asPaths')]], o.paths ? 'p' : 't', v => { o.paths = v === 'p'; }))])]));
  }; draw();
  if (await dialog(t('exportB'), [body], [{ label: t('cancel'), value: '' }, { label: t('exportB'), value: 'ok' }], 460) !== 'ok') return;
  const f = o.format, l = jobs(A, area, name), run = async (x: () => Promise<Uint8Array>) => { A.busy(true); await new Promise(r => setTimeout(r, 30)); try { return await x(); } finally { A.busy(false); } };
  try {
    if (f === 'pdf' && area === 'all') { if (await saveAs(name, 'pdf', 'PDF', () => run(async () => (await import('./pdfout')).toPdf(s.doc, s.doc.boards, s.assets, await pdfOpts(A, o, name))))) A.toast(t('saved')); return; }
    const r = await saveAs(l[0].name, f, f.toUpperCase(), () => run(() => render(A, media, l[0], f, o))); if (!r) return;
    for (const [i, j] of l.slice(1).entries()) { const d = await run(() => render(A, media, j, f, o)); if (desktop) await writePath(r.replace(/(-0*1)?\.[^.\\/]+$/, '') + `-${String(i + 2).padStart(l.length > 9 ? 2 : 1, '0')}.${f}`, d); else await saveAs(j.name, f, f, async () => d); } A.toast(t('saved'));
  } catch (e) { console.error(e); A.toast(t('errSave'), true); }
}
