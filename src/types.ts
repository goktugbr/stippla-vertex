// Stippla Vertex. SPDX-License-Identifier: GPL-3.0-or-later
// Belge birimi punto'dur (1/72 inç), y aşağı doğru artar. Ekranda seçilen birime çevrilir.
export type Pt = [number, number];
/** [a,b,c,d,e,f]: x' = ax + cy + e, y' = bx + dy + f */
export type Mat = [number, number, number, number, number, number];
export type Box = [number, number, number, number];
export type Unit = 'mm' | 'cm' | 'in' | 'pt' | 'px';
/** Alt yol: çapa başına 6 sayı: x, y, gelen kol x,y, giden kol x,y (mutlak). */
export interface Sub { c: boolean; p: number[] }
export interface Stop { o: number; c: string; a: number }
/** Geçiş matrisi: doğrusal (0,0)→(1,0), dairesel birim çember. */
export type Paint = { k: 'solid'; c: string } | { k: 'lin' | 'rad'; stops: Stop[]; m: Mat };
export type Arrow = 'none' | 'arrow' | 'open' | 'dot' | 'tick' | 'bar';
export interface Style {
  fill: Paint | null; stroke: Paint | null; sw: number;
  cap: 'butt' | 'round' | 'square'; join: 'miter' | 'round' | 'bevel'; miter: number; dash: number[];
  a0: Arrow; a1: Arrow; as: number;
}
export type Blend = 'normal' | 'multiply' | 'screen' | 'overlay' | 'darken' | 'lighten' | 'color-dodge' | 'color-burn' | 'hard-light' | 'soft-light' | 'difference' | 'exclusion' | 'hue' | 'saturation' | 'color' | 'luminosity';
export interface Base { id: string; name?: string; o: number; blend: Blend; hide?: boolean; lock?: boolean }
/** Canlı şekil: ölçü ve köşe yarıçapı sonradan değişebilir. Çapaları düzenlenince düz yola döner. */
export type Live = { k: 'rect'; w: number; h: number; r: number; m: Mat } | { k: 'ellipse'; w: number; h: number; m: Mat } | { k: 'poly'; n: number; r: number; m: Mat } | { k: 'star'; n: number; r: number; r2: number; m: Mat };
export interface Path extends Base, Style { t: 'path'; subs: Sub[]; rule: 'nonzero' | 'evenodd'; live?: Live }
export interface Text extends Base, Style { t: 'text'; text: string; m: Mat; font: string; wt: number; it: boolean; size: number; lead: number; track: number; align: 'l' | 'c' | 'r'; /** metin kutusu genişliği; yoksa tek nokta metni */ w?: number }
export interface Img extends Base { t: 'img'; asset: string; w: number; h: number; m: Mat }
/** clip: ilk çocuk kırpma yoludur. */
export interface Group extends Base { t: 'group'; kids: Item[]; clip?: boolean }
export type Item = Path | Text | Img | Group;
export interface Layer { id: string; name: string; color: string; visible: boolean; locked: boolean; items: Item[] }
export interface Board { id: string; name: string; x: number; y: number; w: number; h: number; color: string | null }
export interface Guide { v: boolean; at: number }
export interface Doc { v: 1; unit: Unit; boards: Board[]; /** alttan üste */ layers: Layer[]; guides: Guide[]; swatches: string[]; /** yoksa RGB */ mode?: 'cmyk' }
export interface Asset { mime: string; data: Uint8Array }

let n = 0;
export const uid = () => Date.now().toString(36) + (n++).toString(36) + Math.random().toString(36).slice(2, 6);
