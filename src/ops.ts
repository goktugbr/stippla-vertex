// Yol işlemleri: birleştirme, öteleme, hizalama, çapa düzenleme.
import paper from 'paper';
import { offset as offsetPath, offsetStroke } from 'paperjs-offset';
import type { Box, Group, Item, Path, Pt, Sub } from './types';
import { uid } from './types';
import { around, centre, count, cutAt, dist, mapSub, moveM, reverse, segs } from './geom';
import { base, box, boxOf, isStyled, leaves, mkGroup, mkPath, strokeParts, styleOf, xf } from './items';

let ready = false; const P = () => { if (!ready) { paper.setup(new paper.Size(10, 10)); paper.settings.insertItems = false; ready = true; } return paper; };
export function toPaper(l: Sub[], rule: Path['rule'] = 'nonzero'): paper.PathItem {
  const p = P(), one = (s: Sub) => { const g: paper.Segment[] = []; for (let i = 0; i < s.p.length; i += 6) { const q = s.p, x = q[i], y = q[i + 1]; g.push(new p.Segment(new p.Point(x, y), new p.Point(q[i + 2] - x, q[i + 3] - y), new p.Point(q[i + 4] - x, q[i + 5] - y))); } return new p.Path({ segments: g, closed: s.c, insert: false }); };
  const r = l.length === 1 ? one(l[0]) : new p.CompoundPath({ children: l.map(one), insert: false }); (r as paper.Path).fillRule = rule; return r;
}
export function fromPaper(i: paper.Item | null): Sub[] {
  if (!i) return []; if (i.children) return i.children.flatMap(fromPaper); const q = i as paper.Path; if (!q.segments?.length) return [];
  return [{ c: q.closed, p: q.segments.flatMap(s => [s.point.x, s.point.y, s.point.x + s.handleIn.x, s.point.y + s.handleIn.y, s.point.x + s.handleOut.x, s.point.y + s.handleOut.y]) }];
}
const closed = (l: Sub[]) => l.map(s => ({ ...s, c: true }));
export type Bool = 'unite' | 'subtract' | 'intersect' | 'exclude' | 'divide';
const areaOf = (i: paper.PathItem) => (i as paper.Path).area;
/** Öğenin bütün yolları tek bileşik yol olarak. */
const area = (e: Item): paper.PathItem | null => { let r: paper.PathItem | null = null; for (const k of leaves(e.t === 'group' && e.clip ? [e.kids[0]] : [e])) if (k.t === 'path') { const q = toPaper(closed(k.subs), k.rule).unite(undefined as never, { insert: false }) as paper.PathItem; r = r ? r.unite(q, { insert: false }) : q; } return r; };
/** Alttan üste verilen öğeler. Sonuç null ise uygun yol yok. */
export function boolean(items: Item[], op: Bool): Item | null {
  const l = items.map(e => ({ e: leaves([e]).findLast(x => x.t === 'path') as Path | undefined, a: area(e) })).filter((x): x is { e: Path; a: paper.PathItem } => !!x.e && !!x.a && fromPaper(x.a).length > 0); if (l.length < 2 && !(op === 'unite' && l.length)) return null;
  const O = { insert: false }, top = l[l.length - 1].e, low = l[0].e;
  if (op === 'divide') {
    // her yeni öğe var olan parçaları keser; kesişim üsttekinin görünümünü alır
    let cells: { a: paper.PathItem; e: Path }[] = []; for (const { e, a } of l) { const next: typeof cells = []; let rest: paper.PathItem = a; for (const c of cells) { const both = c.a.intersect(a, O), only = c.a.subtract(a, O); if (Math.abs(areaOf(both)) > 1e-3) next.push({ a: both, e }); if (Math.abs(areaOf(only)) > 1e-3) next.push({ a: only, e: c.e }); rest = rest.subtract(c.a, O); } if (Math.abs(areaOf(rest)) > 1e-3) next.push({ a: rest, e }); cells = next; }
    const kids = cells.flatMap(c => pieces(fromPaper(c.a)).map(s => mkPath(s, c.e, 'nonzero'))); return kids.length ? mkGroup(kids) : null;
  }
  let r = l[0].a; for (const { a } of l.slice(1)) r = op === 'unite' ? r.unite(a, O) : op === 'subtract' ? r.subtract(a, O) : op === 'intersect' ? r.intersect(a, O) : r.exclude(a, O);
  const s = fromPaper(r); if (!s.length) return null; const st = op === 'subtract' ? low : top; return { ...mkPath(s, st, op === 'exclude' ? 'evenodd' : 'nonzero'), o: st.o, blend: st.blend };
}
/** Bileşik yolu ayrı adalara böler (delikler kendi adasında kalır). */
export function pieces(l: Sub[]): Sub[][] {
  if (l.length < 2) return l.length ? [l] : []; const p = l.map(s => toPaper([{ ...s, c: true }]) as paper.Path), abs = p.map(x => Math.abs(x.area)), par = p.map((x, i) => { let b = -1; const pt = x.interiorPoint; p.forEach((y, j) => { if (j !== i && abs[j] > abs[i] && y.contains(pt) && (b < 0 || abs[j] < abs[b])) b = j; }); return b; }), deep = (i: number): number => par[i] < 0 ? 0 : 1 + deep(par[i]);
  return l.flatMap((s, i) => deep(i) % 2 ? [] : [[s, ...l.filter((_, j) => par[j] === i && deep(j) % 2)]]);
}
/** Çizgiyi dolgu yoluna çevirir. */
export function outlineStroke(e: Path): Item | null {
  if (!e.stroke || e.sw <= 0) return null; const sp = strokeParts(e), O = { insert: false }; let r: paper.PathItem | null = null; const add = (q: paper.PathItem) => { r = r ? r.unite(q, O) : q; };
  const run = (l: Sub[]) => { for (const s of l) if (segs(s)) for (const d of e.dash.some(x => x > 0) ? dashes(s, e.dash) : [s]) add(offsetStroke(toPaper([d]) as paper.Path, e.sw / 2, { cap: e.cap === 'round' ? 'round' : 'butt', join: e.join, limit: e.miter, insert: false }) as paper.PathItem); };
  run(e.cap === 'square' ? sp.subs.map(s => s.c ? s : extend(s, e.sw / 2)) : sp.subs); for (const h of sp.heads) if (h.fill) add(toPaper(h.subs)); else for (const s of h.subs) add(offsetStroke(toPaper([s]) as paper.Path, e.sw / 2, { cap: 'butt', join: e.join, insert: false }) as paper.PathItem);
  const s = fromPaper(r); if (!s.length) return null; const out: Path = { ...mkPath(s, { ...styleOf(e), fill: e.stroke, stroke: null, a0: 'none', a1: 'none', dash: [] }), o: 1 };
  return e.fill ? { ...mkGroup([{ ...e, id: uid(), stroke: null, o: 1, blend: 'normal', a0: 'none', a1: 'none' }, out]), id: e.id, o: e.o, blend: e.blend } : { ...out, id: e.id, o: e.o, blend: e.blend };
}
const extend = (s: Sub, d: number): Sub => { const p = s.p.slice(), n = p.length, a: Pt = [p[0], p[1]], b: Pt = [p[n - 6], p[n - 5]], q = toPaper([s]) as paper.Path, t0 = q.getTangentAt(0), t1 = q.getTangentAt(q.length); return { c: false, p: [a[0] - t0.x * d, a[1] - t0.y * d, a[0] - t0.x * d, a[1] - t0.y * d, a[0] - t0.x * d, a[1] - t0.y * d, ...p, b[0] + t1.x * d, b[1] + t1.y * d, b[0] + t1.x * d, b[1] + t1.y * d, b[0] + t1.x * d, b[1] + t1.y * d] }; };
export function dashes(s: Sub, d: number[]): Sub[] {
  const l = d.length % 2 ? [...d, ...d] : d, sum = l.reduce((a, b) => a + b, 0), q = toPaper([s]) as paper.Path; if (sum <= 0 || q.length / sum > 4000) return [s]; const o: Sub[] = []; const cuts: number[] = []; let x = 0, i = 0; while (x < q.length) { cuts.push(x); x += l[i++ % l.length]; }
  let rest: paper.Path | null = q; if (q.closed) q.splitAt(0); for (let k = cuts.length - 1; k >= 0 && rest; k--) { const part: paper.Path | null = k ? rest.splitAt(cuts[k]) : rest; if (part && k % 2 === 0) o.push(...fromPaper(part)); } return o.reverse();
}
export function offset(e: Path, d: number): Path | null { const q = toPaper(e.subs.filter(s => segs(s)), e.rule); let r: Sub[]; if (e.subs.every(s => s.c)) r = fromPaper(offsetPath(q as paper.Path, d, { join: e.join, limit: e.miter, insert: false })); else r = fromPaper(offsetPath(q as paper.Path, d, { insert: false })); return r.length ? { ...mkPath(r, e, e.rule), o: e.o, blend: e.blend } : null; }
export const simplify = (e: Path, tol: number): Path => { const { live: _, ...r } = e; return { ...r, subs: e.subs.flatMap(s => { const q = toPaper([s]) as paper.Path; q.simplify(tol); const o = fromPaper(q); return o.length ? o : [s]; }) }; };

