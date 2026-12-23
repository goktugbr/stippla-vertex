// Derlenen uygulamayı dener. Önce: STIPPLA_WINDOW="x,y,g,y" ve WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333 ile aç.
// node e2e/app.mjs <çıktı klasörü>
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdirSync, statSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
const out = resolve(process.argv[2]); mkdirSync(out, { recursive: true });
const b = await chromium.connectOverCDP(`http://127.0.0.1:${process.env.CDP ?? 9333}`), p = b.contexts()[0].pages()[0], errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
await p.waitForSelector('.home'); await p.locator('dialog button[value=no]').click({ timeout: 1500 }).catch(() => { });
console.log(await p.evaluate(() => ({ url: location.href, dpr: devicePixelRatio, w: innerWidth, h: innerHeight, theme: document.documentElement.dataset.theme, lang: document.documentElement.lang, title: document.title })));
await p.screenshot({ path: join(out, 'app-home.png') }); await p.click('.card'); await p.waitForTimeout(400); if (await p.locator('dialog[open]').count()) await p.locator('dialog[open] button.primary, dialog[open] button[value=ok]').first().click(); await p.waitForSelector('.work'); await p.waitForTimeout(300);

// Yazı tipleri ve dosya yazma/okuma
const fonts = await p.evaluate(async () => { const l = await window.__TAURI_INTERNALS__.invoke('font_list'), bir = async n => { const f = l.find(x => x.family === n); if (!f) return null; const d = await window.__TAURI_INTERNALS__.invoke('font_data', { id: f.id }); return d.byteLength; }; return { count: l.length, families: new Set(l.map(f => f.family)).size, arial: await bir('Arial'), cambria: await bir('Cambria'), segoe: await bir('Segoe UI') }; });
console.log(fonts); assert(fonts.count > 50 && fonts.arial > 1e5);
const dir = out.replaceAll('\\', '/'), file = dir + '/Deneme çğş.stpvertex';
const io = await p.evaluate(async ({ file, dir }) => {
  const { s, pack, unpack, writePath, readPath, recovery, convert } = window.vertex; const { x, y, w, h } = s.doc.boards[0], svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300"><defs><linearGradient id="g"><stop stop-color="#0a84ff"/><stop offset="1" stop-color="#bf5af2"/></linearGradient></defs><rect x="20" y="20" width="160" height="110" rx="18" fill="url(#g)"/><circle cx="280" cy="80" r="56" fill="#ff9f0a" stroke="#1d1d1f" stroke-width="4"/><path d="M30 190C90 130 140 260 210 190S320 150 370 200" fill="none" stroke="#30d158" stroke-width="8" stroke-linecap="round"/><text x="30" y="270" font-family="Arial" font-size="36" font-weight="700" fill="#1d1d1f">Şekil ve ığüşöç</text><text x="300" y="270" font-family="Cambria" font-size="28">Ağaç</text></svg>`;
  await writePath(dir + '/ornek.svg', new TextEncoder().encode(svg)); window.dispatchEvent(new Event('focus')); const z = await pack(s.doc, s.assets); await writePath(file, z); const r = await readPath(file); await recovery.write(z); const q = await recovery.read(); await recovery.clear(); let bad = 'izin verdi'; try { await writePath(file.replace('.stpvertex', '.exe'), z); } catch (e) { bad = String(e); } let badFont = 'izin verdi'; try { await window.__TAURI_INTERNALS__.invoke('font_data', { id: '../a' }); } catch (e) { badFont = String(e); }
  return { board: [x, y, w, h], name: r.name, same: r.data.length === z.length && q.length === z.length, layers: unpack(r.data).doc.layers.length, bad, badFont };
}, { file, dir });
console.log(io); assert(io.same && io.layers >= 1 && io.bad === 'type' && io.badFont === 'font'); assert(statSync(file).size > 100);

