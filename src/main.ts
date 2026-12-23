// Stippla Vertex. SPDX-License-Identifier: GPL-3.0-or-later
import './style.css';
import { loadPrefs, persist } from './app';
import { newBoard, newDoc, newLayer, Store, type Parked } from './store';
import { gridBoards } from './boards';
import { Editor } from './editor';
import { renderHome } from './home';
import { about, newDialog as askNew, pdfDialog, PRESETS, settings, type NewDoc } from './dialogs';
import { closeMenu, dialog, toast } from './ui';
import { setLang, t, type Lang } from './i18n';
import { IMG, extOf, pack, packAll, unpack, unpackAll } from './io';
import { importSvg } from './svg';
import { desktop, fromFile, pickFiles, readPath, recovery, saveAs, startup, win, writePath, type Picked } from './platform';
import { recents } from './files';
import type { Asset, Doc, Item, Layer, Mat } from './types';
import { base } from './items';
import { isCmyk, setMode, space } from './ink';
import { listen } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';

const app = document.getElementById('app')!, p = loadPrefs(), s = new Store(); space.cmyk = () => isCmyk(s.doc); let version = '', studioTheme: string | null = null, home = true;
const dark = matchMedia('(prefers-color-scheme: dark)');
const themeOf = () => p.theme || studioTheme || 'system';
const applyTheme = () => { document.documentElement.dataset.theme = themeOf() === 'system' ? dark.matches ? 'dark' : 'light' : themeOf(); if (!home) { ed.v.refresh(); ed.v.tick(); ed.ui(); } };
dark.addEventListener('change', applyTheme);
const setTheme = (x: 'system' | 'light' | 'dark') => { p.theme = x; persist(p); applyTheme(); };
const ed = new Editor(s, p, { home: () => { ed.settle(); show(true); }, save: as => void save(as), copy: () => void saveCopy(), settings: () => openSettings(), about: () => void about(version), open: () => void openAny(), openPath: x => void openPath(x), newDialog: () => void newFile(), place: () => void place(), docs: () => tabs.map((x, i) => { const d = i === cur ? s : x.st!; return { name: nameOf(d), path: d.path, dirty: dirtyOf(d), on: i === cur }; }), go: i => go(i), close: (i = cur) => void close(i) });
// ---------- açık belgeler ----------
/** Etkin belge depodadır (st boş); ötekiler kenarda bekler. */
interface Tab { st: Parked | null; m: Mat }
let tabs: Tab[] = [], cur = -1, count = 0;
const nameOf = (d: { name: string; no: number }) => d.name.replace(/\.stpvertex$/i, '') || `${t('untitled')}-${d.no}`, dirtyOf = (d: Store | Parked) => d instanceof Store ? d.dirty : d.doc !== d.saved;
const park = () => { if (cur < 0) return; ed.settle(); tabs[cur] = { st: s.park(), m: ed.v.m }; };
/** Belgeyi yeni sekmede açar. */
function add(doc: Doc, assets: Map<string, Asset>, path: string | null, name: string, saved = true) { park(); tabs.push({ st: null, m: [1, 0, 0, 1, 0, 0] }); cur = tabs.length - 1; s.no = ++count; s.open(doc, assets, path, name, saved); ed.reset(); show(false); ed.v.fit(s.doc.boards.length > 1); ed.v.refresh(); }
function go(i: number) { if (i < 0 || i >= tabs.length) return; if (i !== cur) { park(); cur = i; const x = tabs[i]; s.resume(x.st!); x.st = null; ed.v.setM(x.m); ed.v.refresh(); } if (home) show(false); else ed.ui(); }
async function close(i: number): Promise<boolean> {
  if (i < 0 || i >= tabs.length) return false; const back = tabs[cur]; if (dirtyOf(i === cur ? s : tabs[i].st!)) go(i); if (i === cur) { ed.settle(); if (!await leave()) return false; }
  const me = i === cur; tabs.splice(i, 1); if (!me) { if (i < cur) cur--; ed.ui(); return true; } cur = -1; const n = tabs.length ? tabs.includes(back) ? tabs.indexOf(back) : Math.min(i, tabs.length - 1) : -1; if (n >= 0) go(n); else show(true); keep(); return true;
}
function openSettings() { void settings(ed, themeOf(), setTheme, (l: Lang) => { p.lang = l; persist(p); setLang(l); document.querySelector<HTMLDialogElement>('dialog[open]')?.close(); show(home); openSettings(); }).then(() => { if (home) show(true); }); }
/** Hazır ölçüler yatay açılır. */
const ready = (id: string) => { const x = PRESETS.find(k => k.id === id)!, land = !x.u && x.id !== 'card'; return [x, land ? x.h : x.w, land ? x.w : x.h] as const; };
function show(h: boolean) {
  home = h; closeMenu(); if (!h) { if (!ed.root.isConnected) app.replaceChildren(ed.root); ed.v.resize(); ed.render(); return; }
  renderHome(app, { version, back: tabs.length ? () => go(Math.max(0, cur)) : undefined, theme: themeOf, setTheme, newDialog: () => void newFile(), preset: id => { const [x, w, h] = ready(id); create({ w, h, unit: x.u ?? (p.unit === 'px' ? 'mm' : p.unit), color: '#ffffff' }); }, presetSize: id => { const [x, w, h] = ready(id), n = (v: number) => Math.round(x.u ? v : v / 72 * 25.4); return `${n(w)} × ${n(h)} ${x.u ?? 'mm'}`; }, openAny: () => void openAny(), clip: () => void fromClip(), openPath: x => void openPath(x), settings: openSettings, about: () => void about(version) });
}
function create(n: NewDoc) { p.unit = n.unit; persist(p); const l = Array.from({ length: n.n ?? 1 }, (_, i) => newBoard(`${t('board')} ${i + 1}`, n.w, n.h, 0, 0, n.color)); const d = newDoc(gridBoards(l, n.cols ?? 1, n.gap ?? 0), `${t('layer')} 1`, n.unit); add(n.cmyk ? setMode(d, true) : d, new Map(), null, ''); }
async function newFile() { const r = await askNew(p.unit); if (r) create(r); }
const FILES = ['stpvertex', 'svg', 'pdf', 'ai', 'eps', ...Object.keys(IMG)];
async function openAny() { const f = await pickFiles(FILES, 'Stippla Vertex', true).catch(() => []); if (f.length) await load(f); }
async function place() { const f = await pickFiles(FILES.slice(1), t('place').replace('…', ''), true).catch(() => []); if (f.length) await load(f, true); }
async function openPath(path: string) { const i = tabs.findIndex((x, k) => (k === cur ? s : x.st!).path?.toLowerCase() === path.toLowerCase()); if (i >= 0) { go(i); return; } try { await load([await readPath(path)]); } catch { toast(t('errOpen'), true); } }
const stem = (n: string) => n.replace(/\.[^.]+$/, '');
type In = { doc: Doc; assets: Map<string, Asset>; lossy: boolean };
const layersOf = (l: { name: string; items: Item[]; hide?: boolean }[]): Layer[] => { const o = l.filter(k => k.items.length).map((k, i) => ({ ...newLayer(k.name || `${t('layer')} ${i + 1}`, i), items: k.items, visible: !k.hide })); return o.length ? o : [newLayer(`${t('layer')} 1`)]; };
/** SVG, PDF, AI ya da görselden yeni belge üretir; vazgeçilirse null. */
async function convert(f: Picked): Promise<In | null> {
  const x = extOf(f.name), assets = new Map<string, Asset>(), isPdfFile = String.fromCharCode(...f.data.subarray(0, 1024)).includes('%PDF-');
  if (x === 'eps' || (x === 'ai' && !isPdfFile)) { const { isEps } = await import('./ps/run'); if (isEps(f.data)) { ed.busy(true); try { const r = await (await import('./epsin')).importEps(f.data, assets).catch(e => { console.error(e); throw new Error('eps'); }); return { doc: setMode({ ...newDoc(r.boards.map((b, i) => newBoard(`${t('board')} ${i + 1}`, b.w, b.h, ...r.at[i])), '', p.unit === 'px' ? 'mm' : p.unit), layers: layersOf(r.layers) }, r.cmyk), assets, lossy: r.lossy }; } finally { ed.busy(false); } } if (x === 'eps' && !isPdfFile) throw new Error('eps'); }
  if (x === 'pdf' || x === 'ai' || x === 'eps') {
    if (!isPdfFile) throw new Error(x === 'ai' ? 'ai' : 'format'); const { hasText, importPdf, openPdf } = await import('./pdfin'); let d; ed.busy(true); try { d = await openPdf(f.data); } finally { ed.busy(false); } const o = await pdfDialog(d.numPages, await hasText(d)); if (!o) { void d.loadingTask.destroy(); return null; }
    ed.busy(true); try { const r = await importPdf(d, o.pages, o.text, assets, n => o.pages.length > 1 ? `${t('page')} ${n}` : `${t('layer')} 1`); return { doc: setMode({ ...newDoc(r.boards.map((b, i) => newBoard(`${t('board')} ${i + 1}`, b.w, b.h, ...r.at[i])), '', p.unit === 'px' ? 'mm' : p.unit), layers: layersOf(r.layers) }, r.cmyk), assets, lossy: r.lossy }; } finally { ed.busy(false); }
  }
  if (x === 'svg') { const r = importSvg(new TextDecoder().decode(f.data), assets), b = r.boards[0], px = !/\bwidth\s*=\s*["'][^"']*(mm|cm|in|pt)["']/i.test(new TextDecoder().decode(f.data.subarray(0, 4000))); return { doc: { ...newDoc([newBoard(`${t('board')} 1`, b.w, b.h, b.x, b.y)], '', px ? 'px' : p.unit === 'px' ? 'mm' : p.unit), layers: layersOf(r.layers) }, assets, lossy: r.lossy }; }
  const mime = IMG[x]; if (!mime) throw new Error('format'); const b = await createImageBitmap(new Blob([f.data as BlobPart], { type: mime })), id = 'img0'; assets.set(id, { mime, data: f.data }); const l = newLayer(`${t('layer')} 1`), d = newDoc([newBoard(`${t('board')} 1`, b.width, b.height)], '', 'px'); d.layers = [{ ...l, items: [{ t: 'img', ...base(), asset: id, w: b.width, h: b.height, m: [1, 0, 0, 1, 0, 0] }] }]; b.close(); return { doc: d, assets, lossy: false };
}
/** Açar; into: açık belgeye yerleştirir. */
async function load(f: Picked[], into = false) {
  try {
    const own = f.filter(x => extOf(x.name) === 'stpvertex'); for (const x of own) { const r = unpack(x.data), i = x.path ? tabs.findIndex((q, k) => (k === cur ? s : q.st!).path === x.path) : -1; if (i >= 0) { go(i); continue; } add(r.doc, r.assets, x.path, x.name); if (x.path) { await ed.media.all(); recents.add(x.path, ed.fileName, ed.thumb()); } }
    const ok = f.filter(x => FILES.includes(extOf(x.name)) && !own.includes(x)); if (!ok.length) { if (own.length) return; toast(t('errOpen'), true); return; }
    if (into && !home) {
      for (const x of ok) { const m = IMG[extOf(x.name)]; if (m) { await ed.placeImage(x.data, m); continue; } const r = await convert(x); if (!r) continue; ed.insert(ed.adopt(r.doc.layers.filter(l => l.visible).flatMap(l => l.items), r.assets)); if (r.lossy) toast(t('imported')); } return;
    }
    for (const x of ok) { const r = await convert(x); if (!r) continue; add(r.doc, r.assets, null, stem(x.name)); if (r.lossy) toast(t('imported')); if (x.path) { await ed.media.all(); recents.add(x.path, x.name, ed.thumb()); } }
  } catch (e) { console.error(e); toast(t((e as Error)?.message === 'ai' ? 'errAi' : (e as Error)?.message === 'eps' ? 'errEps' : 'errOpen'), true); }
}
async function fromClip() {
  try { for (const i of await navigator.clipboard.read()) { const m = i.types.find(x => x.startsWith('image/') && x !== 'image/svg+xml'); if (m) { await load([{ name: `${t('clipboard')}.${m === 'image/jpeg' ? 'jpg' : 'png'}`, path: null, data: new Uint8Array(await (await i.getType(m)).arrayBuffer()) }]); s.name = ''; return; } if (i.types.includes('text/plain')) { const x = await (await i.getType('text/plain')).text(); if (/<svg[\s>]/i.test(x)) { await load([{ name: `${t('clipboard')}.svg`, path: null, data: new TextEncoder().encode(x) }]); s.name = ''; return; } } } } catch { /* görsel yok ya da izin yok */ } toast(t('errClip'), true);
}
let saving = false;
async function save(as = false): Promise<boolean> {
  if (saving) return false; saving = true; const d = s.doc;
  try {
    const data = () => pack(d, s.assets); if (s.path && !as) await writePath(s.path, await data()); else { const r = await saveAs(ed.fileName, 'stpvertex', 'Stippla Vertex', data); if (!r) return false; if (desktop) s.path = r; s.name = r.split(/[\\/]/).pop()!; }
    s.markSaved(d); keep(); toast(t('saved')); if (s.path) recents.add(s.path, ed.fileName, ed.thumb()); return true;
  } catch (e) { console.error(e); toast(t('errSave'), true); return false; } finally { saving = false; }
}
/** Kaydedilmemiş iş varsa sorar; devam edilebilirse true. */
async function leave(): Promise<boolean> {
  if (cur < 0 || !s.dirty) return true; if (home) show(false); const q = document.createElement('p'); q.textContent = t('saveQ2'); const r = await dialog(t('saveQN').replace('{0}', ed.fileName), [q], [{ label: t('dontSave'), value: 'no', cls: 'left' }, { label: t('cancel'), value: '' }, { label: t('save'), value: 'ok' }]);
  if (r === 'no') return true; return r === 'ok' ? save() : false;
}
// kaza sonucu kapanmaya karşı: durunca kurtarma dosyası
let last: Doc[] = [], idle = 0; s.on(() => { clearTimeout(idle); idle = window.setTimeout(keep, 4000); });
function keep() { const l = tabs.map((x, i) => i === cur ? s : x.st!).filter(dirtyOf), d = l.map(x => x.doc); if (d.length === last.length && d.every((x, i) => x === last[i])) return; last = d; void (d.length ? packAll(l.map(x => ({ name: x.name, path: x.path, doc: x.doc, assets: x.assets }))).then(z => last === d ? recovery.write(z) : undefined) : recovery.clear()); }
/** Pencere kapanmadan önce kaydedilmemiş her belgeyi sorar. */
async function leaveAll() { for (let i = 0; i < tabs.length; i++) { if (!dirtyOf(i === cur ? s : tabs[i].st!)) continue; go(i); if (!await leave()) return false; } last = []; void recovery.clear(); return true; }
async function saveCopy() { try { const d = s.doc, r = await saveAs(`${ed.fileName} ${t('copyB')}`, 'stpvertex', 'Stippla Vertex', () => pack(d, s.assets)); if (r) toast(t('saved')); } catch (e) { console.error(e); toast(t('errSave'), true); } }

