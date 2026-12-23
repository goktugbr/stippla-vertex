// EPS açma: PostScript ayrı iş parçacığında PDF'e çevrilir, PDF içe aktarma yolundan geçer.
import type { Asset } from './types';
import type { EpsPdf } from './ps/run';
import { importPdf, openPdf } from './pdfin';
export const epsPdf = (d: Uint8Array): Promise<EpsPdf> => new Promise((ok, no) => { const w = new Worker(new URL('./ps/worker.ts', import.meta.url), { type: 'module' }), end = () => { clearTimeout(t); w.terminate(); }, t = setTimeout(() => { end(); no(new Error('eps time')); }, 120000); w.onmessage = (e: MessageEvent<{ ok?: EpsPdf; err?: string }>) => { end(); if (e.data.ok) ok(e.data.ok); else no(new Error(e.data.err)); }; w.onerror = e => { end(); no(new Error('eps ' + e.message)); }; w.postMessage(d); });
export async function importEps(d: Uint8Array, assets: Map<string, Asset>) { const r = await epsPdf(d), q = await importPdf(await openPdf(r.pdf), [1], false, assets, () => ''); if (r.stopped) console.warn('EPS', r.stopped); return { ...q, lossy: q.lossy || r.lossy }; }
