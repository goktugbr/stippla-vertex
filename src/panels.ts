// Sağ paneller: özellikler, açılan paneller, katmanlar.
import { colourText } from './ink';
import type { Editor } from './editor';
import type { PanelId } from './app';
import { byPoint } from './app';
import type { Arrow, Blend, Item, Layer, Paint, Path, Pt, Style, Text } from './types';
import { lang, t, type Key } from './i18n';
import { h, icon, pop, row, segment, select, slider, toggle, tool, type Item as MenuItem } from './ui';
import type { Icon } from './icons';
import { chip, picker } from './colour';
import { lenField, numField, UNITS } from './dialogs';
import { boxOf, leaves, solid, xf } from './items';
import { ap, around, inv, mul, moveM, rotM } from './geom';
import { convert, cut, dropPts, type Align, type Bool } from './ops';
import { withLive } from './shapes';
import { frame } from './tools';
import { fonts } from './text';
import { newLayer } from './store';
import { boardSec } from './boards';
import { ib, lab, pair, same, sec } from './parts';

const BLENDS: [Blend, Key][] = [['normal', 'b_normal'], ['multiply', 'b_multiply'], ['screen', 'b_screen'], ['overlay', 'b_overlay'], ['darken', 'b_darken'], ['lighten', 'b_lighten'], ['color-dodge', 'b_dodge'], ['color-burn', 'b_burn'], ['hard-light', 'b_hard'], ['soft-light', 'b_soft'], ['difference', 'b_difference'], ['exclusion', 'b_exclusion'], ['hue', 'b_hue'], ['saturation', 'b_saturation'], ['color', 'b_color'], ['luminosity', 'b_luminosity']];
const ARROWS: Arrow[] = ['none', 'arrow', 'open', 'dot', 'tick', 'bar'];
type Rows = (Node | false | null)[];
export const kindOf = (e: Item) => e.t === 'group' ? t(e.clip ? 'clipN' : 'groupN') : e.t === 'text' ? t('text') : e.t === 'img' ? t('image') : e.live ? t(({ rect: 'rect', ellipse: 'ellipse', poly: 'polygon', star: 'star' } as const)[e.live.k]) : e.subs.length === 1 && !e.subs[0].c && e.subs[0].p.length === 12 ? t('line') : t('path');
export const kindName = (e: Item) => e.name || (e.t === 'text' && e.text.split('\n')[0].slice(0, 40)) || kindOf(e);
/** Seçili çapa sayısı. */
export const points = (E: Editor) => byPoint(E.tool) ? [...E.s.pts.values()].reduce((a, k) => a + k.size, 0) : 0;

export function paintPop(E: Editor, f: 'fill' | 'stroke', at: Element) {
  const l = E.styled(), cur = l.length ? l[l.length - 1][f] : E.p.style[f]; E.p.active = f; E.save();
  pop(at, picker(cur, () => E.s.doc.swatches, (g, tag) => E.paintSet(f, g, tag ? f + tag : ''), () => E.s.seal(), c => { if (!E.s.doc.swatches.includes(c)) E.s.set({ swatches: [...E.s.doc.swatches, c] }); }, f === 'stroke'));
}
function paintRow(E: Editor, f: 'fill' | 'stroke', p: Paint | null, mixed: boolean) { return h('button', { className: 'prow', 'data-k': f, onclick: (e: Event) => paintPop(E, f, e.currentTarget as Element) }, mixed ? h('span', { className: 'chip2 mix' }) : chip(p), h('span', {}, mixed ? t('mixed') : !p ? t('none') : p.k === 'solid' ? colourText(p.c) : t(p.k === 'lin' ? 'linear' : 'radial'))); }