// ---------- çapalar ----------
export const unlive = (e: Path): Path => { if (!e.live) return e; const { live: _, ...r } = e; return r; };
export const key = (s: number, i: number) => s + ':' + i;
export const movePts = (e: Path, k: Set<string>, m: Parameters<typeof mapSub>[1]): Path => ({ ...unlive(e), subs: e.subs.map((s, si) => { if (![...k].some(x => x.startsWith(si + ':'))) return s; const q = mapSub(s, m).p; return { c: s.c, p: s.p.map((v, i) => k.has(key(si, Math.floor(i / 6))) ? q[i] : v) }; }) });
/** Seçili çapaları siler: komşular birleşir. Yol biterse null. */
export function dropPts(e: Path, k: Set<string>): Path | null { const subs = e.subs.map((s, si) => ({ c: s.c, p: s.p.filter((_, i) => !k.has(key(si, Math.floor(i / 6)))) })).filter(s => count(s) > 1); return subs.length ? { ...unlive(e), subs } : null; }
export const setPt = (e: Path, si: number, i: number, f: (q: number[]) => number[]): Path => ({ ...unlive(e), subs: e.subs.map((s, n) => n === si ? { c: s.c, p: [...s.p.slice(0, i * 6), ...f(s.p.slice(i * 6, i * 6 + 6)), ...s.p.slice(i * 6 + 6)] } : s) });
export const isSmooth = (q: number[]) => { const a = Math.hypot(q[2] - q[0], q[3] - q[1]), b = Math.hypot(q[4] - q[0], q[5] - q[1]); return a > 1e-6 && b > 1e-6 && Math.abs((q[2] - q[0]) * (q[5] - q[1]) - (q[3] - q[1]) * (q[4] - q[0])) < 0.02 * a * b && (q[2] - q[0]) * (q[4] - q[0]) + (q[3] - q[1]) * (q[5] - q[1]) < 0; };
export function convert(e: Path, k: Set<string>, smooth: boolean): Path {
  return { ...unlive(e), subs: e.subs.map((s, si) => { const n = count(s), p = s.p.slice(); for (let i = 0; i < n; i++) { if (!k.has(key(si, i))) continue; const a = i * 6, x = p[a], y = p[a + 1]; if (!smooth) { p[a + 2] = p[a + 4] = x; p[a + 3] = p[a + 5] = y; continue; } const L = s.c || i ? (i - 1 + n) % n : i, R = s.c || i < n - 1 ? (i + 1) % n : i, dx = s.p[R * 6] - s.p[L * 6], dy = s.p[R * 6 + 1] - s.p[L * 6 + 1], l = Math.hypot(dx, dy) || 1, da = dist([x, y], [s.p[L * 6], s.p[L * 6 + 1]]) / 3, db = dist([x, y], [s.p[R * 6], s.p[R * 6 + 1]]) / 3; p[a + 2] = x - dx / l * da; p[a + 3] = y - dy / l * da; p[a + 4] = x + dx / l * db; p[a + 5] = y + dy / l * db; } return { c: s.c, p }; }) };
}
export function cut(e: Path, k: Set<string>): Path { return { ...unlive(e), subs: e.subs.flatMap((s, si) => { const l = [...k].filter(x => x.startsWith(si + ':')).map(x => +x.split(':')[1]).sort((a, b) => b - a); if (!l.length) return [s]; let head = s, tail: Sub[] = []; if (s.c) { const f = l.pop()!; const n = count(s); [head] = cutAt(s, f); return l.map(i => i - f).sort((a, b) => b - a).reduce<Sub[]>((acc, i) => { const [a, b] = cutAt(acc[0], (i + n) % n); return b ? [a, b, ...acc.slice(1)] : acc; }, [head]); } for (const i of l) { const [a, b] = cutAt(head, i); if (b) { head = a; tail = [b, ...tail]; } } return [head, ...tail]; }) }; }
/** Açık uçları birleştirir: tek yol kapanır, iki yol en yakın uçlarından eklenir. */
export function join(l: Path[]): Path | null {
  if (!l.length) return null; const top = l[l.length - 1], shut = l.flatMap(e => e.subs.filter(s => s.c)); let open = l.flatMap(e => e.subs.filter(s => !s.c && s.p.length > 6)); if (!open.length) return null;
  const e0 = (s: Sub): Pt => [s.p[0], s.p[1]], e1 = (s: Sub): Pt => [s.p[s.p.length - 6], s.p[s.p.length - 5]]; const glue = (a: number[], b: number[]) => { const n = a.length; if (Math.hypot(a[n - 6] - b[0], a[n - 5] - b[1]) < 0.01) { const r = a.slice(); r[n - 2] = b[4]; r[n - 1] = b[5]; return [...r, ...b.slice(6)]; } return [...a, ...b]; };
  if (open.length === 1) { const s = open[0], p = s.p, n = p.length; if (dist(e0(s), e1(s)) < 0.01) { const q = p.slice(0, n - 6); q[2] = p[n - 4]; q[3] = p[n - 3]; open = [{ c: true, p: q }]; } else open = [{ c: true, p }]; }
  else while (open.length > 1) { let b = Infinity, w = [0, 1, 0]; for (let i = 0; i < open.length; i++) for (let j = i + 1; j < open.length; j++) [dist(e1(open[i]), e0(open[j])), dist(e1(open[i]), e1(open[j])), dist(e0(open[i]), e0(open[j])), dist(e0(open[i]), e1(open[j]))].forEach((d, k) => { if (d < b) { b = d; w = [i, j, k]; } }); const [i, j, k] = w, A = open[i], B = open[j], r = k === 0 ? glue(A.p, B.p) : k === 1 ? glue(A.p, reverse(B).p) : k === 2 ? glue(reverse(A).p, B.p) : glue(B.p, A.p); open = [...open.filter((_, n) => n !== i && n !== j), { c: false, p: r }]; if (l.length > 6 && open.length > 400) break; }
  return { ...unlive(top), subs: [...shut, ...open] };
}
export const compound = (l: Item[]): Path | null => { const p = leaves(l).filter((e): e is Path => e.t === 'path'); if (p.length < 2) return null; return { ...mkPath(p.flatMap(e => e.subs), p[0], 'evenodd'), o: p[0].o, blend: p[0].blend }; };
export const release = (e: Path): Path[] => e.subs.length < 2 ? [e] : e.subs.map(s => ({ ...unlive(e), ...base(), o: e.o, blend: e.blend, subs: [s] }));

