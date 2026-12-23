// Ekran: çizim tek önbellek tuvalinde durur. Kaydırırken önbellek taşınır, görüntü durunca
// parça parça yeniden çizilir; değişiklikte yalnız değişen dikdörtgen yenilenir.
import type { Box, Item, Layer, Mat, Pt } from './types';
import type { Store } from './store';
import { ap, boxM, corners, boxPts, cross, grow, hits, inv, mul, NOBOX, ok, unite } from './geom';
import { vbox } from './items';
import { draw, type Env } from './paint';

interface Slot { cv: HTMLCanvasElement; m: Mat; layers: Layer[]; live: Map<string, Item> | null; hide: string; mode: string; ok: boolean }
export class View {
  m: Mat = [1, 0, 0, 1, 0, 0]; w = 0; h = 0; dpr = 1;
  private slot: Slot | null = null; private job: { s: Slot; it: Generator<void> } | null = null; private moved = 0; private req = 0; private ovReq = 0; private cost = 0; private c: CanvasRenderingContext2D; private o: CanvasRenderingContext2D;
  /** Sürüklerken belgede olmayan geçici hâller. */
  live: Map<string, Item> | null = null; hide = ''; outline = false; busy = false;
  overlay: (c: CanvasRenderingContext2D) => void = () => { }; onmove = () => { };
  constructor(private s: Store, private cv: HTMLCanvasElement, private ov: HTMLCanvasElement, private img: Env['img']) { this.c = cv.getContext('2d', { alpha: false })!; this.o = ov.getContext('2d')!; }
  resize() {
    const r = this.cv.parentElement!.getBoundingClientRect(), first = !this.w; this.dpr = window.devicePixelRatio || 1; this.w = r.width; this.h = r.height;
    for (const k of [this.cv, this.ov]) { k.width = Math.round(this.w * this.dpr); k.height = Math.round(this.h * this.dpr); k.style.width = this.w + 'px'; k.style.height = this.h + 'px'; } if (first || this.fitted) this.fit(); this.refresh();
  }
  get z() { return this.m[0]; }
  toDoc(x: number, y: number): Pt { return ap(inv(this.m), x, y); }
  toView(p: Pt): Pt { return ap(this.m, p[0], p[1]); }
  setM(m: Mat) { if (!isFinite(m[0]) || m[0] < 0.01 || m[0] > 640) return; this.m = m; this.fitted = false; this.moved = performance.now(); this.onmove(); this.kick(); }
  private fitted = false;
  show(b: Box, pad = 44) { if (!this.w || !ok(b)) return; const w = Math.max(1, b[2] - b[0]), h = Math.max(1, b[3] - b[1]), z = Math.min((this.w - 2 * pad) / w, (this.h - 2 * pad) / h, 64); this.setM([z, 0, 0, z, (this.w - z * (b[0] + b[2])) / 2, (this.h - z * (b[1] + b[3])) / 2]); this.moved = 0; }
  fit(all = false) { if (!this.s.doc) return; const l = all ? this.s.doc.boards : [this.s.B]; this.show(l.reduce<Box>((b, a) => unite(b, [a.x, a.y, a.x + a.w, a.y + a.h]), NOBOX)); this.fitted = !all; }
  zoomAt(x: number, y: number, k: number) { this.setM(mul([k, 0, 0, k, x - k * x, y - k * y], this.m)); }
  zoomTo(z: number) { this.zoomAt(this.w / 2, this.h / 2, z / this.z); }
  refresh() { this.moved = 0; this.kick(); }
  /** Görsel ya da yazı tipi yüklendi: her şeyi yenile. */
  drop() { if (this.slot) this.slot.ok = false; this.job = null; this.kick(); }
  kick() { if (!this.req) this.req = requestAnimationFrame(() => { this.req = 0; this.frame(); }); }
  tick() { if (!this.ovReq) this.ovReq = requestAnimationFrame(() => { this.ovReq = 0; this.drawOverlay(); }); }
  private px(): Mat { return this.m.map(v => v * this.dpr) as Mat; }
  private mode() { return this.outline ? 'o' : 'p'; }
  private env(l: Layer): Env { return { img: this.img, live: this.live ?? undefined, hide: this.hide, outline: this.outline ? l.color : undefined }; }
  private view(m: Mat): Box { const q = inv(m); return boxPts(corners([0, 0, this.cv.width, this.cv.height]).map(p => ap(q, p[0], p[1]))); }
  private near(e: Item, b: Box) { return hits(vbox(e), b) || !!this.live; }
  private *paint(s: Slot, b: Box): Generator<void> { const c = s.cv.getContext('2d')!; c.setTransform(...s.m); let i = 0; for (const l of s.layers) { if (!l.visible) continue; const env = this.env(l); for (const e of l.items) { if (!this.near(e, b)) continue; draw(c, e, env, s.m[0]); if (++i % 16 === 0) yield; } } }
  /** Eski ve yeni durum arasında değişen bölge; null: her yer. */
  private dirty(s: Slot): Box | null {
    let r: Box = NOBOX; const add = (e: Item) => { r = unite(r, vbox(e)); }; const A = s.layers, B = this.s.doc.layers;
    if (A !== B) {
      if (A.length !== B.length) return null;
      for (let k = 0; k < A.length; k++) { const a = A[k], b = B[k]; if (a === b) continue; if (a.id !== b.id || (this.outline && a.color !== b.color)) return null; if (a.visible !== b.visible) { [...a.items, ...b.items].forEach(add); continue; } if (a.items === b.items || !a.visible) continue; const x = a.items, y = b.items; let i = 0, p = x.length, q = y.length; while (i < p && i < q && x[i] === y[i]) i++; while (p > i && q > i && x[p - 1] === y[q - 1]) { p--; q--; } const S = new Set(x.slice(i, p)), T = new Set(y.slice(i, q)); let moved = false; const os = x.slice(i, p).filter(e => T.has(e)), ns = y.slice(i, q).filter(e => S.has(e)); if (os.some((e, n) => e !== ns[n])) moved = true; for (const e of S) if (moved || !T.has(e)) add(e); for (const e of T) if (moved || !S.has(e)) add(e); }
    }
    if (s.live !== this.live) { const ix = this.s.index; for (const l of [s.live, this.live]) if (l) for (const [id, e] of l) { add(e); const o = ix.get(id)?.item; if (o) add(o); } }
    if (s.hide !== this.hide) for (const id of [s.hide, this.hide]) { const e = id && this.s.get(id); if (e) add(e); }
    return r;
  }
  private patch(s: Slot, b: Box): boolean {
    const W = s.cv.width, H = s.cv.height, v = cross(grow(boxM(s.m, b), 3), [0, 0, W, H]); if (!ok(v)) return true; const x = Math.floor(v[0]), y = Math.floor(v[1]), w = Math.ceil(v[2]) - x, h = Math.ceil(v[3]) - y; if (w * h > W * H * 0.6 && this.cost > 12) return false;
    const c = s.cv.getContext('2d')!, q = inv(s.m), r = boxPts(corners([x, y, x + w, y + h]).map(p => ap(q, p[0], p[1]))); c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.clearRect(x, y, w, h); c.setTransform(...s.m);
    for (const l of this.s.doc.layers) if (l.visible) { const env = this.env(l); for (const e of l.items) if (hits(vbox(e), r) || this.liveIn(e)) draw(c, e, env, s.m[0]); } c.restore(); return true;
  }
  private liveIn(e: Item): boolean { return !!this.live && (this.live.has(e.id) || (e.t === 'group' && e.kids.some(k => this.liveIn(k)))); }
  private frame() {
    if (!this.w || !this.s.doc) return; const pm = this.px(), W = this.cv.width, H = this.cv.height, D = this.s.doc.layers, mode = this.mode(), same = (a: Mat) => a.every((v, i) => v === pm[i]); let s = this.slot, wait = false;
    const placed = s && s.ok && s.cv.width === W && s.cv.height === H && same(s.m) && s.mode === mode; let full = !placed;
    if (placed && s && (s.layers !== D || s.live !== this.live || s.hide !== this.hide)) { const b = this.dirty(s); if (b && (!ok(b) || this.patch(s, b))) { s.layers = D; s.live = this.live; s.hide = this.hide; this.job = null; } else full = true; }
    if (full) {
      const still = performance.now() - this.moved > 70 || this.cost < 10; if (!still && s?.ok && s.mode === mode) wait = true;
      else {
        const j = this.job; if (!j || !same(j.s.m) || j.s.layers !== D || j.s.live !== this.live || j.s.hide !== this.hide || j.s.mode !== mode || j.s.cv.width !== W || j.s.cv.height !== H) { const n: Slot = { cv: document.createElement('canvas'), m: pm, layers: D, live: this.live, hide: this.hide, mode, ok: false }; n.cv.width = W; n.cv.height = H; this.job = { s: n, it: this.paint(n, this.view(pm)) }; this.spent = 0; }
        const J = this.job!, t = performance.now(); let done = false; do { done = !!J.it.next().done; } while (!done && performance.now() - t < 14); this.spent += performance.now() - t;
        if (done) { J.s.ok = true; this.slot = s = J.s; this.job = null; this.cost = this.spent; } else wait = true;
      }
    }
    this.busy = wait; this.compose(pm, s); this.drawOverlay(); if (wait) this.kick();
  }
  private spent = 0;
  private compose(pm: Mat, s: Slot | null) {
    const c = this.c, css = getComputedStyle(document.documentElement); c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = css.getPropertyValue('--canvas') || '#e9e9ed'; c.fillRect(0, 0, this.cv.width, this.cv.height);
    c.setTransform(...pm); for (const b of this.s.doc.boards) { if (b.color) { c.fillStyle = b.color; c.fillRect(b.x, b.y, b.w, b.h); } else checker(c, b.x, b.y, b.w, b.h, pm); }
    if (s?.ok) { const d = mul(pm, inv(s.m)), id = d.every((v, i) => Math.abs(v - [1, 0, 0, 1, 0, 0][i]) < 1e-9); c.setTransform(...(id ? [1, 0, 0, 1, 0, 0] as Mat : d)); c.imageSmoothingEnabled = !id; c.drawImage(s.cv, 0, 0); }
  }
  drawOverlay() { const o = this.o; o.setTransform(1, 0, 0, 1, 0, 0); o.clearRect(0, 0, this.ov.width, this.ov.height); o.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); if (this.s.doc) this.overlay(o); }
}
let check: CanvasPattern | null = null;
function checker(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, m: Mat) {
  if (!check) { const k = document.createElement('canvas'); k.width = k.height = 16; const g = k.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, 16, 16); g.fillStyle = '#dcdce1'; g.fillRect(0, 0, 8, 8); g.fillRect(8, 8, 8, 8); check = c.createPattern(k, 'repeat')!; }
  check.setTransform(new DOMMatrix(inv([m[0], 0, 0, m[3], 0, 0]))); c.fillStyle = check; c.fillRect(x, y, w, h);
}