document.addEventListener('contextmenu', e => { if (!(e.target as HTMLElement).closest('input,textarea')) e.preventDefault(); });
document.addEventListener('keydown', e => { if (!home || document.querySelector('dialog[open]')) return; if (!(e.ctrlKey || e.metaKey)) return; const k = e.key.toLowerCase(); if (k === 'n') { e.preventDefault(); void newFile(); } else if (k === 'o') { e.preventDefault(); void openAny(); } else if (k === ',') { e.preventDefault(); openSettings(); } });
document.addEventListener('paste', e => { if (!home || (e.target as HTMLElement).closest('input')) return; const f = [...e.clipboardData!.files].filter(x => FILES.includes(extOf(x.name))); if (f.length) { e.preventDefault(); void Promise.all(f.map(fromFile)).then(x => load(x)); } });
const drop = (on: boolean) => { app.dataset.drop = t('drop'); app.classList.toggle('dropping', on); };
document.addEventListener('dragover', e => { e.preventDefault(); if (e.dataTransfer?.types.includes('Files')) drop(true); }); document.addEventListener('dragleave', e => { if (!e.relatedTarget) drop(false); });
document.addEventListener('drop', e => { e.preventDefault(); drop(false); const f = [...(e.dataTransfer?.files ?? [])]; if (f.length) void Promise.all(f.map(fromFile)).then(x => load(x, true)); });

