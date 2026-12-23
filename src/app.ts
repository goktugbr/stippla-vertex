// Araçların ve arayüzün paylaştığı durum.
import type { Blend, Item, Mat, Pt, Style, Unit } from './types';
import type { Store } from './store';
import type { View } from './view';
import { STYLE } from './items';

export type ToolId = 'select' | 'direct' | 'wand' | 'lasso' | 'pen' | 'addpt' | 'delpt' | 'anchor' | 'text' | 'line' | 'rect' | 'rrect' | 'ellipse' | 'polygon' | 'star' | 'brush' | 'pencil' | 'eraser' | 'scissors' | 'rotate' | 'reflect' | 'scaleT' | 'shear' | 'build' | 'gradient' | 'eyedropper' | 'measure' | 'board' | 'hand' | 'zoom';
/** Araç çubuğundaki yerler; aynı yeri paylaşanlar basılı tutunca açılır. */
export const GROUPS: ToolId[][] = [['select'], ['direct'], ['wand'], ['lasso'], ['pen', 'addpt', 'delpt', 'anchor'], ['text'], ['line'], ['rect', 'rrect', 'ellipse', 'polygon', 'star'], ['brush'], ['pencil'], ['eraser', 'scissors'], ['rotate', 'reflect'], ['scaleT', 'shear'], ['build'], ['gradient'], ['eyedropper', 'measure'], ['board'], ['hand'], ['zoom']];
export const TOOLS: ToolId[] = GROUPS.flat();
export const KEYS: Record<ToolId, string> = { select: 'V', direct: 'A', wand: 'Y', lasso: 'Q', pen: 'P', addpt: '+|=', delpt: '-', anchor: 'Shift+C', text: 'T', line: '\\', rect: 'M', rrect: '', ellipse: 'L', polygon: '', star: '', brush: 'B', pencil: 'N', eraser: 'Shift+E', scissors: 'C', rotate: 'R', reflect: 'O', scaleT: 'S', shear: '', build: 'Shift+M', gradient: 'G', eyedropper: 'I', measure: '', board: 'Shift+O', hand: 'H', zoom: 'Z' };
export const keyOf = (k: ToolId) => KEYS[k].split('|')[0];
/** Çapa seçimiyle çalışan araçlar. */
export const byPoint = (k: ToolId) => k === 'direct' || k === 'lasso';
export type Dock = 'props' | 'layers' | 'boards';
export type PanelId = 'colour' | 'swatches' | 'strokeP' | 'gradientP' | 'opacityP' | 'transform' | 'alignP' | 'pathfinder' | 'character';
export interface Prefs {
  style: Style; o: number; blend: Blend; active: 'fill' | 'stroke'; tools2: ToolId[]; front: ToolId[]; two: boolean; bar: boolean; dock: Dock; ref: number; eraser: number;
  text: { font: string; wt: number; it: boolean; size: number; lead: number; track: number; align: 'l' | 'c' | 'r' };
  sides: number; points: number; inner: number; radius: number; smooth: number;
  snap: boolean; snapPts: boolean; grid: boolean; gridSnap: boolean; gridStep: number; rulers: boolean; guides: boolean; scaleSw: boolean; wheelZoom: boolean; nudge: number; unit: Unit;
  theme: '' | 'system' | 'light' | 'dark'; lang: '' | 'en' | 'tr' | 'de';
}
export const defaults = (): Prefs => ({
  style: STYLE, o: 1, blend: 'normal', active: 'fill', tools2: [...TOOLS], front: [], two: false, bar: true, dock: 'props', ref: 4, eraser: 10, text: { font: 'Inter', wt: 400, it: false, size: 12, lead: 1.2, track: 0, align: 'l' }, sides: 6, points: 5, inner: 0.45, radius: 0, smooth: 4,
  snap: true, snapPts: true, grid: false, gridSnap: false, gridStep: 720 / 25.4, rulers: true, guides: true, scaleSw: true, wheelZoom: false, nudge: 72 / 25.4, unit: 'mm', theme: '', lang: '',
});
const KEY = 'stippla-vertex-prefs';
export function loadPrefs(): Prefs { const d = defaults(); try { const s = JSON.parse(localStorage.getItem(KEY) ?? '{}'); for (const k of Object.keys(d) as (keyof Prefs)[]) if (s[k] !== undefined) (d as unknown as Record<string, unknown>)[k] = typeof d[k] === 'object' && !Array.isArray(d[k]) ? { ...(d[k] as object), ...s[k] } : s[k]; } catch { /* bozuk ayar: varsayılan */ } d.tools2 = d.tools2.filter(t => TOOLS.includes(t)); return d; }
let timer = 0; export const persist = (p: Prefs) => { clearTimeout(timer); timer = window.setTimeout(() => localStorage.setItem(KEY, JSON.stringify(p)), 200); };

export type TurnKind = 'rotate' | 'reflect' | 'scaleT' | 'shear';
export interface PE { p: Pt; v: Pt; shift: boolean; alt: boolean; ctrl: boolean; n: number }
export interface Tool { cursor: string; down(e: PE): void; move(e: PE): void; up(e: PE): void; hover?(e: PE): void; dbl?(e: PE): void; key?(e: KeyboardEvent): boolean; draw?(c: CanvasRenderingContext2D): void; cancel(): void; leave?(): void }
export interface App {
  s: Store; v: View; p: Prefs; tool: ToolId; outline: boolean; repeat: { m: Mat; copy: boolean } | null;
  save(): void; ui(): void; hud(text: string | null, at?: Pt): void; toast(t: string, bad?: boolean): void; setTool(t: ToolId): void; cursor(c: string): void;
  editText(e: Item | null, at?: Pt, w?: number): void; askSize(k: 'rect' | 'rrect' | 'ellipse' | 'polygon' | 'star', at: Pt): void; askTurn(k: TurnKind, c: Pt): void; preview(m: Map<string, Item> | null): void; ready(): boolean;
}
