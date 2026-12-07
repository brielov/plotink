/**
 * The scale contract every mark projects through. The engine owns it; marks only call it.
 *
 * `project` works in batches so the per-point loop lives once per scale type, here in the
 * engine, and stays monomorphic over typed arrays.
 */
export interface Scale {
  readonly type: "linear" | "log" | "utc" | "band";
  /** Writes the projection of each `src[i]` into `dst[i]`; non-finite input gives NaN. */
  project(src: Float64Array, dst: Float64Array): void;
  /** Band width in pixels; 0 for continuous scales. */
  readonly bandwidth: number;
}

/** The Date range (ms): ECMAScript's TimeClip bound. A utc value beyond it is missing. */
export const MAX_TIME = 8.64e15;

/**
 * Coordinates at or beyond this magnitude are never written. Rounding them to two
 * decimals would overflow, and no viewBox is that large (D-M1-6).
 */
const COORDINATE_LIMIT = 1e9;

/** Whether a projected coordinate can be drawn: finite and within the coordinate limit. */
export function defined(coordinate: number): boolean {
  return coordinate > -COORDINATE_LIMIT && coordinate < COORDINATE_LIMIT;
}