/** Pencere perdeliyken ilk çizimi bekler; perde ondan sonra kalkar. */
const painted = () => Promise.race([new Promise<void>(ok => requestAnimationFrame(() => requestAnimationFrame(() => ok()))), new Promise<void>(ok => setTimeout(ok, 1500))]);
async function boot() {
  const st = await startup(); version = st.version; if (st.test) expose(); studioTheme = st.theme; setLang(p.lang || (st.language as Lang) || 'en'); applyTheme(); await Promise.all(['400 20px Inter', '600 20px Inter'].map(f => document.fonts.load(f))).catch(() => { });
  // Dosyayla açıldıysa ana ekran hiç görünmesin. PDF soru sorabilir: pencere o zaman da görünür.
  let opening: Promise<void> | null = null; if (st.file) { opening = openPath(st.file).then(() => { if (home) show(true); }); await Promise.race([opening, new Promise<void>(ok => { const m = new MutationObserver(() => { if (document.querySelector('dialog[open]')) { m.disconnect(); ok(); } }); m.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] }); setTimeout(ok, 1500); })]); } else show(true);
  if (win) {
    await painted(); await invoke('show_window', { dark: document.documentElement.dataset.theme === 'dark' }); await win.onCloseRequested(async e => { e.preventDefault(); if (await leaveAll()) await win!.destroy(); });
    await win.onDragDropEvent(e => { const d = e.payload; if (d.type === 'enter' || d.type === 'over') drop(true); else { drop(false); if (d.type === 'drop' && d.paths.length) void Promise.all(d.paths.map(readPath)).then(x => load(x, true), () => toast(t('errOpen'), true)); } });
    await listen<string>('open-file', e => void openPath(e.payload));
    await listen('studio-settings', async () => { const n = await invoke<{ theme: string | null; language: string | null }>('startup'); studioTheme = n.theme; if (!p.lang && n.language) setLang(n.language as Lang); applyTheme(); if (home) show(true); });
  }
  if (opening) await opening;
  else if (st.recovery) { const q = document.createElement('p'); q.textContent = t('recovered2'); const r = await dialog(t('recovered'), [q], [{ label: t('discard'), value: 'no' }, { label: t('recover'), value: 'ok' }]); if (r === 'ok') try { for (const x of unpackAll(await recovery.read())) add(x.doc, x.assets, x.path, x.name, false); } catch { toast(t('errOpen'), true); } else void recovery.clear(); }
}
const expose = () => Object.assign(window, { vertex: { s, ed, p, go, close, tabs: () => tabs.length, keep, unpackAll, pack, unpack, save, load, convert, writePath, readPath, recovery, toPdf: async (textPaths = false) => (await import('./pdfout')).toPdf(s.doc, s.doc.boards, s.assets, { textPaths }) } });
if (import.meta.env.DEV) expose();
void boot();
