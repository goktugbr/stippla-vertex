// Dönüştürme, silgi, şekil oluşturucu ve çapa araçları.
import type { App, PE, Tool, ToolId, TurnKind } from './app';
import type { Item, Mat, Path, Pt } from './types';
import { around, centre, count, dist, insert, inside, nearest, poly, rotM, snapAngle } from './geom';
import { boxOf, chain, clone, isStyled, leaves, mkPath, solid, STYLE, xf } from './items';
import { boolean, convert, dropPts, fromPaper, key, outlineStroke, pieces, setPt, toPaper, unlive } from './ops';
import { pathsOf } from './paint';
import { num } from './units';
import { t } from './i18n';
import { BoardTool, DirectTool, Drag, drawPts, DropperTool, GradientTool, HandTool, MeasureTool, PencilTool, PenTool, ptAt, ScissorsTool, SEL, SelectTool, ShapeTool, TextTool, ZoomTool } from './tools';

const pathsIn = (l: Item[]) => leaves(l).filter((e): e is Path => e.t === 'path' && !e.lock && !e.hide);
/** Döndürme, yansıtma, ölçekleme, eğme matrisleri; c değişmeyen nokta. */
export const turnM = { rotate: (c: Pt, a: number) => around(c, rotM(a)), reflect: (c: Pt, a: number) => around(c, [Math.cos(2 * a), Math.sin(2 * a), Math.sin(2 * a), -Math.cos(2 * a), 0, 0]), scaleT: (c: Pt, x: number, y: number) => around(c, [x, 0, 0, y, 0, 0]), shear: (c: Pt, x: number, y: number) => around(c, [1, y, x, 1, 0, 0]) };
/** Tıklama merkezi koyar, sürükleme dönüştürür, Alt ile tıklama sayı sorar. */
class TurnTool extends Drag {
  private c: Pt | null = null; private at = ''; private m: Mat | null = null; private copy = false; constructor(A: App, private k: TurnKind) { super(A); }
  pivot(): Pt { const s = this.A.s, now = [...s.sel].join(); if (this.at !== now) { this.at = now; this.c = null; } return this.c ?? centre(boxOf(s.picked)); }
  override down(e: PE) { const s = this.A.s; if (!s.sel.size) { const x = chain(s.scope(), e.p, 4 / this.A.v.z, this.A.outline)?.[0]; if (x) s.select([x.id]); else this.A.toast(t('selectFirst')); return; } super.down(e); this.m = null; }
  override move(e: PE) {
    if (!this.on) return; super.move(e); if (!this.far(e)) return; const c = this.pivot(), a = this.a.p; let q = e.p, say = '';
    if (this.k === 'rotate') { let r = Math.atan2(q[1] - c[1], q[0] - c[0]) - Math.atan2(a[1] - c[1], a[0] - c[0]); if (e.shift) r = Math.round(r / (Math.PI / 4)) * Math.PI / 4; r = Math.atan2(Math.sin(r), Math.cos(r)); this.m = turnM.rotate(c, r); say = `${num(-r * 180 / Math.PI, 1)}°`; }
    else if (this.k === 'reflect') { if (e.shift) q = snapAngle(c, q); const r = Math.atan2(q[1] - c[1], q[0] - c[0]); this.m = turnM.reflect(c, r); say = `${num(-r * 180 / Math.PI, 1)}°`; }
    else if (this.k === 'scaleT') { const f = (i: 0 | 1) => { const d = a[i] - c[i], v = Math.abs(d) * this.A.v.z < 4 ? 1 : (q[i] - c[i]) / d; return Math.abs(v) < 1e-4 ? 1e-4 : v; }; let x = f(0), y = f(1); if (e.shift) { const w = Math.max(1e-4, dist(q, c) / Math.max(1e-6, dist(a, c))); x = y = w; } this.m = turnM.scaleT(c, x, y); say = `${num(x * 100, 1)}% × ${num(y * 100, 1)}%`; }
    else { const dx = q[0] - a[0], dy = q[1] - a[1], flat = Math.abs(dx) >= Math.abs(dy), d = flat ? a[1] - c[1] : a[0] - c[0], v = Math.max(-20, Math.min(20, (flat ? dx : dy) / (Math.abs(d) * this.A.v.z < 4 ? 4 / this.A.v.z * (Math.sign(d) || 1) : d))); this.m = turnM.shear(c, flat ? v : 0, flat ? 0 : v); say = `${num(Math.atan(v) * 180 / Math.PI, 1)}°`; }
    this.copy = e.alt; const m = this.m!; this.A.hud(say, e.v); this.A.preview(new Map(this.A.s.picked.map(i => [i.id, xf(i, m, this.A.p.scaleSw)])));
  }
  override up(e: PE) {
    if (!this.on) return; const { s, p } = this.A, m = this.m; if (m && this.far(e)) { if (this.copy) { const n = new Map(s.picked.map(i => [i.id, clone(xf(i, m, p.scaleSw))])); s.mapSel(i => [i, n.get(i.id)!], '', [...n.values()].map(i => i.id)); } else { const c = this.pivot(); s.mapSel(i => xf(i, m, p.scaleSw)); this.c = this.c && c; } this.A.repeat = { m, copy: this.copy }; }
    else { this.pivot(); this.c = e.p; if (e.alt) this.A.askTurn(this.k, e.p); } this.m = null; this.cancel();
  }
  key(e: KeyboardEvent) { if (e.key !== 'Enter' || !this.A.s.sel.size) return false; this.A.askTurn(this.k, this.pivot()); return true; }
  override draw(c: CanvasRenderingContext2D) { if (!this.A.s.sel.size) return; const q = this.A.v.toView(this.pivot()); c.strokeStyle = SEL; c.lineWidth = 1.4; c.beginPath(); c.arc(q[0], q[1], 5, 0, 7); c.moveTo(q[0] - 9, q[1]); c.lineTo(q[0] + 9, q[1]); c.moveTo(q[0], q[1] - 9); c.lineTo(q[0], q[1] + 9); c.stroke(); }
}
/** Seçim varsa yalnız onu, yoksa değdiği her yolu siler. */
class EraserTool extends Drag {
  private pts: Pt[] = []; private at: Pt | null = null; override cursor = 'none';
  hover(e: PE) { this.at = e.v; this.A.cursor('none'); this.A.v.tick(); } leave() { this.at = null; }
  override down(e: PE) { super.down(e); this.pts = [e.p]; this.at = e.v; }
  override move(e: PE) { if (!this.on) return; super.move(e); this.at = e.v; const l = this.pts[this.pts.length - 1], q = e.shift ? snapAngle(this.a.p, e.p) : e.p; if (dist(q, l) > 1.5 / this.A.v.z) { if (e.shift) this.pts = [this.a.p, q]; else this.pts.push(q); } this.A.v.tick(); }
  override up() {
    if (!this.on) return; const s = this.A.s, d = this.A.p.eraser, l = this.pts.length > 1 ? this.pts : [this.pts[0], [this.pts[0][0] + 0.01, this.pts[0][1]] as Pt]; this.pts = []; this.cancel();
    const er = outlineStroke({ ...mkPath([poly(l, false)], STYLE), fill: null, stroke: solid('#000000'), sw: d, cap: 'round', join: 'round', dash: [] }); if (er?.t !== 'path') return; const E = toPaper(er.subs, er.rule), out = new Map<string, Path[]>(), eb = E.bounds;
    for (const p of pathsIn(s.sel.size ? s.picked : s.scope())) {
      const P = toPaper(p.subs, p.rule); if (!P.bounds.intersects(eb)) continue; const shut = p.subs.filter(x => x.c), open = p.subs.filter(x => !x.c), res: Path[] = []; let hit = false; const { live: _, ...bare } = p; let first = true; const mk = (subs: Path['subs']) => { res.push(first ? { ...bare, subs } : { ...bare, id: clone(p).id, subs }); first = false; };
      if (shut.length) { const a = toPaper(shut, p.rule), r = a.subtract(E, { insert: false }); if (Math.abs((r as paper.Path).area - (a.unite(undefined as never, { insert: false }) as paper.Path).area) > 1e-4) { hit = true; for (const x of pieces(fromPaper(r))) mk(x); } else mk(shut); }
      for (const o of open) { const q = toPaper([o]), r = fromPaper(q.subtract(E, { insert: false, trace: false })); if (r.length !== 1 || Math.abs((q as paper.Path).length - r.reduce((n, x) => n + (toPaper([x]) as paper.Path).length, 0)) > 1e-3) hit = true; for (const x of r) mk([x]); } if (hit) out.set(p.id, res);
    } if (!out.size) return; const sel = new Set(s.sel); for (const [id, l2] of out) if (sel.has(id)) l2.forEach(x => sel.add(x.id)); s.commit({ ...s.doc, layers: s.mapped(new Set(out.keys()), e => out.get(e.id)!) }, '', sel);
  }
  key(e: KeyboardEvent) { if (e.key !== '[' && e.key !== ']') return false; this.A.p.eraser = Math.max(1, Math.min(500, Math.round(this.A.p.eraser * (e.key === ']' ? 1.25 : 0.8)) + (e.key === ']' ? 1 : -1))); this.A.save(); this.A.ui(); this.A.v.tick(); return true; }
  override cancel() { this.pts = []; super.cancel(); }
  override draw(c: CanvasRenderingContext2D) { const v = this.A.v, w = this.A.p.eraser * v.z; if (this.pts.length > 1) { c.strokeStyle = '#ffffffb0'; c.lineWidth = w; c.lineCap = c.lineJoin = 'round'; c.beginPath(); this.pts.forEach((p, i) => { const q = v.toView(p); i ? c.lineTo(...q) : c.moveTo(...q); }); c.stroke(); c.lineCap = 'butt'; c.lineJoin = 'miter'; } if (this.at) { c.lineWidth = 1; for (const [r, k] of [[0, '#000'], [1, '#fff']] as const) { c.strokeStyle = k; c.beginPath(); c.arc(this.at[0], this.at[1], Math.max(2, w / 2) + r, 0, 7); c.stroke(); } } }
}
/** Üst üste binen şekillerin bölgelerini birleştirir; Alt ile siler. */
class BuildTool extends Drag {
  private cells: Path[] = []; private src: Path[] = []; private seen: unknown = null; private got = new Set<Path>(); private over: Path | null = null; private minus = false;
  private load() { const s = this.A.s, k = s.doc.layers, ids = [...s.sel].join(); if (this.seen === k && this.ids === ids) return; this.seen = k; this.ids = ids; this.got.clear(); this.src = pathsIn(s.picked).filter(p => p.subs.some(x => count(x) > 2)); const r = this.src.length > 1 && this.src.length < 80 ? boolean(this.src, 'divide') : null; this.cells = r?.t === 'group' ? r.kids as Path[] : []; } private ids = '';
  private find(p: Pt) { return this.cells.findLast(k => inside(k.subs, p, k.rule)) ?? null; }
  hover(e: PE) { this.load(); this.over = this.find(e.p); this.minus = e.alt; this.A.cursor(this.over ? 'pointer' : 'default'); this.A.v.tick(); }
  override down(e: PE) { this.load(); if (!this.cells.length) { this.A.toast(t('needPaths')); return; } super.down(e); this.got.clear(); this.minus = e.alt; this.add(e); }
  private add(e: PE) { const k = this.find(e.p); if (k) this.got.add(k); this.A.v.tick(); }
  override move(e: PE) { if (!this.on) return; const a = this.last.p, n = Math.ceil(dist(e.v, this.last.v) / 6); for (let i = 1; i <= n; i++) this.add({ ...e, p: [a[0] + (e.p[0] - a[0]) * i / n, a[1] + (e.p[1] - a[1]) * i / n] }); super.move(e); }
  override up() {
    if (!this.on) return; const s = this.A.s, l = [...this.got], minus = this.minus, src = this.src; this.cancel(); if (!l.length) return; const one = boolean(l, 'unite') as Path | null; if (!one) return; const out = new Map<string, Item[]>(); let top: string | null = null;
    for (const p of src) { if (!boolean([p, one], 'intersect')) continue; top = p.id; const r = boolean([p, one], 'subtract') as Path | null; out.set(p.id, r ? pieces(r.subs).map((subs, i) => ({ ...r, subs, id: i ? clone(r).id : p.id, name: p.name })) : []); }
    if (!top) return; if (!minus) out.get(top)!.push(one); const sel = new Set(s.sel); for (const [id, r] of out) if (sel.has(id)) r.forEach(x => sel.add(x.id)); sel.add(one.id); s.commit({ ...s.doc, layers: s.mapped(new Set(out.keys()), e => out.get(e.id)!) }, '', sel);
  }
  override cancel() { this.got.clear(); this.over = null; super.cancel(); }
  override draw(c: CanvasRenderingContext2D) { this.load(); const v = this.A.v; c.save(); c.transform(...v.m); for (const k of new Set([...this.got, ...(this.over ? [this.over] : [])])) { c.fillStyle = this.minus ? '#e5484d66' : SEL + '66'; c.fill(pathsOf(k).fill, k.rule); } c.restore(); }
}
/** Tıklanan nesneyle aynı dolguya (yoksa aynı çizgiye) sahip olanları seçer. */
class WandTool extends Drag {
  override up(e: PE) { if (!this.on) return; this.cancel(); const s = this.A.s, x = chain(s.scope(), e.p, 3 / this.A.v.z, this.A.outline)?.at(-1); if (!x) { if (!e.shift) s.select([]); return; } if (!isStyled(x)) { s.select([x.id]); return; } const f = x.fill ? 'fill' : 'stroke', rgb = (c: string) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), P = x[f], like = (q: typeof P) => q?.k === P?.k && (q?.k === 'solid' && P?.k === 'solid' ? rgb(q.c).every((v, i) => Math.abs(v - rgb(P.c)[i]) <= 32) : JSON.stringify(q && q.k !== 'solid' ? q.stops : q) === JSON.stringify(P && P.k !== 'solid' ? P.stops : P)); const ids = leaves(s.scope()).filter(i => isStyled(i) && !i.lock && !i.hide && like(i[f])).map(i => i.id); s.select(e.shift ? new Set([...s.sel, ...ids]) : ids); }
}
class LassoTool extends Drag {
  private l: Pt[] = []; override down(e: PE) { super.down(e); this.l = [e.p]; } override move(e: PE) { if (!this.on) return; super.move(e); if (dist(e.p, this.l[this.l.length - 1]) > 2 / this.A.v.z) this.l.push(e.p); this.A.v.tick(); }
  override up(e: PE) { if (!this.on) return; const s = this.A.s, ring = [poly(this.l, true)], far = this.l.length > 3; this.l = []; this.cancel(); const pts = new Map(e.shift ? [...s.pts].map(([a, b]) => [a, new Set(b)]) : []), ids = new Set(e.shift ? s.sel : []); if (far) for (const it of leaves(s.scope())) { if (it.lock || it.hide) continue; if (it.t !== 'path') { if (inside(ring, centre(boxOf([it])))) ids.add(it.id); continue; } const k = pts.get(it.id) ?? new Set<string>(); it.subs.forEach((u, i) => { for (let j = 0; j < count(u); j++) if (inside(ring, [u.p[j * 6], u.p[j * 6 + 1]])) k.add(key(i, j)); }); if (k.size) { ids.add(it.id); pts.set(it.id, k); } } s.select(ids, pts); }
  override cancel() { this.l = []; super.cancel(); }
  override draw(c: CanvasRenderingContext2D) { for (const e of leaves(this.A.s.picked)) if (e.t === 'path') drawPts(c, this.A, e); if (this.l.length < 2) return; c.strokeStyle = SEL; c.lineWidth = 1.2; c.setLineDash([4, 3]); c.beginPath(); this.l.forEach((p, i) => { const q = this.A.v.toView(p); i ? c.lineTo(...q) : c.moveTo(...q); }); c.stroke(); c.setLineDash([]); }
}
/** Çapa ekleme, silme ve köşe/yumuşak dönüşümü. */
class PointTool extends Drag {
  private h: ReturnType<typeof ptAt> = null; private base: Path | null = null; constructor(A: App, private k: 'addpt' | 'delpt' | 'anchor') { super(A); }
  private aim(e: PE) { const s = this.A.s; let h = ptAt(this.A, e.v, this.k === 'anchor'); if (!h) { const x = pathsIn(s.scope()).reverse().find(p => nearest(p.subs, e.p, 6 / this.A.v.z)); if (x && !s.sel.has(x.id)) { s.select([x.id]); h = ptAt(this.A, e.v, false); } } return h; }
  private put(p: Path | null, id: string, pts?: Map<string, Set<string>>) { const s = this.A.s; s.commit({ ...s.doc, layers: s.mapped(new Set([id]), () => p) }); if (pts) s.select([id], pts); }
  hover(e: PE) { this.A.cursor(ptAt(this.A, e.v, this.k === 'anchor') ? 'pointer' : 'crosshair'); }
  override down(e: PE) {
    super.down(e); const s = this.A.s, h = this.h = this.aim(e); this.base = h ? s.get(h.id) as Path : null;
    if (this.k === 'addpt') { this.on = false; for (const x of pathsIn(s.picked)) { const n = nearest(x.subs, e.p, 6 / this.A.v.z); if (n) { this.put({ ...unlive(x), subs: x.subs.map((k, i) => i === n.sub ? insert(k, n.seg, n.t) : k) }, x.id, new Map([[x.id, new Set([key(n.sub, n.seg + 1)])]])); return; } } this.A.toast(t('noPath')); }
    else if (!h) { this.on = false; this.A.toast(t('noPath')); } else if (this.k === 'delpt') { this.on = false; this.put(dropPts(this.base!, new Set([key(h.s, h.i)])), h.id); }
  }
  override move(e: PE) { if (!this.on || !this.h || !this.base) return; super.move(e); if (!this.far(e)) return; const h = this.h; this.A.preview(new Map([[h.id, setPt(this.base, h.s, h.i, q => h.h ? q.map((v, i) => i === 2 * h.h ? e.p[0] : i === 2 * h.h + 1 ? e.p[1] : v) : [q[0], q[1], 2 * q[0] - e.p[0], 2 * q[1] - e.p[1], e.p[0], e.p[1]])]])); }
  override up() { const lv = this.A.v.live, h = this.h; if (this.on && h && this.base) { const k = new Map([[h.id, new Set([key(h.s, h.i)])]]); if (lv) this.put(lv.get(h.id) as Path, h.id, k); else if (!h.h) this.put(convert(this.base, k.get(h.id)!, false), h.id, k); } this.h = null; this.cancel(); }
  override draw(c: CanvasRenderingContext2D) { for (const e of leaves(this.A.s.picked)) { const k = this.A.v.live?.get(e.id) ?? e; if (k.t === 'path') drawPts(c, this.A, k); } }
}
export const makeTools = (A: App): Record<ToolId, Tool> => ({ select: new SelectTool(A), direct: new DirectTool(A), wand: new WandTool(A), lasso: new LassoTool(A), pen: new PenTool(A), addpt: new PointTool(A, 'addpt'), delpt: new PointTool(A, 'delpt'), anchor: new PointTool(A, 'anchor'), text: new TextTool(A), line: new ShapeTool(A, 'line'), rect: new ShapeTool(A, 'rect'), rrect: new ShapeTool(A, 'rrect'), ellipse: new ShapeTool(A, 'ellipse'), polygon: new ShapeTool(A, 'polygon'), star: new ShapeTool(A, 'star'), brush: new PencilTool(A, true), pencil: new PencilTool(A), eraser: new EraserTool(A), scissors: new ScissorsTool(A), rotate: new TurnTool(A, 'rotate'), reflect: new TurnTool(A, 'reflect'), scaleT: new TurnTool(A, 'scaleT'), shear: new TurnTool(A, 'shear'), build: new BuildTool(A), gradient: new GradientTool(A), eyedropper: new DropperTool(A), measure: new MeasureTool(A), board: new BoardTool(A), hand: new HandTool(A), zoom: new ZoomTool(A) });
