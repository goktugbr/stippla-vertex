import { epsToPdf } from './run';
self.onmessage = async (e: MessageEvent<Uint8Array>) => { try { self.postMessage({ ok: await epsToPdf(e.data) }); } catch (x) { self.postMessage({ err: x instanceof Error ? x.message : String(x) }); } };
