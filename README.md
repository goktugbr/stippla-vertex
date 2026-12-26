# Stippla Vertex

A free vector editor for Windows: logos, icons, drawings and print work. Open source, no account, no payment.

- Pen, shapes, brush, text, gradients, shape building, several artboards in one file, several files in tabs
- Opens SVG, PDF, EPS and AI files that contain PDF data
- Exports SVG, PDF, EPS, PNG, JPG and WebP
- RGB and CMYK documents; ink values are kept exactly from file to print PDF
- English, Turkish and German; light and dark

## Install

You install Stippla Vertex from **Stippla Studio**, the free app that holds all Stippla apps. Download Stippla Studio from [stippla.com](https://stippla.com) and choose Vertex there.

## Build

You need Node.js, Rust (MSVC toolchain) and the Tauri 2 prerequisites for Windows.

```
npm ci
npm test
npx tauri build --bundles nsis
```

The setup program is written to `src-tauri/target/release/bundle/nsis`. `scripts/build.ps1` does the same inside the Stippla Studio folder layout. For work on the interface alone, `npx vite` serves it at http://localhost:5201.

## Where things are

| Path | Contents |
|---|---|
| `src/` | Interface and drawing engine (TypeScript, Canvas 2D) |
| `src-tauri/` | Desktop shell (Tauri 2); `fonts.rs` reads the system fonts, `place.rs` fits the window to the screen |
| `tests/` | Unit tests, run with `npm test` |
| `e2e/` | Browser tests, run while `npx vite` is open: `run.mjs` (drawing), `work.mjs` (workspace), `inks.mjs` (CMYK and EPS), `small.mjs` (small screens). `pdfs.mjs`, `svgs.mjs`, `eps.mjs` and `round.mjs` measure how exactly files open. `app.mjs` tests the built app |
| `scripts/` | Build, licence list, ink tables, hidden-desktop test |

- The document unit is pt with y pointing down; 1 px = 1 pt. The interface shows mm by default.
- Documents are immutable (`store.ts`); undo puts the old document back. Never change an object in place: size and text caches are tied to the object.
- `svg.ts` reads and writes SVG, `pdfin.ts` reads PDF and AI, `pdfout.ts` writes PDF. Shape operations are in `ops.ts` and use Paper.js.
- EPS: `src/ps/` is our own PostScript interpreter. It turns the file into a PDF in a worker (`epsin.ts`); `epsout.ts` writes EPS.
- CMYK: colours are always stored as `#rrggbb`. `ink.ts` ties each screen colour to its exact ink values and saves them in the `inks` table of `doc.json`. The screen preview in `inklut.ts` is made from the FOGRA39 profile by `scripts/ink.py`. `scripts/pdfworker.mjs` patches PDF.js at build time so that ink values in a PDF are not lost.
- Workspace: `editor.ts` (menus, commands, shortcuts, toolbar, tabs), `control.ts` (control bar), `panels.ts` (right side), `boards.ts` (artboards), `transform.ts` (rotate, eraser, shape builder, anchor tools). The order, groups and keys of the tools are in `app.ts`.
- Open documents are tabs in `main.ts`; the active one is in the `Store`, the others are set aside with `park()`.
- `.stpvertex` is a zip with `doc.json` and `assets/`.
- Theme and language come from Stippla Studio's `theme.json` and `language.json`, unless they are chosen in Vertex.
- `src/tokens.css` and `src/home.css` are copies of shared Stippla files; don't edit them here.
- Test the built app only on a hidden desktop: `scripts\hidden.ps1 -Exe … -Out …`. `STIPPLA_WINDOW="x,y,width,height"` sets the window place and uses a separate data folder.

Code comments are in Turkish.

## Known limits

No DXF. AI files without PDF data don't open. Spot colours are converted to CMYK. Gradient meshes come in as pictures. EPS has no transparency, so see-through parts are merged into 300 dpi pictures, and one EPS holds one artboard. SVG masks, filters and patterns are simplified.

## Licence

GPL-3.0-or-later, see `LICENSE`. The parts that come with the app keep their own licences, listed in `public/THIRD-PARTY-NOTICES.txt`. Run `python3 scripts/notices.py` again when a dependency changes.

When you update PDF.js, keep the Liberation Sans 2.1.5 files and `LICENSE_LIBERATION` in `public/pdfjs/standard_fonts`. PDF.js itself ships an older version under GPL-2, which does not fit this project.
