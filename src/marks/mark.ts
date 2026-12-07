/**
 * The contract between plot and its marks (architecture § Internal contract). Plot infers
 * scales from `channels`, checks drawability, and asks each mark for its markup.
 */

import type { Curve } from "../engine/curve.ts";
import type { Scale } from "../engine/scale.ts";
import { checkFinite, fail, unsupported } from "../errors.ts";
import { escapeAttr } from "../svg/write.ts";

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
  /** x is the row index (`lineY`, or no `x` given): the default description omits it. */
  readonly index?: true;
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

/** Style options that are written as text: strings only, so an attribute is never built from a number or null. */
const TEXT_STYLES = ["stroke", "fill", "strokeDasharray", "className"] as const;

/** A mark's options: an object whose text style options are strings. */
function checkStyleObject(style: unknown, kind: string): void {
  if (typeof style !== "object" || style === null) fail(`${kind} options must be an object`);
  for (const k of TEXT_STYLES) {
    const v = (style as Record<string, unknown>)[k];
    if (v !== undefined && typeof v !== "string") fail(`${kind} ${k} must be a string`);
  }
}

/** Validates numeric style options up front, so bad options throw at mark creation. */
export function checkStroke(style: StrokeStyle, kind: string): void {
  checkStyleObject(style, kind);
  for (const k of ["fill", "fillOpacity"]) {
    if (k in style) unsupported(`${k} on ${kind}`);
  }
  for (const k of ["strokeWidth", "strokeOpacity", "opacity"] as const) checkFinite(k, style[k]);
}

/**
 * y = 0 in inner coordinates, clamped into the frame (D-M3-7); the frame bottom where y(0)
 * is NaN, as on log (D20). The bottom of bars and of areas with `y`.
 */
export function zeroLine(ctx: RenderContext): number {
  const zero = new Float64Array(1);
  ctx.y.project(new Float64Array(1), zero);
  const y = zero[0]!;
  return Number.isNaN(y) ? ctx.height : Math.min(Math.max(y, 0), ctx.height);
}

/** The curve option, validated; "linear" when unset. */
export function checkCurve(curve: unknown): Curve {
  if (curve === undefined) return "linear";
  if (curve !== "linear" && curve !== "monotone-x" && curve !== "step-after") {
    fail(`curve must be "linear", "monotone-x" or "step-after"`);
  }
  return curve;
}

/** Fill styling shared by filled marks (Plot names). */
export interface FillStyle extends StrokeStyle {
  fill?: string;
  fillOpacity?: number;
}

/** Validates a filled mark's style options. */
export function checkFill(style: FillStyle, kind: string): void {
  checkStyleObject(style, kind);
  for (const k of ["strokeWidth", "strokeOpacity", "opacity", "fillOpacity"] as const) {
    checkFinite(k, style[k]);
  }
}

/** Plot's `isNoneish`: no colour given, or "none" in any case and spacing. */
export function noneish(colour: string | undefined): boolean {
  return colour === undefined || /^\s*none\s*$/i.test(colour);
}

/**
 * A filled mark's paint, in fixed order: fill, fill-opacity, then the stroke attributes if a
 * stroke is given. As in Plot, a stroke that is not none-ish turns the default fill off.
 */
export function fillAttrs(style: FillStyle, defaultFill: string): string {
  const fill = style.fill ?? (noneish(style.stroke) ? defaultFill : "none");
  let out = ` fill="${escapeAttr(fill)}"`;
  if (style.fillOpacity !== undefined) out += ` fill-opacity="${style.fillOpacity}"`;
  if (style.stroke !== undefined) {
    out += ` stroke="${escapeAttr(style.stroke)}" stroke-width="${style.strokeWidth ?? 1}"`;
  }
  return out + strokeAttrs(style);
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

/** Under `stretch`, strokes keep their width as the viewBox stretches (architecture §Output SVG). */
export function nonScaling(ctx: RenderContext): string {
  return ctx.stretch ? ' vector-effect="non-scaling-stroke"' : "";
}

/** `class="base[ className]"`, escaped. */
export function classAttr(base: string, className: string | undefined): string {
  return `class="${className ? `${base} ${escapeAttr(className)}` : base}"`;
}
