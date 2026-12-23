import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

it('her npm paketi lisans listesinde, kurulu sürümüyle', () => {
  const list = readFileSync('public/THIRD-PARTY-NOTICES.txt', 'utf8'), lock = JSON.parse(readFileSync('package-lock.json', 'utf8')).packages, deps = Object.keys(JSON.parse(readFileSync('package.json', 'utf8')).dependencies);
  for (const n of deps.filter(n => n !== '@expo-google-fonts/inter')) expect(list).toContain(`\n${n} ${lock['node_modules/' + n].version} - `);
  expect(list).toContain(readFileSync('scripts/licences/icons.txt', 'utf8').trim()); expect(list).toContain('\nInter (interface font) - OFL-1.1'); expect(readFileSync('public/OFL-Inter.txt', 'utf8')).toContain('SIL OPEN FONT LICENSE Version 1.1');
});

// PDF.js bu yazı tipinin eski, GPL-2 sürümünü getirir; public içindeki 2.1.5 (OFL) onunla değiştirilmemeli.
it('Liberation Sans OFL sürümü', () => {
  expect(readFileSync('public/pdfjs/standard_fonts/LICENSE_LIBERATION', 'utf8')).toContain('SIL OPEN FONT LICENSE Version 1.1');
  for (const n of ['Regular', 'Bold', 'Italic', 'BoldItalic']) expect(readFileSync(`public/pdfjs/standard_fonts/LiberationSans-${n}.ttf`).includes(Buffer.from('SIL Open Font License', 'utf16le').swap16())).toBe(true);
});