/** Seçimin referans noktasına göre yeri, boyutu ve açısı. */
export function xform(E: Editor) {
  const s = E.s, l = s.picked, B = s.B, b = boxOf(l), fr = frame(l), one = l[0], ang = fr && l.length === 1 ? Math.atan2(fr.m[1], fr.m[0]) : 0, turned = Math.abs(ang) > 1e-6 && !!fr, m = turned ? fr!.m : [1, 0, 0, 1, 0, 0] as Path['live'] extends infer _ ? typeof fr extends null ? never : [number, number, number, number, number, number] : never, q = turned ? fr!.b : b;
  const rx = (E.p.ref % 3) / 2, ry = Math.floor(E.p.ref / 3) / 2, r: Pt = [q[0] + (q[2] - q[0]) * rx, q[1] + (q[3] - q[1]) * ry], at = ap(m, ...r), w = (q[2] - q[0]) * Math.hypot(m[0], m[1]), hh = (q[3] - q[1]) * Math.hypot(m[2], m[3]), x = at[0] - B.x, y = at[1] - B.y;
  const mv = (dx: number, dy: number) => s.mapSel(e => xf(e, moveM(dx, dy)));
  const size = (nw: number, nh: number) => {
    let sx = w > 1e-6 ? nw / w : 1, sy = hh > 1e-6 ? nh / hh : 1; if (E.ratio) { if (nw !== w) sy = sx; else sx = sy; }
    if (l.length === 1 && one.t === 'text') { const k = nw !== w ? sx : sy; if (one.w && nw !== w) { s.mapSel(e => { const c = e as Text; return { ...c, w: c.w! * k, m: mul(c.m, moveM(c.w! * (1 - k) * rx, 0)) }; }); return; } sx = sy = k; }
    const M = mul(m, mul(around(r, [sx, 0, 0, sy, 0, 0]), inv(m))); s.mapSel(e => xf(e, M, E.p.scaleSw));
  };
  return { x, y, w, h: hh, ang: -ang * 180 / Math.PI || 0, setX: (v: number) => mv(v - x, 0), setY: (v: number) => mv(0, v - y), setW: (v: number) => size(v, hh), setH: (v: number) => size(w, v), turn: (v: number) => { const k = around(at, rotM(-v * Math.PI / 180 - ang)); s.mapSel(e => xf(e, k)); } };
}
export const refGrid = (E: Editor) => h('div', { className: 'refg', role: 'radiogroup', 'aria-label': t('refPt') }, ...Array.from({ length: 9 }, (_, i) => h('button', { title: t('refPt'), role: 'radio', 'aria-label': `${t('refPt')} ${i + 1}`, 'aria-checked': String(E.p.ref === i), onclick: () => { E.p.ref = i; E.save(); E.ui(); } })));