// ---------- hizala, dağıt, sırala ----------
export type Align = 'l' | 'c' | 'r' | 't' | 'm' | 'b';
export function align(l: Item[], a: Align, to: Box): Map<string, Item> { return new Map(l.map(e => { const b = box(e), v = { l: [to[0] - b[0], 0], c: [(to[0] + to[2] - b[0] - b[2]) / 2, 0], r: [to[2] - b[2], 0], t: [0, to[1] - b[1]], m: [0, (to[1] + to[3] - b[1] - b[3]) / 2], b: [0, to[3] - b[3]] }[a]; return [e.id, xf(e, moveM(v[0], v[1]))]; })); }
/** Aralıkları eşitler. */
export function distribute(l: Item[], v: boolean): Map<string, Item> { const k = v ? 1 : 0, s = l.slice().sort((a, b) => box(a)[k] + box(a)[k + 2] - box(b)[k] - box(b)[k + 2]), A = boxOf(l), used = s.reduce((n, e) => n + box(e)[k + 2] - box(e)[k], 0), gap = (A[k + 2] - A[k] - used) / Math.max(1, s.length - 1); let x = A[k]; return new Map(s.map(e => { const b = box(e), d = x - b[k]; x += b[k + 2] - b[k] + gap; return [e.id, xf(e, v ? moveM(0, d) : moveM(d, 0))]; })); }
export type Order = 'front' | 'up' | 'down' | 'back';
export function reorder(l: Item[], sel: Set<string>, o: Order): Item[] {
  if (!l.some(e => sel.has(e.id))) return l.map(e => { if (e.t !== 'group') return e; const kids = reorder(e.kids, sel, o); return kids.some((k, i) => k !== e.kids[i]) ? { ...e, kids } as Group : e; });
  if (o === 'front') return [...l.filter(e => !sel.has(e.id)), ...l.filter(e => sel.has(e.id))]; if (o === 'back') return [...l.filter(e => sel.has(e.id)), ...l.filter(e => !sel.has(e.id))];
  const r = l.slice(); if (o === 'up') { for (let i = r.length - 2; i >= 0; i--) if (sel.has(r[i].id) && !sel.has(r[i + 1].id)) [r[i], r[i + 1]] = [r[i + 1], r[i]]; } else for (let i = 1; i < r.length; i++) if (sel.has(r[i].id) && !sel.has(r[i - 1].id)) [r[i], r[i - 1]] = [r[i - 1], r[i]]; return r;
}
export const flipM = (b: Box, h: boolean) => around(centre(b), h ? [-1, 0, 0, 1, 0, 0] : [1, 0, 0, -1, 0, 0]);
export const recolour = (e: Item, f: (e: Path | Extract<Item, { t: 'text' }>) => Item): Item => e.t === 'group' ? { ...e, kids: e.kids.map((k, i) => e.clip && !i ? k : recolour(k, f)) } : isStyled(e) ? f(e) : e;
