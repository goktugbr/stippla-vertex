// Masaüstü (Tauri) ile tarayıcı arasındaki tek köprü.
import { invoke, isTauri } from '@tauri-apps/api/core';
import { open, save } from '@tauri-apps/plugin-dialog';
import { getCurrentWindow } from '@tauri-apps/api/window';

export const desktop = typeof window !== 'undefined' && isTauri();
export interface Startup { theme: string | null; language: string | null; file: string | null; recovery: boolean; version: string; test?: boolean }
export interface Picked { name: string; path: string | null; data: Uint8Array }
export interface Face { id: string; family: string; weight: number; italic: boolean; index: number; post: string }
export const startup = async (): Promise<Startup> => desktop ? invoke<Startup>('startup') : { theme: null, language: null, file: null, recovery: false, version: '0.3.4' };
export const fontList = async (): Promise<Face[]> => desktop ? invoke<Face[]>('font_list') : [];
export const fontData = async (id: string) => new Uint8Array(await invoke<ArrayBuffer>('font_data', { id }));
const base = (p: string) => p.split(/[\\/]/).pop()!;
export const readPath = async (path: string): Promise<Picked> => ({ name: base(path), path, data: new Uint8Array(await invoke<ArrayBuffer>('read_file', { path })) });
export async function pickFiles(ext: string[], label: string, multiple = false): Promise<Picked[]> {
  if (desktop) { const r = await open({ multiple, filters: [{ name: label, extensions: ext }] }); return Promise.all((r === null ? [] : Array.isArray(r) ? r : [r]).map(readPath)); }
  return new Promise(ok => { const i = document.createElement('input'); i.type = 'file'; i.multiple = multiple; i.accept = ext.map(e => '.' + e).join(','); i.onchange = async () => ok(await Promise.all([...i.files!].map(fromFile))); i.oncancel = () => ok([]); i.click(); });
}
export const fromFile = async (f: File): Promise<Picked> => ({ name: f.name, path: null, data: new Uint8Array(await f.arrayBuffer()) });
export const writePath = (path: string, data: Uint8Array) => invoke<void>('write_file', data, { headers: { path: encodeURIComponent(path) } });
/** Kaydedilen yolu verir; vazgeçilirse null. */
export async function saveAs(name: string, ext: string, label: string, data: () => Promise<Uint8Array>): Promise<string | null> {
  if (desktop) { const p = await save({ defaultPath: `${name}.${ext}`, filters: [{ name: label, extensions: [ext] }] }); if (!p) return null; await writePath(p, await data()); return p; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([await data() as BlobPart])); a.download = `${name}.${ext}`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); return a.download;
}
export const recovery = { write: (d: Uint8Array) => desktop ? invoke<void>('write_recovery', d) : Promise.resolve(), read: async () => new Uint8Array(await invoke<ArrayBuffer>('read_recovery')), clear: () => desktop ? invoke<void>('clear_recovery') : Promise.resolve() };
export const win = desktop ? getCurrentWindow() : null;
