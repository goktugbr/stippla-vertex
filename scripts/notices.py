# Uygulamayla dağıtılan üçüncü taraf parçaların lisans listesini üretir: public/THIRD-PARTY-NOTICES.txt
# Çalıştırma: python3 scripts/notices.py  (npm ci yapılmış olmalı; cargo ve npm gerekir). Bağımlılık değişince yeniden çalıştır.
import io, json, re, subprocess, tarfile, tempfile, urllib.request, zipfile
from pathlib import Path
root = Path(__file__).resolve().parent.parent
mods = root / 'node_modules'
FILE = re.compile(r'^(un)?licen[cs]e|^copying|^copyright|^notice', re.I)
def files(d): return sorted(p for p in d.iterdir() if p.is_file() and FILE.match(p.name) and not p.name.endswith('.spdx'))
def text(p): return p.read_text('utf-8', 'replace').replace('\r\n', '\n').strip().lstrip('\ufeff')
def run(*a, cwd=root): return subprocess.run(a, cwd=cwd, check=True, capture_output=True, text=True).stdout
def mit(who): return f'The MIT License (MIT)\n\nCopyright (c) {who}\n\n' + MIT
MIT = text(mods / 'fflate/LICENSE').split('\n\n', 2)[2]
def get(u): return urllib.request.urlopen(u, timeout=120).read()
groups, miss = [], []
def add(group, name, ver, lic, texts): groups.append((group, name, ver, lic, texts))

# npm paketleri (yalnız uygulamaya girenler)
SKIP = ('@napi-rs/', '@tauri-apps/plugin-dialog', '@expo-google-fonts/inter')
for d in sorted({Path(l) for l in run('npm', 'ls', '--omit=dev', '--all', '--parseable').splitlines()[1:]}):
    j = json.loads((d / 'package.json').read_text()); n = j['name']
    if n.startswith(SKIP): continue
    t = [text(p) for p in files(d)]
    if n == '@pdf-lib/fontkit': t = [mit('Devon Govett and Andrew Dillon')]
    if j['license'] == 'Apache-2.0 OR MIT': t = [text(d / 'LICENSE-MIT')]
    if not t: raise SystemExit(f'lisans metni yok: {n}')
    add('JavaScript packages', n, j['version'], j['license'], t)
add('JavaScript packages', '@tauri-apps/plugin-dialog', json.loads((mods / '@tauri-apps/plugin-dialog/package.json').read_text())['version'], 'MIT OR Apache-2.0', [mit('2017 - Present Tauri Apps Contributors')])

# fontkit'in içine gömülü paketler; ayrı kurulmadıkları için metinleri npm'den alınır
OWN = {'@pdf-lib/brotli': 'Devon Govett', '@pdf-lib/restructure': 'Devon Govett', '@pdf-lib/unicode-properties': 'Devon Govett', 'dfa': 'Devon Govett', 'unicode-trie': 'Devon Govett', 'tiny-inflate': 'Devon Govett'}
with tempfile.TemporaryDirectory() as tmp:
    for spec in ('@pdf-lib/brotli', '@pdf-lib/restructure', '@pdf-lib/unicode-properties', 'dfa@1', 'unicode-trie@0.3', 'tiny-inflate@1', 'clone@1', 'deep-equal@1', 'buffer@5', 'base64-js@1', 'ieee754@1', 'iconv-lite@0.4'):
        f = json.loads(run('npm', 'pack', spec, '--json', '--ignore-scripts', cwd=tmp)); f = (f if isinstance(f, list) else list(f.values()))[-1]
        with tarfile.open(Path(tmp) / f['filename']) as z:
            m = {Path(x.name).name: x for x in z.getmembers() if x.isfile() and x.name.count('/') == 1}
            j = json.load(z.extractfile(m['package.json'])); t = [z.extractfile(x).read().decode('utf-8', 'replace').replace('\r\n', '\n').strip() for n, x in sorted(m.items()) if FILE.match(n)]
        lic = j.get('license') or 'MIT'; lic = lic if isinstance(lic, str) else lic['type']
        if not t:
            if j['name'] not in OWN: raise SystemExit(f"lisans metni yok: {j['name']}")
            t = [mit(OWN[j['name']])]
        add('JavaScript packages', j['name'], j['version'], lic, t)