// Bir çizimi aç
const pdf = await p.evaluate(async ({ dir }) => {
  const { s, load, readPath } = window.vertex; await load([await readPath(dir + '/ornek.svg')]); await new Promise(r => setTimeout(r, 800));
  const n = s.doc.layers.flatMap(l => l.items).length; return { n, names: s.doc.layers.map(l => l.name) };
}, { dir }); console.log(pdf); assert(pdf.n >= 4);
await p.screenshot({ path: join(out, 'app-work.png') });
{ const n = await p.locator('.dtab').count(); assert(n >= 2, 'sekmeler ' + n); await p.keyboard.press('Control+Tab'); await p.waitForTimeout(150); await p.keyboard.press('Control+Shift+Tab'); await p.waitForTimeout(150); const b0 = await p.evaluate(() => window.vertex.s.doc.boards.length); await p.evaluate(() => window.vertex.ed.run('newBoard')); await p.waitForTimeout(150); assert.equal(await p.evaluate(() => window.vertex.s.doc.boards.length), b0 + 1); await p.screenshot({ path: join(out, 'app-boards.png') }); await p.keyboard.press('Control+z'); await p.waitForTimeout(100); for (const s of ['.bar1', '.ctl', '.toolbar', '.dtabs', '.strip', '.side', '.status']) assert(await p.locator(s).isVisible(), s); }
// PDF'i sistem yazı tipleriyle yaz, geri aç, yazıları karşılaştır
await p.evaluate(async ({ dir }) => {
  const { load, readPath, writePath, toPdf } = window.vertex; await writePath(dir + '/ornek.pdf', await toPdf()); await writePath(dir + '/ornek-yol.pdf', await toPdf(true)); void load([await readPath(dir + '/ornek.pdf')]);
}, { dir }); await p.waitForTimeout(1500); await p.screenshot({ path: join(out, 'app-pdf-open.png') }); if (await p.locator('dialog[open] .primary').count()) { await p.locator('dialog[open] .primary').first().click(); await p.waitForTimeout(1500); }
await p.screenshot({ path: join(out, 'app-pdf.png') }); const raw = readFileSync(join(out, 'ornek.pdf')); console.log({ pdf: raw.length, yol: statSync(join(out, 'ornek-yol.pdf')).size, geri: await p.evaluate(() => window.vertex.s.doc.layers.flatMap(l => l.items).length) }); assert(raw.length > 3000);
await p.keyboard.press('Control+e').catch(() => { }); await p.waitForTimeout(500); if (await p.locator('dialog[open]').count()) { await p.screenshot({ path: join(out, 'app-export.png') }); await p.keyboard.press('Escape'); }
// EPS açma (ayrı iş parçacığı) ve CMYK belge kipi
writeFileSync(join(out, 'ornek.eps'), readFileSync(new URL('../tests/data/ornek.eps', import.meta.url))); await p.evaluate(async ({ dir }) => { const { load, readPath } = window.vertex; void load([await readPath(dir + '/ornek.eps')]); }, { dir }); await p.waitForTimeout(1500); await p.screenshot({ path: join(out, 'app-eps.png') });
{ const r = await p.evaluate(() => ({ mode: window.vertex.s.doc.mode, n: window.vertex.s.doc.layers.flatMap(l => l.items).length, tab: document.querySelector('.dtab[aria-selected=true], .dtab.on')?.textContent })); console.log('eps', r); assert.equal(r.mode, 'cmyk'); }
const speed = await p.evaluate(async () => {
  const { s, ed, pack } = window.vertex, base = s.doc.layers.flatMap(l => l.items).find(e => e.t === 'path'), fr = () => new Promise(r => requestAnimationFrame(() => setTimeout(r))), l = []; for (let i = 0; i < 20000; i++) { const x = (i % 200) * 5.8, y = Math.floor(i / 200) * 8, k = [x, y, x, y, x + 3, y, x + 5, y + 4, x + 5, y + 2, x + 5, y + 6, x, y + 8, x + 3, y + 8, x, y + 8]; l.push({ ...base, live: undefined, id: 'x' + i, subs: [{ c: true, p: k }], fill: { k: 'solid', c: '#' + ((i * 7919) % 0xffffff).toString(16).padStart(6, '0') } }); }
  s.set({ layers: [{ ...s.doc.layers[0], items: l }] }); await fr(); await fr(); const T = {}, t = async (n, f) => { const a = performance.now(); await f(); T[n] = Math.round(performance.now() - a); };
  await t('10 kaydırma', async () => { for (let i = 0; i < 10; i++) { const m = ed.v.m.slice(); m[4] += 3; ed.v.setM(m); await fr(); } }); await t('10 yakınlaştırma', async () => { for (let i = 0; i < 10; i++) { ed.v.zoomAt(300, 300, 1.05); await fr(); } }); await t('kaydet', () => pack(s.doc, s.assets)); return T;
}); console.log(speed);
await p.screenshot({ path: join(out, 'app-20000.png') }); assert.deepEqual(errs, []); console.log('uygulama denemesi geçti'); await b.close();
