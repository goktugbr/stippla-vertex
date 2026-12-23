// CMYK ve EPS denemesi: arayüzden belge kipi, mürekkep sürgüleri, EPS verip geri açma. `npx vite` açıkken çalışır.
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const out = process.argv[2] ?? '/tmp/v'; mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] }), errs = [];
for (const lang of ['en', 'tr', 'de']) {
  const cx = await b.newContext({ viewport: { width: 1400, height: 1000 }, colorScheme: 'dark', acceptDownloads: true }), p = await cx.newPage(), st = (f, a) => p.evaluate(f, a), wait = ms => p.waitForTimeout(ms), shot = n => p.screenshot({ path: `${out}/i-${lang}-${n}.png` });
  p.on('pageerror', e => errs.push(e.stack)); p.on('console', m => m.type() === 'error' && !m.text().includes('404') && !m.text().startsWith('Error: eps') && errs.push(m.text()));
  await p.goto('http://localhost:5201/'); await st(async l => { (await import('/src/i18n.ts')).setLang?.(l); }, lang); await wait(100);
  await p.click('.home .primary'); await p.waitForSelector('dialog'); await p.locator('dialog').getByText('CMYK', { exact: false }).first().click(); await shot('yeni'); await p.click('dialog .primary'); await p.waitForSelector('.work'); await wait(300);
  assert.equal(await st(() => window.vertex.s.doc.mode), 'cmyk'); assert.match(await p.locator('.dtab').first().textContent(), /CMYK/);
  // mürekkep sürgüsü tam değeri saklar
  await st(() => { const { s, ed } = window.vertex; ed.run('F6'); }).catch(() => { }); await p.keyboard.press('m'); { const r = await p.locator('.stage').boundingBox(); await p.mouse.move(r.x + 400, r.y + 300); await p.mouse.down(); await p.mouse.move(r.x + 600, r.y + 450, { steps: 6 }); await p.mouse.up(); } await wait(100);
  await p.keyboard.press('F6'); await wait(150); for (const [k, v] of [['inkc', '83'], ['inkm', '17'], ['inky', '42'], ['inkk', '9']]) { await p.locator(`[data-k="${k}"]:visible`).first().fill(v); await p.keyboard.press('Enter'); await wait(60); } await shot('renk');
  const ink = await st(async () => { const { inkOf } = await import('/src/ink.ts'), e = window.vertex.s.picked[0]; return inkOf(e.fill.c).map(x => Math.round(x * 100)); }); assert.deepEqual(ink, [83, 17, 42, 9]);
  // EPS olarak ver, geri aç
  await p.keyboard.press('Escape'); await p.keyboard.press('Control+e'); await p.waitForSelector('dialog[open]'); await p.locator('dialog').getByText('EPS', { exact: true }).click(); await wait(80); await shot('eps');
  const [d] = await Promise.all([p.waitForEvent('download'), p.locator('dialog .primary').click()]); const f = `${out}/i-${lang}.eps`; await d.saveAs(f); const raw = readFileSync(f); assert.match(raw.toString('latin1').slice(0, 30), /^%!PS-Adobe-3\.0 EPSF/);
  const open = async (name, path) => st(async ([name, d]) => { await window.vertex.load([{ name, path: null, data: Uint8Array.from(atob(d), c => c.charCodeAt(0)) }]); }, [name, readFileSync(path).toString('base64')]);
  await wait(200); await open('geri.eps', f); await wait(800); assert.equal(await st(() => window.vertex.s.doc.mode), 'cmyk'); const back = await st(async () => { const { inkOf } = await import('/src/ink.ts'); return window.vertex.s.doc.layers.flatMap(l => l.items).map(function g(e) { return e.items ? e.items.map(g) : e.fill?.k === 'solid' ? inkOf(e.fill.c).map(x => Math.round(x * 100)).join() : ''; }).flat(9); }); assert(back.includes('83,17,42,9'), 'geri: ' + back);
  await open('ornek.eps', 'tests/data/ornek.eps'); await wait(800); await shot('ornek'); assert((await st(() => window.vertex.s.doc.layers.flatMap(l => l.items).length)) >= 1);
  await open('bozuk.eps', 'package.json'); await wait(300); await shot('bozuk'); console.log('ok', lang); await cx.close();
}
assert.deepEqual(errs, []); await b.close(); console.log('hepsi geçti');
