// Menünün altındaki kontrol çubuğu: seçime ve araca göre en sık kullanılan ayarlar.
import type { Editor } from './editor';
import type { Text } from './types';
import { t } from './i18n';
import { h, icon, pop } from './ui';
import { chip } from './colour';
import { lenField, numField } from './dialogs';
import { addBoard, delBoard, presetSel, rearrange, turnSel } from './boards';
import { alignBtns, fontPop, kindOf, opacity, paintPop, pointBtns, points, shapeRows, strokeRows, styleSel, xform } from './panels';
import { ib, same, sec } from './parts';
import { segment } from './ui';

const field = (l: string, n: HTMLElement, w = 66) => { n.style.width = w + 'px'; return h('label', { className: 'cf' }, h('span', {}, l), n); };
const bar = () => h('i', { className: 'csep' });
const btn = (l: string, on: () => void) => h('button', { className: 'btn2', onclick: on }, l);

export function control(E: Editor): HTMLElement[] {
  const s = E.s, l = s.picked, T = E.tool, st = E.styled(), u = () => s.doc.unit, n = points(E), o: HTMLElement[] = [], X = l.length ? xform(E) : null, B = s.B, tx = st.filter((e): e is Text => e.t === 'text');
  o.push(h('b', { className: 'ckind' }, T === 'board' ? t('board') : n ? t('anchors') : !l.length ? t('noSel') : l.length === 1 ? kindOf(l[0]) : `${l.length} ${t('nSel')}`));
  if (T === 'board') {
    const ps = presetSel(E), nm = h('input', { className: 'field', value: B.name, 'aria-label': t('name'), 'data-k': 'c-name', spellcheck: false, onchange: () => { if (nm.value.trim()) s.setBoard(B.id, { name: nm.value.trim() }); }, onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') nm.blur(); } }); ps.style.width = '104px';
    return [...o, ps, turnSel(E), ib('add', 'newBoard', () => addBoard(E)), ib('trash', 'delBoard', () => delBoard(E), s.doc.boards.length < 2), bar(), field(t('name'), nm, 116), field(t('wS'), lenField(t('width'), B.w, u, v => s.setBoard(B.id, { w: v }), { min: 1, k: 'c-w' }), 78), field(t('hS'), lenField(t('height'), B.h, u, v => s.setBoard(B.id, { h: v }), { min: 1, k: 'c-h' }), 78), bar(), btn(t('rearrange'), () => void rearrange(E)), btn(t('exitBoards'), () => E.setTool('select'))];
  }
  if (n) o.push(h('span', { className: 'cg' }, ...pointBtns(E)), bar());
  if (!l.length || st.length) {
    const src = st.length ? st : [E.p.style], paint = (f: 'fill' | 'stroke') => { const p = same(src, x => x[f]), mix = p === null && src.some(x => x[f]), b = h('button', { className: 'cchip', title: t(f), 'aria-label': t(f), 'data-k': `c-${f}`, onclick: () => paintPop(E, f, b) }, mix ? h('span', { className: 'chip2 mix' }) : chip(p, f === 'stroke' ? 'ring' : ''), icon('down')); return b; };
    const link = h('button', { className: 'clink', title: t('strokeOpts'), onclick: () => pop(link, h('div', { className: 'pbody' }, sec(t('strokeOpts'), ...strokeRows(E)))) }, t('stroke') + ':'); o.push(h('span', { className: 'cg' }, h('span', { className: 'muted' }, t('fill') + ':'), paint('fill')), h('span', { className: 'cg' }, link, paint('stroke'), field('', numField(t('weight'), same(src, x => x.sw), v => E.styleSet({ sw: v }), { min: 0, step: 0.25, suffix: ' pt', k: 'c-sw' }), 58)));
  }
  const op = opacity(E); o.push(field(t('opacity') + ':', numField(t('opacity'), op === null ? null : Math.round(op * 100), v => E.baseSet({ o: v / 100 }), { min: 0, max: 100, suffix: '%', k: 'c-o' }), 54));
  if (tx.length || (!l.length && T === 'text')) {
    const src = tx.length ? tx : [E.p.text], fam = same(src, x => x.font), f = h('button', { className: 'prow', style: 'width:126px', title: t('character'), onclick: () => fontPop(f, fam, v => E.textSet({ font: v })) }, h('span', {}, fam ?? t('mixed')), icon('down')), ss = styleSel(E, tx); ss.style.width = '92px'; f.style.justifyContent = 'space-between';
    o.push(bar(), f, ss, field('', numField(t('size'), same(src, x => x.size), v => E.textSet({ size: v }), { min: 0.5, max: 5000, suffix: ' pt', k: 'c-fs' }), 62), segment([['l', 'ta-l', t('ta_l')], ['c', 'ta-c', t('ta_c')], ['r', 'ta-r', t('ta_r')]], same(src, x => x.align) ?? '', v => E.textSet({ align: v as Text['align'] }), true));
  }
  if (!l.length) { const r = shapeRows(E); if (r.length) o.push(bar(), ...r.map(x => { const e = x as HTMLElement; e.classList.add('cr'); return e; })); o.push(bar(), btn(t('docSetup'), () => E.run('docSetup')), btn(t('prefs'), () => E.run('settings'))); return o; }
  if (l.length > 1 || E.toBoard) o.push(bar(), h('span', { className: 'cg' }, ...alignBtns(E)));
  o.push(bar(), field('X', lenField('X', X!.x, u, X!.setX, { k: 'c-x' }), 76), field('Y', lenField('Y', X!.y, u, X!.setY, { k: 'c-y' }), 76), field(t('wS'), lenField(t('width'), X!.w, u, X!.setW, { min: 0.001, k: 'c-w' }), 76), ib('link', 'keepRatio', () => { E.ratio = !E.ratio; E.ui(); }, false, E.ratio), field(t('hS'), lenField(t('height'), X!.h, u, X!.setH, { min: 0.001, k: 'c-h' }), 76)); return o;
}
