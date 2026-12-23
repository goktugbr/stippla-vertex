// Çalışma yüzeyleri: ekleme, silme, dizme, sığdırma ve panelleri.
import type { Editor } from './editor';
import type { Board, Box, Layer } from './types';
import { t } from './i18n';
import { h, icon, pop, row, segment, select, tool } from './ui';
import { chip, picker } from './colour';
import { lenField, PRESETS, presetOf } from './dialogs';
import { rearrangeDialog } from './dialogs';
import { box, boxOf, solid, xf } from './items';
import { moveM, ok, unite, NOBOX } from './geom';
import { newBoard } from './store';
import { boardName } from './tools';
import { lab, pair, sec } from './parts';

/** Yüzeyleri ilkinin yerinden başlayarak ızgaraya dizer. */
export function gridBoards(l: Board[], cols: number, gap: number): Board[] {
  const n = Math.max(1, Math.min(cols, l.length)), wide = Array.from({ length: n }, (_, c) => Math.max(...l.filter((_, i) => i % n === c).map(b => b.w))), { x, y } = l[0]; let top = y;
  return l.map((b, i) => { const c = i % n; if (i && !c) top += Math.max(...l.slice(i - n, i).map(k => k.h)) + gap; return { ...b, x: x + wide.slice(0, c).reduce((a, w) => a + w + gap, 0), y: top }; });
}
/** Yeri değişen yüzeylerin üstündeki çizimleri de taşır. */
export function carry(layers: Layer[], from: Board[], to: Board[]): Layer[] {
  return layers.map(l => { let moved = false; const items = l.items.map(e => { const q = box(e), x = (q[0] + q[2]) / 2, y = (q[1] + q[3]) / 2, i = from.findIndex(b => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h); if (i < 0) return e; const dx = to[i].x - from[i].x, dy = to[i].y - from[i].y; if (!dx && !dy) return e; moved = true; return xf(e, moveM(dx, dy)); }); return moved ? { ...l, items } : l; });
}
export function goBoard(E: Editor, i: number) { const l = E.s.doc.boards, b = l[Math.max(0, Math.min(l.length - 1, i))]; E.s.board = b.id; E.s.emit(); E.v.fit(); }
export function addBoard(E: Editor) { const s = E.s, B = s.B, row = s.doc.boards.filter(b => b.y < B.y + B.h && b.y + b.h > B.y), b = newBoard(boardName(s.doc.boards), B.w, B.h, Math.max(...row.map(k => k.x + k.w)) + 40, B.y, B.color); s.set({ boards: [...s.doc.boards, b] }); goBoard(E, s.doc.boards.length - 1); }
export function delBoard(E: Editor, b = E.s.B) { const s = E.s, l = s.doc.boards, i = l.indexOf(b); if (l.length < 2) return; if (b.id === s.B.id) s.board = (l[i + 1] ?? l[i - 1]).id; s.set({ boards: l.filter(k => k !== b) }); }
export async function rearrange(E: Editor) { const s = E.s, l = s.doc.boards, r = await rearrangeDialog(s.doc.unit, l.length); if (!r) return; const n = gridBoards(l, r.cols, r.gap); s.set({ boards: n, layers: r.art ? carry(s.doc.layers, l, n) : s.doc.layers }); E.v.fit(true); }
/** Yüzeyi üstündeki çizime ya da seçime göre boyutlandırır. */
export function fitBoard(E: Editor, sel: boolean) {
  const s = E.s, B = s.B; let b: Box = NOBOX; if (sel) b = boxOf(s.picked); else { const all = s.doc.layers.filter(l => l.visible).flatMap(l => l.items).filter(e => !e.hide).map(box), on = all.filter(q => q[0] < B.x + B.w && q[2] > B.x && q[1] < B.y + B.h && q[3] > B.y); b = (on.length ? on : all).reduce(unite, NOBOX); }
  if (!ok(b)) { E.toast(t('selectFirst')); return; } s.setBoard(B.id, { x: b[0], y: b[1], w: Math.max(1, b[2] - b[0]), h: Math.max(1, b[3] - b[1]) }); E.v.fit();
}
export const presetSel = (E: Editor) => { const s = E.s, B = s.B, land = B.w >= B.h; return select([...PRESETS.map(p => [p.id, p.l()] as [string, string]), ['', t('custom')]], presetOf(B.w, B.h)?.id ?? '', v => { const p = PRESETS.find(x => x.id === v); if (p) { const [w, hh] = land && !p.u ? [Math.max(p.w, p.h), Math.min(p.w, p.h)] : [p.w, p.h]; s.setBoard(B.id, { w, h: hh }); } }, t('preset')); };
export const turnSel = (E: Editor) => { const s = E.s, B = s.B, land = B.w >= B.h; return segment([['l', t('landscape')], ['p', t('portrait')]], land ? 'l' : 'p', v => { if ((v === 'l') !== land) s.setBoard(B.id, { w: B.h, h: B.w }); }); };
export function boardSec(E: Editor) {
  const s = E.s, B = s.B, u = () => s.doc.unit;
  return sec(B.name, row(t('preset'), presetSel(E)), pair(lab('↔', lenField(t('width'), B.w, u, v => s.setBoard(B.id, { w: v }), { min: 1, k: 'bw' })), lab('↕', lenField(t('height'), B.h, u, v => s.setBoard(B.id, { h: v }), { min: 1, k: 'bh' }))), row('', turnSel(E)),
    row(t('background'), segment([['w', t('solid')], ['n', t('transparent')]], B.color ? 'w' : 'n', v => s.setBoard(B.id, { color: v === 'w' ? '#ffffff' : null })), B.color ? h('button', { className: 'chipb', title: t('background'), 'aria-label': t('background'), onclick: (e: Event) => pop(e.currentTarget as Element, picker(solid(B.color!), () => s.doc.swatches, f => { const p = f(solid(s.B.color ?? '#ffffff'), [0, 0, 1, 1]); s.setBoard(B.id, { color: p?.k === 'solid' ? p.c : p ? p.stops[0].c : null }, 'bcol'); }, () => s.seal(), () => { })) }, chip(solid(B.color))) : null));
}
export function boardsPanel(E: Editor): HTMLElement[] {
  const s = E.s, l = s.doc.boards, mv = (d: number) => { const i = l.indexOf(s.B), n = l.slice(); n.splice(i, 1); n.splice(i + d, 0, s.B); s.set({ boards: n }); };
  return [h('div', { className: 'lays' }, ...l.map((b, i) => h('div', { className: 'lay' + (b.id === s.B.id ? ' sel' : ''), 'data-board': b.id }, h('span', { className: 'num1' }, String(i + 1)), h('button', { className: 'nm', onclick: () => goBoard(E, i), ondblclick: () => void E.renameBoard(b) }, b.name), h('button', { className: 'i', title: t('duplicate'), 'aria-label': t('duplicate'), onclick: () => E.dupBoard(b) }, icon('copy'))))),
    h('div', { className: 'pfoot' }, h('span', {}, `${l.length} ${t('boardsN')}`), tool('swatches', t('rearrange'), () => void rearrange(E)), tool('up', t('up'), () => mv(-1)), tool('down', t('down'), () => mv(1)), tool('add', t('newBoard'), () => addBoard(E)), tool('trash', t('delBoard'), () => delBoard(E)))];
}
