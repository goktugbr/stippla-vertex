// Panellerde ve kontrol çubuğunda ortak küçük parçalar.
import { t, type Key } from './i18n';
import { h, icon } from './ui';
import type { Icon } from './icons';

type K = Node | null | false | undefined;
export const sec = (title: string, ...c: K[]) => h('section', { className: 'sec' }, h('h3', {}, title), ...c.filter((x): x is Node => !!x));
export const pair = (...c: K[]) => h('div', { className: 'pair' }, ...c.filter((x): x is Node => !!x));
export const lab = (k: string, n: HTMLElement) => h('label', { className: 'lab' }, h('span', {}, k), n);
export const ib = (i: Icon, k: Key, on: () => void, dis = false, sel?: boolean) => h('button', { className: 'tool sm' + (sel ? ' sel' : ''), title: t(k), 'aria-label': t(k), disabled: dis, 'aria-pressed': sel === undefined ? undefined : String(sel), onclick: on }, icon(i));
/** Ortak değer; öğeler farklıysa null. */
export const same = <T, V>(l: T[], f: (x: T) => V): V | null => { if (!l.length) return null; const a = f(l[0]), k = JSON.stringify(a); return l.every(x => JSON.stringify(f(x)) === k) ? a : null; };