// ---------- bölümler ----------
const transformSec = (E: Editor) => {
  const X = xform(E), u = () => E.s.doc.unit; return sec(t('transform'), h('div', { className: 'xf' }, refGrid(E), h('div', { className: 'xfg' }, lab('X', lenField('X', X.x, u, X.setX, { k: 'x' })), lab(t('wS'), lenField(t('width'), X.w, u, X.setW, { min: 0.001, k: 'w' })), lab('Y', lenField('Y', X.y, u, X.setY, { k: 'y' })), lab(t('hS'), lenField(t('height'), X.h, u, X.setH, { min: 0.001, k: 'h' })), lab('∠', numField(t('angle'), X.ang, X.turn, { suffix: '°', k: 'ang' })), h('div', { className: 'btns' }, ib('link', 'keepRatio', () => { E.ratio = !E.ratio; E.ui(); }, false, E.ratio), ib('flip', 'flipH', () => E.run('flipH')), h('span', { className: 'r90' }, ib('flip', 'flipV', () => E.run('flipV')))))));
};
/** Canlı şeklin ya da çizim aracının ayarları. */
export function shapeRows(E: Editor): Node[] {
  const s = E.s, l = s.picked, u = () => s.doc.unit, T = E.tool, P = E.p, e = l.length === 1 && l[0].t === 'path' ? l[0] : null, v = e?.live, set = (x: NonNullable<Path['live']>) => s.mapSel(k => withLive(k as Path, x)), ch = (f: () => void) => { f(); E.save(); };
  const len = (n: string, val: number, f: (v: number) => void, k: string) => row(n, lenField(n, val, u, f, { min: 0, k })), num = (n: string, val: number, f: (v: number) => void, k: string, o = {}) => row(n, numField(n, val, f, { min: 3, max: 60, int: true, k, ...o })), pc = { min: 1, max: 100, suffix: '%', int: false };
  if (v?.k === 'rect') return [len(t('corners'), v.r, r => set({ ...v, r: Math.min(r, v.w / 2, v.h / 2) }), 'r')]; if (v?.k === 'poly') return [num(t('sides'), v.n, n => { P.sides = n; set({ ...v, n }); }, 'n')]; if (v?.k === 'star') return [num(t('points'), v.n, n => { P.points = n; set({ ...v, n }); }, 'n'), num(t('inner'), v.r2 / v.r * 100, x => { P.inner = x / 100; set({ ...v, r2: v.r * x / 100 }); }, 'r2', pc)];
  if (l.length && T !== 'eraser') return []; if (T === 'polygon') return [num(t('sides'), P.sides, n => ch(() => { P.sides = n; }), 'n')]; if (T === 'star') return [num(t('points'), P.points, n => ch(() => { P.points = n; }), 'n'), num(t('inner'), P.inner * 100, n => ch(() => { P.inner = n / 100; }), 'r2', pc)]; if (T === 'rrect') return [len(t('corners'), P.radius || 12, r => ch(() => { P.radius = r; }), 'r')];
  if (T === 'pencil' || T === 'brush') return [num(t('smooth'), P.smooth, n => ch(() => { P.smooth = n; }), 'smooth', { min: 0.2, max: 40, int: false })]; if (T === 'eraser') return [num(t('eraserSize'), P.eraser, n => ch(() => { P.eraser = n; E.v.tick(); }), 'eraser', { min: 1, max: 500, suffix: ' pt', int: false })]; return [];
}
const source = (E: Editor): (Style & { t?: string; subs?: Path['subs'] })[] => { const st = E.styled(); return st.length ? st : [E.p.style]; };
export function strokeRows(E: Editor, full = true): Rows {
  const src = source(E), st = E.styled(), set = (p: Partial<Style>) => E.styleSet(p), paths = !st.length || st.some(x => x.t === 'path'), open = !st.length || st.some(x => x.t === 'path' && x.subs.some(y => !y.c)), d = same(src, x => x.dash); if (!full && !src.some(x => x.stroke)) return [];
  return [row(t('weight'), numField(t('weight'), same(src, x => x.sw), v => set({ sw: v }), { min: 0, step: 0.25, suffix: ' pt', k: 'sw' })), paths && row(t('caps'), segment([['butt', 'cap-butt', t('butt')], ['round', 'cap-round', t('round')], ['square', 'cap-square', t('squareC')]], same(src, x => x.cap) ?? '', v => set({ cap: v as Style['cap'] }), true)), paths && row(t('corner'), segment([['miter', 'join-miter', t('miter')], ['round', 'join-round', t('round')], ['bevel', 'join-bevel', t('bevel')]], same(src, x => x.join) ?? '', v => set({ join: v as Style['join'] }), true)),
    paths && row(t('dash'), h('input', { className: 'field', value: d ? d.join(' ') : '', placeholder: d ? t('dashHint') : t('mixed'), 'aria-label': t('dash'), 'data-k': 'dash', spellcheck: false, onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') (e.target as HTMLElement).blur(); }, onchange: (e: Event) => { const v = (e.target as HTMLInputElement).value.replace(/,/g, '.').split(/[\s;]+/).map(Number).filter(x => isFinite(x) && x >= 0); set({ dash: v.some(x => x > 0) ? v : [] }); } })),
    open && paths && row(t('arrows'), ...(['a0', 'a1'] as const).map(k => select(ARROWS.map(a => [a, t(`a_${a}`)]), same(src, x => x[k]) ?? 'none', v => set({ [k]: v }), t(k === 'a0' ? 'start' : 'endT')))), open && paths && src.some(x => x.a0 !== 'none' || x.a1 !== 'none') && row(t('arrowSize'), numField(t('arrowSize'), (same(src, x => x.as) ?? 1) * 100, v => set({ as: v / 100 }), { min: 10, max: 1000, step: 10, suffix: '%', k: 'as' }))];
}
/** Karışık değer null verir. */
export const opacity = (E: Editor) => { const l = E.s.picked; return l.length ? same(l, x => x.o) : E.p.o; };
function opacityRows(E: Editor): Rows { const l = E.s.picked, op = opacity(E), bl = l.length ? same(l, x => x.blend) : E.p.blend; return [slider(t('opacity'), Math.round((op ?? 1) * 100), 0, 100, 1, v => (op === null ? '~ ' : '') + v + '%', v => E.baseSet({ o: v / 100 }, 'o'), () => E.s.seal()), row(t('blend'), select([...(bl === null ? [['', t('mixed')] as [string, string]] : []), ...BLENDS.map(([k, n]) => [k, t(n)] as [string, string])], bl ?? '', v => { if (v) E.baseSet({ blend: v as Blend }); }, t('blend')))]; }
function appearanceSec(E: Editor) {
  const src = source(E), all = !E.s.picked.length || E.styled().length > 0, pr = (f: 'fill' | 'stroke') => { const p = same(src, x => x[f]); return row(t(f), paintRow(E, f, p, p === null && src.some(x => x[f]))); }; return sec(t('appearance'), ...(all ? [pr('fill'), pr('stroke'), ...strokeRows(E, false)] : []), ...opacityRows(E));
}
export const alignBtns = (E: Editor): Node[] => { const n = E.s.picked.length, al = (i: Icon, a: Align) => ib(i, `al_${a}` as Key, () => E.align(a), n < 2 && !E.toBoard); return [al('al-l', 'l'), al('al-c', 'c'), al('al-r', 'r'), al('al-t', 't'), al('al-m', 'm'), al('al-b', 'b')]; };
export const alignTo = (E: Editor) => segment([[0, t('toSel')], [1, t('toBoard')]], +E.toBoard, v => { E.toBoard = !!v; E.ui(); });
function alignSec(E: Editor) { const n = E.s.picked.length; return sec(t('align'), h('div', { className: 'btns' }, ...alignBtns(E), ib('dist-h', 'distH', () => E.distribute(false), n < 3), ib('dist-v', 'distV', () => E.distribute(true), n < 3)), row(t('alignTo'), alignTo(E))); }
function pathfinderSec(E: Editor) { const l = E.s.picked, n = leaves(l).filter(e => e.t === 'path').length; return sec(t('pathfinder'), h('div', { className: 'btns' }, ...(['unite', 'subtract', 'intersect', 'exclude', 'divide'] as Bool[]).map(k => ib(k, k, () => E.run(k), n < 2 || (l.length < 2 && k !== 'unite'))))); }
export const pointBtns = (E: Editor) => { const ed = (f: (e: Path, k: Set<string>) => Item | null) => () => E.ptsEdit(f); return [ib('corner-sharp', 'toCorner', ed((e, k) => convert(e, k, false))), ib('path-item', 'toSmooth', ed((e, k) => convert(e, k, true))), ib('trash', 'delPt', ed(dropPts)), ib('scissors', 'cutPt', ed(cut)), ib('link', 'join', () => E.run('join'))]; };
const quick = (E: Editor, ...ids: string[]) => { const l = ids.map(k => E.item(k)).filter(i => !i.disabled); return l.length ? sec(t('quickA'), h('div', { className: 'quickb' }, ...l.map(i => h('button', { className: 'btn2', title: i.kbd ? `${i.label} (${i.kbd})` : i.label, onclick: i.on }, i.label)))) : null; };

export function props(E: Editor): HTMLElement[] {
  const s = E.s, l = s.picked, T = E.tool, n = points(E), rows = shapeRows(E), tx = E.styled().filter((e): e is Text => e.t === 'text'), o: (HTMLElement | null | false)[] = [];
  o.push(h('div', { className: 'ph' }, h('span', {}, l.length === 1 ? kindName(l[0]) : l.length ? `${l.length} ${t('nSel')}` : T === 'board' ? t('board') : t('noSel')), l.length > 0 && [ib('to-front', 'front', () => E.run('front')), ib('to-back', 'back', () => E.run('back'))]));
  if (l.length) o.push(transformSec(E), rows.length > 0 && sec(t('shapeP'), ...rows));
  else if (T === 'board') o.push(boardSec(E), quick(E, 'newBoard', 'rearrange', 'fitArt', 'delBoard'));
  else if (rows.length) o.push(sec(t(T), ...rows));
  else if (T !== 'text') {
    const tg = (k: string) => { const i = E.item(k); return toggle(i.label, !!i.checked, () => i.on!()); };
    o.push(sec(t('docP'), row(t('unit'), select(UNITS, s.doc.unit, v => { E.p.unit = v; E.save(); s.set({ unit: v }); }, t('unit'))), row(t('board'), select(s.doc.boards.map((b, i) => [String(i), `${i + 1}  ${b.name}`]), String(s.doc.boards.indexOf(s.B)), v => E.go(+v), t('board'))), h('button', { className: 'btn2', onclick: () => E.setTool('board') }, t('editBoards'))), sec(t('rulerG'), tg('rulers'), tg('grid'), tg('gridSnap')), sec(t('guidesS'), tg('guides'), tg('snap'), tg('snapPts')));
  }
  if (n) o.push(sec(`${t('anchors')} · ${n}`, h('div', { className: 'btns' }, ...pointBtns(E))));
  if (l.length || T !== 'board') { if (l.length || T !== 'select') o.push(appearanceSec(E)); if (tx.length || (!l.length && T === 'text')) o.push(textSec(E, tx)); }
  if (l.length) { o.push(alignSec(E)); if (leaves(l).filter(e => e.t === 'path').length > 1) o.push(pathfinderSec(E)); o.push(quick(E, 'group', 'ungroup', 'clip', 'unclip', 'outlineT', 'toArea', 'toPoint', 'join', 'outlineS', 'offset')); } 
  return o.filter((x): x is HTMLElement => !!x);
}

// ---------- simge şeridinden açılan paneller ----------
export const PANELS: [PanelId, Icon][] = [['colour', 'palette'], ['swatches', 'swatches'], ['strokeP', 'stroke-p'], ['gradientP', 'gradient'], ['opacityP', 'opacity-p'], ['transform', 'transform-p'], ['alignP', 'al-c'], ['pathfinder', 'combine'], ['character', 'character']];
export const PANEL_KEY: Record<PanelId, string> = { colour: 'F6', swatches: '', strokeP: 'Ctrl+F10', gradientP: 'Ctrl+F9', opacityP: 'Ctrl+Shift+F10', transform: 'Shift+F8', alignP: 'Shift+F7', pathfinder: 'Ctrl+Shift+F9', character: 'Ctrl+T' };
let kept: { key: string; el: HTMLElement } | null = null;
/** Seçici kendi durumunu tutar: yalnız renk dışarıdan değişince yeniden kurulur. */
function paintPanel(E: Editor, mode: 'all' | 'grad') {
  const key = () => { const l = E.styled(), f = E.p.active; return JSON.stringify([mode, f, (l.length ? l[l.length - 1] : E.p.style)[f], E.s.doc.swatches, E.s.doc.mode, lang]); }; if (kept?.key === key()) return kept.el;
  const l = E.styled(), f = E.p.active, cur = (l.length ? l[l.length - 1] : E.p.style)[f], sync = () => { if (kept?.el === el) kept.key = key(); };
  const el: HTMLElement = h('div', { className: 'fbody' }, segment([['fill', t('fill')], ['stroke', t('stroke')]], f, v => { E.p.active = v; E.save(); E.ui(); }), picker(cur, () => mode === 'grad' ? [] : E.s.doc.swatches, (g, tag) => { E.paintSet(f, g, tag ? f + tag : ''); sync(); }, () => E.s.seal(), c => { if (!E.s.doc.swatches.includes(c)) E.s.set({ swatches: [...E.s.doc.swatches, c] }); sync(); }, f === 'stroke', mode)); kept = { key: key(), el }; return el;
}
function swatchPanel(E: Editor) {
  const s = E.s, f = E.p.active, src = source(E), cur = src[src.length - 1][f], put = (p: Paint | null) => E.paintSet(f, () => p), all = s.doc.swatches;
  return h('div', { className: 'fbody' }, segment([['fill', t('fill')], ['stroke', t('stroke')]], f, v => { E.p.active = v; E.save(); E.ui(); }), h('div', { className: 'sws grid' }, h('button', { className: 'sw nil', title: t('none'), 'aria-label': t('none'), 'aria-pressed': String(!cur), onclick: () => put(null) }), ...all.map(c => h('button', { className: 'sw', style: `background:${c}`, title: colourText(c), 'aria-label': colourText(c), 'aria-pressed': String(cur?.k === 'solid' && cur.c === c), onclick: () => put(solid(c)) }))),
    h('div', { className: 'pfoot' }, h('span', {}, cur?.k === 'solid' ? colourText(cur.c) : ''), tool('add', t('addSwatch'), () => { if (cur?.k === 'solid' && !all.includes(cur.c)) s.set({ swatches: [...all, cur.c] }); }), tool('trash', t('del'), () => { if (cur?.k === 'solid') s.set({ swatches: all.filter(c => c !== cur.c) }); })));
}
export function panelBody(E: Editor, id: PanelId): HTMLElement {
  const any = E.s.sel.size > 0, tx = E.styled().filter((e): e is Text => e.t === 'text'), w = (x: Node | null) => h('div', { className: 'fbody' }, x ?? h('p', { className: 'muted' }, t('selectFirst')));
  switch (id) { case 'colour': return paintPanel(E, 'all'); case 'gradientP': return paintPanel(E, 'grad'); case 'swatches': return swatchPanel(E); case 'strokeP': return w(sec('', ...strokeRows(E))); case 'opacityP': return w(sec('', ...opacityRows(E))); case 'transform': return w(any ? transformSec(E) : null); case 'alignP': return w(alignSec(E)); case 'pathfinder': return w(pathfinderSec(E)); case 'character': return w(textSec(E, tx)); }
}
export const weightName = (w: number) => t(w < 250 ? 'w100' : w < 350 ? 'w300' : w < 450 ? 'w400' : w < 550 ? 'w500' : w < 650 ? 'w600' : w < 800 ? 'w700' : 'w900');
type F = Editor['p']['text'];
export function styleSel(E: Editor, l: Text[]) { const src: F[] = l.length ? l : [E.p.text], g = <K extends keyof F>(k: K) => same(src, x => x[k]), fam = g('font'), wt = g('wt'), it = g('it'), st = h('select', { className: 'field', 'aria-label': t('style'), onchange: () => { const [w, i] = st.value.split('/'); E.textSet({ wt: +w, it: i === 'i' }); } });
  const cur = `${wt ?? 400}/${it ? 'i' : 'n'}`; st.append(h('option', { value: cur, selected: true }, weightName(wt ?? 400) + (it ? ' ' + t('italic') : ''))); void fonts().then(f => { const w = [...new Set(f.filter(x => x.family === fam).map(x => `${x.weight}/${x.italic ? 'i' : 'n'}`)), cur].filter((x, i, a) => a.indexOf(x) === i).sort((a, b) => parseInt(a) - parseInt(b)); st.replaceChildren(...w.map(x => h('option', { value: x, selected: x === cur }, weightName(parseInt(x)) + (x.endsWith('i') ? ' ' + t('italic') : '')))); });
  return st; }
function textSec(E: Editor, l: Text[]) {
  const src: F[] = l.length ? l : [E.p.text], g = <K extends keyof F>(k: K) => same(src, x => x[k]); const set = (p: Partial<F>, tag = '') => E.textSet(p, tag), fam = g('font'), st = styleSel(E, l);
  return sec(t('character'), h('button', { className: 'prow wide', style: fam ? `font-family:"${fam}"` : '', onclick: (e: Event) => fontPop(e.currentTarget as Element, fam, f => set({ font: f })) }, h('span', {}, fam ?? t('mixed')), icon('down')), pair(st, numField(t('size'), g('size'), v => set({ size: v }), { min: 0.5, max: 5000, suffix: ' pt', k: 'fs' })), row(t('leading'), numField(t('leading'), (g('lead') ?? 1.2) * 100, v => set({ lead: v / 100 }), { min: 10, max: 600, step: 5, suffix: '%', k: 'lead' })), row(t('track'), numField(t('track'), g('track'), v => set({ track: v }), { min: -200, max: 2000, step: 5, k: 'track' })), row(t('align'), segment([['l', 'ta-l', t('ta_l')], ['c', 'ta-c', t('ta_c')], ['r', 'ta-r', t('ta_r')]], g('align') ?? '', v => set({ align: v as F['align'] }), true)));
}
export function fontPop(at: Element, cur: string | null, set: (f: string) => void) {
  const list = h('div', { className: 'fonts' }), q = h('input', { className: 'field', type: 'search', placeholder: t('searchFont'), 'aria-label': t('searchFont'), oninput: () => fill() }); let all: string[] = []; const fill = () => { const s = q.value.toLocaleLowerCase(); list.replaceChildren(...all.filter(f => f.toLocaleLowerCase().includes(s)).map(f => h('button', { type: 'button', className: f === cur ? 'sel' : '', style: `font-family:"${f}"`, onclick: () => { set(f); cur = f; fill(); } }, f))); };
  pop(at, h('div', { className: 'fontp' }, q, list)); void fonts().then(f => { all = [...new Set(f.map(x => x.family))].sort((a, b) => a.localeCompare(b)); fill(); list.querySelector('.sel')?.scrollIntoView({ block: 'center' }); }); setTimeout(() => q.focus());
}

// ---------- katmanlar ----------
const openRows = new Set<string>();
export function layersPanel(E: Editor): HTMLElement[] {
  const s = E.s, D = s.doc, out: HTMLElement[] = []; const eye = (hid: boolean, on: () => void) => h('button', { className: 'i' + (hid ? ' off' : ''), title: t(hid ? 'show' : 'hide'), 'aria-label': t(hid ? 'show' : 'hide'), onclick: on }, icon(hid ? 'eye-off' : 'eye')), lk = (l: boolean, on: () => void) => h('button', { className: 'i' + (l ? '' : ' idle'), title: t(l ? 'unlock' : 'lock'), 'aria-label': t(l ? 'unlock' : 'lock'), onclick: on }, icon(l ? 'lock' : 'unlock'));
  const tw = (id: string, has: boolean) => h('button', { className: 'tw' + (openRows.has(id) ? ' open' : ''), 'aria-label': t('more'), 'aria-expanded': String(openRows.has(id)), style: has ? '' : 'visibility:hidden', onclick: () => { if (!openRows.delete(id)) openRows.add(id); E.ui(); } }, icon('right'));
  const patch = (e: Item, p: Partial<Item>) => s.commit({ ...D, layers: s.mapped(new Set([e.id]), x => ({ ...x, ...p }) as Item) });
  const items = (l: Item[], d: number) => { for (const e of l.slice().reverse().slice(0, 150)) {
    const r = h('div', { className: `lay it${s.sel.has(e.id) ? ' sel' : ''}${e.hide ? ' off' : ''}`, 'data-id': e.id, style: `padding-left:${8 + d * 14}px` }, tw(e.id, e.t === 'group'), h('span', { className: 'ic' }, e.t === 'path' && e.fill?.k === 'solid' ? chip(e.fill, 'tiny') : icon(e.t === 'group' ? 'folder' : e.t === 'text' ? 'text' : e.t === 'img' ? 'image' : 'path-item')), h('button', { className: 'nm', onclick: (x: MouseEvent) => { if (E.tool !== 'select' && !byPoint(E.tool)) E.setTool('select'); s.select(x.shiftKey || x.ctrlKey ? s.sel.has(e.id) ? [...s.sel].filter(i => i !== e.id) : [...s.sel, e.id] : [e.id]); }, ondblclick: () => void E.renameItem(e) }, kindName(e)), eye(!!e.hide, () => patch(e, { hide: !e.hide })), lk(!!e.lock, () => patch(e, { lock: !e.lock }))); dragRow(E, r, e.id); out.push(r); if (e.t === 'group' && openRows.has(e.id)) items(e.kids, d + 1);
  } if (l.length > 150) out.push(h('div', { className: 'lay it muted', style: `padding-left:${30 + d * 14}px` }, `+ ${l.length - 150}`)); };
  for (const l of D.layers.slice().reverse()) { const r = h('div', { className: `lay${l.id === s.L.id ? ' sel' : ''}${l.visible ? '' : ' off'}`, 'data-layer': l.id }, tw(l.id, l.items.length > 0), h('span', { className: 'bar3', style: `background:${l.color}` }), h('button', { className: 'nm', onclick: () => s.goLayer(l.id), ondblclick: () => void E.renameLayer(l) }, l.name), eye(!l.visible, () => s.setLayer(l.id, { visible: !l.visible })), lk(l.locked, () => s.setLayer(l.id, { locked: !l.locked })), h('button', { className: 'i', title: t('more'), 'aria-label': t('more'), onclick: (e: Event) => pop(e.currentTarget as Element, layerMenu(E, l)) }, icon('more'))); dragRow(E, r, l.id, true); out.push(r); if (openRows.has(l.id)) items(l.items, 1); }
  return [h('div', { className: 'lays' }, ...out), h('div', { className: 'pfoot' }, h('span', {}, `${D.layers.length} ${t('layersN')}`), tool('clip', t('clip'), () => E.run('clip')), tool('add', t('newLayer'), () => addLayer(E)), tool('trash', t('del'), () => { if (s.sel.size) E.run('del'); else if (D.layers.length > 1) s.set({ layers: D.layers.filter(x => x !== s.L) }); }))];
}
const layerMenu = (E: Editor, l: Layer): MenuItem[] => { const s = E.s, ls = s.doc.layers, i = ls.indexOf(l), mv = (d: number) => { const n = ls.filter(x => x !== l); n.splice(i + d, 0, l); s.set({ layers: n }); }; return [{ label: t('rename'), icon: 'pencil', on: () => void E.renameLayer(l) }, { label: t('selectLayer'), icon: 'arrow-sel', disabled: !l.items.length || l.locked || !l.visible, on: () => { E.setTool('select'); s.enter(null); s.select(l.items.filter(e => !e.lock && !e.hide).map(e => e.id)); } }, { label: t('moveHere'), icon: 'layers', disabled: !s.sel.size || l.locked, on: () => { const p = s.picked, r = s.mapped(s.sel, () => null); s.commit({ ...s.doc, layers: r.map(x => x.id === l.id ? { ...x, items: [...x.items, ...p] } : x) }); s.goLayer(l.id); } }, { label: t('duplicate'), icon: 'copy', on: () => E.dupLayer(l) }, { label: t('up'), disabled: i === ls.length - 1, on: () => mv(1) }, { label: t('down'), disabled: !i, on: () => mv(-1) }, { label: '', sep: true }, { label: t('del'), icon: 'trash', bad: true, disabled: ls.length < 2, on: () => s.set({ layers: ls.filter(x => x !== l) }) }]; };
export const addLayer = (E: Editor) => { const s = E.s, n = newLayer(`${t('layer')} ${s.doc.layers.length + 1}`, s.doc.layers.length), i = s.doc.layers.indexOf(s.L) + 1; s.set({ layers: [...s.doc.layers.slice(0, i), n, ...s.doc.layers.slice(i)] }); s.goLayer(n.id); };
/** Satırı sürükleyip başka satırın üstüne ya da bir katmana bırakma. */
function dragRow(E: Editor, r: HTMLElement, id: string, layer = false) {
  r.addEventListener('pointerdown', e => {
    if (e.button || (e.target as HTMLElement).closest('.i,.tw')) return; const y0 = e.clientY; let over: HTMLElement | null = null, on = false; const s = E.s;
    const mv = (m: PointerEvent) => { if (!on && Math.abs(m.clientY - y0) < 6) return; on = true; over?.classList.remove('over', 'into'); over = [...E.root.querySelectorAll<HTMLElement>(layer ? '.lay[data-layer]' : '.lay[data-id],.lay[data-layer]')].find(x => { const b = x.getBoundingClientRect(); return m.clientY >= b.top && m.clientY < b.bottom; }) ?? null; over?.classList.add(!layer && over.dataset.layer ? 'into' : 'over'); r.style.opacity = '.5'; };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); r.style.opacity = ''; over?.classList.remove('over', 'into'); if (!on || !over || over === r) return;
      if (layer) { const ls = s.doc.layers, me = ls.find(l => l.id === id)!, n = ls.filter(l => l !== me); n.splice(n.findIndex(l => l.id === over!.dataset.layer) + 1, 0, me); s.set({ layers: n }); return; }
      const ids = s.sel.has(id) ? s.sel : new Set([id]), w = over.dataset.id && s.index.get(over.dataset.id); if (over.dataset.id && (ids.has(over.dataset.id) || (w && w.up.some(g => ids.has(g.id))))) return; const mvd = s.sel.has(id) ? s.picked : [s.get(id)!], rest = s.mapped(ids, () => null);
      const put = (l: Item[]): Item[] => l.flatMap(x => x.id === over!.dataset.id ? [x, ...mvd] : x.t === 'group' ? [{ ...x, kids: put(x.kids) }] : [x]); s.commit({ ...s.doc, layers: rest.map(l => over!.dataset.layer ? l.id === over!.dataset.layer ? { ...l, items: [...l.items, ...mvd] } : l : w && l.id === w.layer.id ? { ...l, items: put(l.items) } : l) }); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
}
