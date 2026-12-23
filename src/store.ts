import type { Asset, Board, Doc, Group, Item, Layer } from './types';
import { uid } from './types';
import { live } from './items';

export const COLORS = ['#4b8dff', '#ff5a4f', '#36b37e', '#b06bff', '#ff9f1a', '#12b5cb', '#e0559a', '#8d9b1f'];
export const SWATCHES = ['#ffffff', '#d9d9de', '#9a9aa0', '#5c5c62', '#1d1d1f', '#000000', '#d6402b', '#e8822e', '#f2c230', '#4d9a4f', '#2aa79b', '#2f78ea', '#24449c', '#7a55c7', '#d65a94', '#8a5a34'];
export const newLayer = (name: string, i = 0): Layer => ({ id: uid(), name, color: COLORS[i % COLORS.length], visible: true, locked: false, items: [] });
export const newBoard = (name: string, w: number, h: number, x = 0, y = 0, color: string | null = '#ffffff'): Board => ({ id: uid(), name, x, y, w, h, color });
export const newDoc = (boards: Board[], layer: string, unit: Doc['unit'] = 'mm'): Doc => ({ v: 1, unit, boards, layers: [newLayer(layer)], guides: [], swatches: [...SWATCHES] });

type Snap = { doc: Doc; layer: string; sel: Set<string> };
export interface Where { item: Item; layer: Layer; up: Group[] }
export type Parked = ReturnType<Store['park']>;
/** Belge değişmezdir: her değişiklik yeni nesneler üretir, geri alma eski belgeyi geri koyar. */
export class Store {
  doc!: Doc; layer = ''; board = ''; iso: string | null = null; sel = new Set<string>();
  /** Doğrudan seçimde seçili çapalar: öğe → "altyol:çapa". */
  pts = new Map<string, Set<string>>();
  assets = new Map<string, Asset>(); path: string | null = null; name = ''; no = 1;
  private undoS: Snap[] = []; private redoS: Snap[] = []; private saved: Doc | null = null; private tag = ''; private subs = new Set<() => void>();
  on(f: () => void) { this.subs.add(f); }
  emit() { this.subs.forEach(f => f()); }
  /** Sekme değişince açık belgenin bütün durumu kenara alınır. */
  park() { const { doc, layer, board, iso, sel, pts, assets, path, name, no, undoS, redoS, saved } = this; return { doc, layer, board, iso, sel, pts, assets, path, name, no, undoS, redoS, saved }; }
  resume(p: Parked) { Object.assign(this, p); this.tag = ''; this.emit(); }
  open(doc: Doc, assets: Map<string, Asset>, path: string | null, name: string, saved = false) {
    this.doc = doc; this.assets = assets; this.path = path; this.name = name; this.undoS = []; this.redoS = []; this.sel = new Set(); this.pts = new Map(); this.iso = null; this.tag = '';
    this.layer = (doc.layers.findLast(live) ?? doc.layers.at(-1))!.id; this.board = doc.boards[0].id; this.saved = saved ? doc : null; this.emit();
  }
  get dirty() { return this.doc !== this.saved; }
  markSaved(d = this.doc) { this.saved = d; this.emit(); }
  get L(): Layer { return this.doc.layers.find(l => l.id === this.layer) ?? this.doc.layers.at(-1)!; }
  get B(): Board { return this.doc.boards.find(b => b.id === this.board) ?? this.doc.boards[0]; }
  get canUndo() { return this.undoS.length > 0; }
  get canRedo() { return this.redoS.length > 0; }
  /** Aynı etiketli art arda değişiklikler tek geri alma adımıdır (kaydırıcılar). */
  commit(doc: Doc, tag = '', sel?: Iterable<string>) {
    if (doc === this.doc) return;
    if (!tag || tag !== this.tag) { this.undoS.push({ doc: this.doc, layer: this.layer, sel: this.sel }); if (this.undoS.length > 300) this.undoS.shift(); }
    this.tag = tag; this.redoS = []; this.doc = doc; if (sel) { this.sel = new Set(sel); this.pts = new Map(); } this.fix(); this.emit();
  }
  seal() { this.tag = ''; }
  private swap(from: Snap[], to: Snap[]) { const s = from.pop(); if (!s) return; to.push({ doc: this.doc, layer: this.layer, sel: this.sel }); this.doc = s.doc; this.layer = s.layer; this.sel = s.sel; this.pts = new Map(); this.tag = ''; this.fix(); this.emit(); }
  undo() { this.swap(this.undoS, this.redoS); }
  redo() { this.swap(this.redoS, this.undoS); }
  private fix() {
    if (!this.doc.layers.some(l => l.id === this.layer)) this.layer = this.doc.layers.at(-1)!.id;
    if (!this.doc.boards.some(b => b.id === this.board)) this.board = this.doc.boards[0].id;
    const ix = this.sel.size || this.iso || this.pts.size ? this.index : null; if (!ix) return;
    if (this.iso && !ix.has(this.iso)) this.iso = null; this.sel = new Set([...this.sel].filter(i => ix.has(i))); for (const k of this.pts.keys()) if (!this.sel.has(k)) this.pts.delete(k);
  }
  private ixDoc: Layer[] | null = null; private ix = new Map<string, Where>();
  get index() {
    if (this.ixDoc === this.doc.layers) return this.ix; this.ix = new Map(); const go = (l: Item[], layer: Layer, up: Group[]) => { for (const item of l) { this.ix.set(item.id, { item, layer, up }); if (item.t === 'group') go(item.kids, layer, [...up, item]); } };
    for (const l of this.doc.layers) go(l.items, l, []); this.ixDoc = this.doc.layers; return this.ix;
  }
  get(id: string) { return this.index.get(id)?.item; }
  set(p: Partial<Doc>, tag = '') { this.commit({ ...this.doc, ...p }, tag); }
  setLayer(id: string, p: Partial<Layer>, tag = '') { this.set({ layers: this.doc.layers.map(l => l.id === id ? { ...l, ...p } : l) }, tag); }
  setBoard(id: string, p: Partial<Board>, tag = '') { this.set({ boards: this.doc.boards.map(b => b.id === id ? { ...b, ...p } : b) }, tag); }
  goLayer(id: string) { this.layer = id; this.emit(); }
  select(ids: Iterable<string>, pts?: Map<string, Set<string>>) { this.sel = new Set(ids); this.pts = pts ?? new Map(); const f = [...this.sel].at(-1), w = f && this.index.get(f); if (w) this.layer = w.layer.id; this.emit(); }
  enter(id: string | null) { this.iso = id; this.sel = new Set(); this.pts = new Map(); this.emit(); }
  /** Seçim aracının gördüğü öğeler: katman içleri ya da girilen grubun içi. */
  scope(): Item[] { const g = this.iso && this.get(this.iso); return g && g.t === 'group' ? g.kids : this.doc.layers.filter(live).flatMap(l => l.items); }
  /** Seçili öğeler, alttan üste. Seçili grubun içindekiler ayrıca sayılmaz. */
  get picked(): Item[] { if (!this.sel.size) return []; const o: Item[] = [], go = (l: Item[]) => { for (const e of l) if (this.sel.has(e.id)) o.push(e); else if (e.t === 'group') go(e.kids); }; for (const l of this.doc.layers) if (this.touched(l)) go(l.items); return o; }
  private touched(l: Layer) { for (const i of this.sel) if (this.index.get(i)?.layer === l) return true; return false; }
  /** Verilen öğeleri dönüştürür; null siler, dizi yerine koyar. Boşalan grup silinir. */
  mapped(ids: Set<string>, f: (e: Item) => Item | Item[] | null): Layer[] {
    const ix = this.index, up = new Set<string>(), ls = new Set<Layer>(); for (const i of ids) { const w = ix.get(i); if (w) { ls.add(w.layer); w.up.forEach(g => up.add(g.id)); } }
    const go = (l: Item[]): Item[] => l.flatMap(e => { if (ids.has(e.id)) { const r = f(e); return r === null ? [] : Array.isArray(r) ? r : [r]; } if (e.t === 'group' && up.has(e.id)) { const kids = go(e.kids); return kids.length ? [{ ...e, kids }] : []; } return [e]; });
    return this.doc.layers.map(l => ls.has(l) ? { ...l, items: go(l.items) } : l);
  }
  mapSel(f: (e: Item) => Item | Item[] | null, tag = '', sel?: Iterable<string>) { if (this.sel.size) this.commit({ ...this.doc, layers: this.mapped(this.sel, f) }, tag, sel); }
  /** Girilen gruba ya da etkin katmana en üste ekler. */
  added(items: Item[], layers = this.doc.layers): Layer[] {
    const iso = this.iso; if (iso) { let done = false; const go = (l: Item[]): Item[] => l.map(e => { if (e.t !== 'group') return e; if (e.id === iso) { done = true; return { ...e, kids: [...e.kids, ...items] }; } const kids = go(e.kids); return kids.some((k, i) => k !== e.kids[i]) ? { ...e, kids } : e; }); const r = layers.map(l => { const n = go(l.items); return n.some((k, i) => k !== l.items[i]) ? { ...l, items: n } : l; }); if (done) return r; }
    const id = live(this.L) ? this.L.id : layers.findLast(live)?.id; return layers.map(l => l.id === id ? { ...l, items: [...l.items, ...items] } : l);
  }
  get canAdd() { return this.doc.layers.some(live); }
  add(items: Item[], select = true, tag = '') { this.commit({ ...this.doc, layers: this.added(items) }, tag, select ? items.map(i => i.id) : undefined); }
}