# Rust paketleri (yalnız Windows programına bağlananlar)
crates = {tuple(l.split(' ')[:2]) for l in run('cargo', 'tree', '--locked', '--target', 'x86_64-pc-windows-msvc', '-e', 'normal', '--prefix', 'none', cwd=root / 'src-tauri').splitlines() if l}
meta = json.loads(run('cargo', 'metadata', '--format-version', '1', '--locked', '--filter-platform', 'x86_64-pc-windows-msvc', cwd=root / 'src-tauri'))
for p in sorted(meta['packages'], key=lambda p: (p['name'], p['version'])):
    if (p['name'], 'v' + p['version']) not in crates or p['name'] == 'stippla-vertex': continue
    d, lic = Path(p['manifest_path']).parent, p['license']; f = files(d); m = [x for x in f if 'mit' in x.name.lower()]
    if m and ' AND ' not in lic: f = m
    t = [text(x) for x in f]
    if p['name'] == 'alloc-stdlib' and not t: t = [get('https://raw.githubusercontent.com/dropbox/rust-alloc-no-stdlib/master/LICENSE').decode().strip()]
    if not t:
        who = ', '.join(re.sub(r'\s*<.*?>', '', a) for a in p['authors']) or f"The {p['name']} authors ({p['repository']})"
        if 'MIT' in lic: t = [mit(who)]
        elif lic == 'MPL-2.0': t = ['MPL-2.0']
        else: miss.append(f"{p['name']} {p['version']} {lic} {p['repository']}")
    add('Rust crates', p['name'], p['version'], lic, t)

# webview2-com-sys, Microsoft'un yükleyicisini programa bağlar; lisansı NuGet paketindedir
wv = max((v for v in json.loads(get('https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/index.json'))['versions'] if '-' not in v), key=lambda v: [int(x) for x in v.split('.')])
with zipfile.ZipFile(io.BytesIO(get(f'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/{wv}/microsoft.web.webview2.{wv}.nupkg'))) as z: add('Rust crates', 'WebView2 loader (part of webview2-com-sys)', '', 'BSD-3-Clause', [z.read('LICENSE.txt').decode('utf-8-sig').replace('\r\n', '\n').strip()])
if miss: raise SystemExit('lisans metni yok: ' + '; '.join(miss))

# Hazır dosyalar
P = root / 'public/pdfjs'
add('Fonts and data', 'Inter (interface font)', '', 'OFL-1.1', [text(root / 'public/OFL-Inter.txt')])
for n, lic, f in (('Liberation Sans 2.1.5 (stand-in font for PDF files)', 'OFL-1.1', 'standard_fonts/LICENSE_LIBERATION'), ('Foxit fonts (stand-in fonts for PDF files)', 'BSD-3-Clause', 'standard_fonts/LICENSE_FOXIT'), ('CMap resources', 'BSD-3-Clause', 'cmaps/LICENSE'), ('CGATS001Compat-v2-micro colour profile', 'CC0-1.0', 'iccs/LICENSE')):
    t = text(P / f)
    if {'OFL-1.1': 'SIL OPEN FONT LICENSE', 'BSD-3-Clause': 'Redistribution and use in source and binary forms', 'CC0-1.0': 'CC0 1.0 Universal'}[lic] not in re.sub(r'\s*(%%Copyright:|//)\s*', ' ', t): raise SystemExit(f'lisans metni {lic} değil: {n}')
    add('Fonts and data', n, '', lic, [t])
add('Fonts and data', 'FOGRA39L coated colour profile (from colord)', '', 'CC0-1.0', ['This profile is free of known copyright restrictions.']); lib = {'OPENJPEG': 'OpenJPEG', 'JBIG2': 'JBIG2 decoder', 'QCMS': 'qcms', 'QUICKJS': 'QuickJS'}
for k, n in lib.items(): add('Fonts and data', f'{n} (WebAssembly, used by PDF.js)', '', 'see text', [text(P / f'wasm/LICENSE_{k}'), text(P / f'wasm/LICENSE_PDFJS_{k}')])
add('Fonts and data', 'Shared Stippla icons (some adapted from Feather, Lucide and Tabler Icons)', '', 'MIT and ISC', [text(root / 'scripts/licences/icons.txt')])
add('Installer', 'NSIS (the setup program)', '', 'Zlib, bzip2 and CPL-1.0', [text(root / 'scripts/licences/nsis.txt')])

num, order = {}, []
def ref(t):
    k = re.sub(r'\s+', ' ', t)
    if k not in num: order.append(t); num[k] = len(order)
    return num[k]
out = ['Stippla Vertex - third-party notices', '', 'Stippla Vertex is free software under the GNU General Public License, version 3 or later.', 'It contains the works listed below. Each stays under its own licence; the number in', 'brackets points to the licence text further down.', '', 'PDF.js: the worker file is modified by scripts/pdfworker.mjs in the Stippla Vertex source', 'so that the original CMYK values of a PDF are kept. Nothing else is changed.', 'Crates under MPL-2.0 are used unchanged; their source is at https://crates.io/crates/<name>.']
MPL = next(t for g in groups for t in g[4] if t.startswith('Mozilla Public License'))
for g in dict.fromkeys(x[0] for x in groups):
    out += ['', g, '-' * len(g)]
    for _, n, v, lic, ts in (x for x in groups if x[0] == g): out.append(f"{n}{' ' + v if v else ''} - {lic} " + ''.join(f'[{ref(MPL if t == "MPL-2.0" else t)}]' for t in ts))
for i, t in enumerate(order, 1): out += ['', '=' * 80, f'[{i}]', '', t]
(root / 'public/THIRD-PARTY-NOTICES.txt').write_text('\n'.join(out) + '\n', 'utf-8', newline='\n'); print(len(groups), 'parça,', len(order), 'lisans metni')
