/**
 * The contract between plot and its marks (architecture § Internal contract). Plot infers
 * scales from `channels`, checks drawability, and asks each mark for its markup.
 */

import type { Scale } from "../engine/scale.ts";
import { escapeAttr } from "../svg/write.ts";

export type { Scale };

export interface Mark {
  readonly kind: string;
  /** Enough consecutive defined points for this kind, before any scale is applied. */
  readonly drawable: boolean;
  /** Consecutive defined points needed to draw anything. */
  readonly minRun: 1 | 2;
  readonly channels: Readonly<Partial<Record<"x" | "y" | "y1" | "y2", ChannelData>>>;
  /** This mark's markup only, in inner plot coordinates. */
  render(ctx: RenderContext): string;
}

export type ChannelData = {
  readonly scale: "x" | "y";
  readonly band?: true;
  readonly baseline?: "zero";
} & (
  | { readonly kind: "number" | "time"; readonly values: Float64Array }
  | {
      readonly kind: "ordinal";
      readonly keyKind: "string" | "number" | "time";
      readonly codes: Uint32Array;
      readonly keys: readonly (string | number)[];
    }
);

export interface RenderContext {
  readonly x: Scale;
  readonly y: Scale;
  /** Inner plot size. */
  readonly width: number;
  readonly height: number;
  readonly stretch: boolean;
  readonly xBand?: Float64Array;
  /** Registers a def and returns a placeholder for its id. */
  def(tag: string, attrs: Readonly<Record<string, string | number>>, children: string): string;
}

/**
 * Whether some run of `minRun` consecutive points has every column satisfying `ok`.
 * Columns are parallel arrays of equal length.
 */
export function hasRun(
  columns: readonly Float64Array[],
  minRun: number,
  ok: (v: number) => boolean,
): boolean {
  const n = columns[0]?.length ?? 0;
  let run = 0;
  for (let i = 0; i < n; i++) {
    let all = true;
    for (let j = 0; j < columns.length && all; j++) all = ok(columns[j]![i]!);
    if (!all) run = 0;
    else if (++run >= minRun) return true;
  }
  return false;
}

/** Stroke styling shared by line-like marks (Plot names). */
export interface StrokeStyle {
  stroke?: string;
  strokeWidth?: number;
  strokeOpacity?: number;
  strokeDasharray?: string;
  opacity?: number;
  className?: string;
}

function finite(name: string, v: number | undefined): number | undefined {
  if (v !== undefined && !Number.isFinite(v)) {
    throw new TypeError(`charts-svg: ${name} must be a finite number`);
  }
  return v;
}

/** Validates numeric style options up front, so bad options throw at mark creation. */
export function checkStroke(style: StrokeStyle): void {
  for (const k of ["fill", "fillOpacity"]) {
    if (k in style) throw new TypeError(`charts-svg: ${k} on a line is not supported yet`);
  }
  finite("strokeWidth", style.strokeWidth);
  finite("strokeOpacity", style.strokeOpacity);
  finite("opacity", style.opacity);
}

/**
 * The optional stroke attributes, escaped, in their fixed order. Style numbers are
 * written exactly (`String`), not rounded like coordinates.
 */
export function strokeAttrs(style: StrokeStyle): string {
  let out = "";
  if (style.strokeOpacity !== undefined) out += ` stroke-opacity="${style.strokeOpacity}"`;
  if (style.strokeDasharray !== undefined) {
    out += ` stroke-dasharray="${escapeAttr(style.strokeDasharray)}"`;
  }
  if (style.opacity !== undefined) out += ` opacity="${style.opacity}"`;
  return out;
}

/** `class="base[ className]"`, escaped. */
export function classAttr(base: string, className: string | undefined): string {
  return `class="${className ? `${base} ${escapeAttr(className)}` : base}"`;
}
