/** Programmer errors: every error a caller can cause is built here, prefixed `charts-svg: `. */

/** The largest size-like option (px): width, height, font size, dot radius. */
export const MAX_SIZE = 1e6;

/** The most ticks an axis may be asked for. */
export const MAX_TICKS = 1e4;

/** A wrong kind or shape of option. */
export function fail(message: string): never {
  throw new TypeError(`charts-svg: ${message}`);
}

/** An option or kind the library does not draw (D-M1-3: never draw a wrong chart quietly). */
export function unsupported(option: string): never {
  fail(`${option} is not supported yet`);
}

/** A number out of range: non-finite, or outside its bounds. */
export function badNumber(message: string): never {
  throw new RangeError(`charts-svg: ${message}`);
}

/** Throws unless `v` is undefined or a finite number: TypeError for a non-number. */
export function checkFinite(name: string, v: unknown): void {
  if (v === undefined) return;
  if (typeof v !== "number") fail(`${name} must be a number`);
  if (!Number.isFinite(v)) badNumber(`${name} must be a finite number`);
}

/** Throws unless `v` is undefined or a boolean (`grid: "no"` would otherwise read as on). */
export function checkBoolean(name: string, v: unknown): void {
  if (v !== undefined && typeof v !== "boolean") fail(`${name} must be a boolean`);
}
