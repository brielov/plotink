/**
 * Curve emitters, ported from d3-shape 3 (`curveLinear`, `curveMonotoneX`,
 * `curveStepAfter`) with d3-path's output at two decimals. Lines and areas drive them
 * exactly as d3-shape's `line()` and `area()` do, so the path data is d3's.
 */

import { num } from "../svg/write.ts";
import { defined } from "./scale.ts";

export type Curve = "linear" | "monotone-x" | "step-after";

/*
 * Path data is written as ASCII bytes into one scratch buffer and decoded once per path:
 * a string per coordinate and a rope node per `+=` made multiLineChart allocate ~11× its
 * output and spend more CPU in GC than in rendering (perf log, full pass audit). One path
 * is written at a time, synchronously, with no caller code running meanwhile, so the
 * buffer is never shared (architecture §Concurrency model).
 */
const decoder = new TextDecoder();
const SMALL = 1 << 16;
let buf = new Uint8Array(SMALL);
let pos = 0;

/** Room for `k` more bytes: once per command, so the writes below need no checks. */
function room(k: number): void {
  if (pos + k <= buf.length) return;
  const grown = new Uint8Array(Math.max(buf.length * 2, pos + k));
  grown.set(buf.subarray(0, pos));
  buf = grown;
}

/** Ends a path: its text, and the buffer back to its small size after a huge path. */
function end(): string {
  const d = decoder.decode(buf.subarray(0, pos));
  if (buf.length > 1 << 20) buf = new Uint8Array(SMALL);
  return d;
}

/**
 * Writes a command byte (0 for a bare comma) and `num(v)`: integer hundredths below 2^31
 * as digits, the rest (never a real coordinate; non-finite throws) through `num`.
 */
function put(command: number, v: number): void {
  room(26);
  buf[pos++] = command || 44;
  let m = Math.round(v * 100);
  if (!(m < 2147483647 && m > -2147483647)) {
    const text = num(v);
    for (let i = 0; i < text.length; i++) buf[pos++] = text.charCodeAt(i);
    return;
  }
  m |= 0; // −0 becomes 0, written "0" as String(−0) is
  if (m < 0) {
    buf[pos++] = 45;
    m = -m;
  }
  let whole = (m / 100) | 0;
  const f = m - whole * 100;
  let d = 1;
  for (let p = 10; p <= whole; p *= 10) d++;
  let q = (pos += d);
  do {
    const next = (whole / 10) | 0;
    buf[--q] = 48 + whole - next * 10;
    whole = next;
  } while (whole > 0);
  if (f === 0) return;
  const tenths = (f / 10) | 0;
  buf[pos++] = 46;
  buf[pos++] = 48 + tenths;
  if (f !== tenths * 10) buf[pos++] = 48 + f - tenths * 10;
}

/** A command and a point, "M1,2"; Z is a command with no point. */
function point(command: number, x: number, y: number): void {
  put(command, x);
  put(0, y);
}

function close(): void {
  room(1);
  buf[pos++] = 90;
}

/** d3-path, writing coordinates as `num` does (two decimals, as `digits(2)`; non-finite throws). */
class Path {
  private open = false;
  constructor() {
    pos = 0;
  }
  get d(): string {
    return end();
  }
  moveTo(x: number, y: number): void {
    point(77, x, y); // M
    this.open = true;
  }
  lineTo(x: number, y: number): void {
    point(76, x, y); // L
  }
  bezierCurveTo(x1: number, y1: number, x2: number, y2: number, x: number, y: number): void {
    point(67, x1, y1); // C
    point(0, x2, y2);
    point(0, x, y);
  }
  closePath(): void {
    if (this.open) close();
  }
}

/** d3-shape's curve protocol. `line` is d3's `_line`: 0/1 inside an area, NaN outside. */
interface Emitter {
  line: number;
  lineStart(): void;
  lineEnd(): void;
  point(x: number, y: number): void;
}

class Linear implements Emitter {
  line = Number.NaN;
  private n = 0;
  constructor(private readonly p: Path) {}
  lineStart(): void {
    this.n = 0;
  }
  lineEnd(): void {
    if (this.line || (this.line !== 0 && this.n === 1)) this.p.closePath();
    this.line = 1 - this.line;
  }
  point(x: number, y: number): void {
    if (this.n === 0) {
      this.n = 1;
      if (this.line) this.p.lineTo(x, y);
      else this.p.moveTo(x, y);
    } else {
      this.n = 2;
      this.p.lineTo(x, y);
    }
  }
}

/** `curveStepAfter`: `t` is 1, flipped to 0 for the bottom edge of an area, as d3 does. */
class Step implements Emitter {
  line = Number.NaN;
  private n = 0;
  private x = Number.NaN;
  private y = Number.NaN;
  private t = 1;
  constructor(private readonly p: Path) {}
  lineStart(): void {
    this.x = this.y = Number.NaN;
    this.n = 0;
  }
  lineEnd(): void {
    if (this.line || (this.line !== 0 && this.n === 1)) this.p.closePath();
    if (this.line >= 0) {
      this.t = 1 - this.t;
      this.line = 1 - this.line;
    }
  }
  point(x: number, y: number): void {
    if (this.n === 0) {
      this.n = 1;
      if (this.line) this.p.lineTo(x, y);
      else this.p.moveTo(x, y);
    } else {
      this.n = 2;
      if (this.t <= 0) {
        this.p.lineTo(this.x, y);
        this.p.lineTo(x, y);
      } else {
        const x1 = this.x * (1 - this.t) + x * this.t;
        this.p.lineTo(x1, this.y);
        this.p.lineTo(x1, y);
      }
    }
    this.x = x;
    this.y = y;
  }
}

const sign = (v: number) => (v < 0 ? -1 : 1);

/** `curveMonotoneX` (Steffen 1990): cubic Hermite segments as Béziers; coincident points skipped. */
class Monotone implements Emitter {
  line = Number.NaN;
  private n = 0;
  private x0 = Number.NaN;
  private y0 = Number.NaN;
  private x1 = Number.NaN;
  private y1 = Number.NaN;
  private t0 = Number.NaN;
  constructor(private readonly p: Path) {}
  lineStart(): void {
    this.x0 = this.x1 = this.y0 = this.y1 = this.t0 = Number.NaN;
    this.n = 0;
  }
  lineEnd(): void {
    if (this.n === 2) this.p.lineTo(this.x1, this.y1);
    else if (this.n === 3) this.segment(this.t0, this.slope2(this.t0));
    if (this.line || (this.line !== 0 && this.n === 1)) this.p.closePath();
    this.line = 1 - this.line;
  }
  point(x: number, y: number): void {
    let t1 = Number.NaN;
    if (x === this.x1 && y === this.y1) return;
    if (this.n === 0) {
      this.n = 1;
      if (this.line) this.p.lineTo(x, y);
      else this.p.moveTo(x, y);
    } else if (this.n === 1) this.n = 2;
    else if (this.n === 2) {
      this.n = 3;
      t1 = this.slope3(x, y);
      this.segment(this.slope2(t1), t1);
    } else {
      t1 = this.slope3(x, y);
      this.segment(this.t0, t1);
    }
    this.x0 = this.x1;
    this.x1 = x;
    this.y0 = this.y1;
    this.y1 = y;
    this.t0 = t1;
  }
  /** The tangent at (x1, y1) from both neighbouring secants. */
  private slope3(x2: number, y2: number): number {
    const h0 = this.x1 - this.x0;
    const h1 = x2 - this.x1;
    // d3's `h0 || h1 < 0 && -0`: a zero width divides by −0 when the other side runs back.
    const s0 = (this.y1 - this.y0) / (h0 || (h1 < 0 ? -0 : 0));
    const s1 = (y2 - this.y1) / (h1 || (h0 < 0 ? -0 : 0));
    const p = (s0 * h1 + s1 * h0) / (h0 + h1);
    return (sign(s0) + sign(s1)) * Math.min(Math.abs(s0), Math.abs(s1), 0.5 * Math.abs(p)) || 0;
  }
  /** A one-sided tangent at an end. */
  private slope2(t: number): number {
    const h = this.x1 - this.x0;
    return h ? ((3 * (this.y1 - this.y0)) / h - t) / 2 : t;
  }
  private segment(t0: number, t1: number): void {
    const dx = (this.x1 - this.x0) / 3;
    let c0 = dx * t0;
    let c1 = dx * t1;
    // A sub-normal x gap overflows a tangent to ±Infinity while dx · t stays bounded; d3
    // writes NaN there. Draw that (sub-pixel) segment straight instead.
    if (!Number.isFinite(c0) || !Number.isFinite(c1)) c0 = c1 = (this.y1 - this.y0) / 3;
    this.p.bezierCurveTo(this.x0 + dx, this.y0 + c0, this.x1 - dx, this.y1 - c1, this.x1, this.y1);
  }
}

function emitter(curve: Curve, p: Path): Emitter {
  return curve === "monotone-x"
    ? new Monotone(p)
    : curve === "step-after"
      ? new Step(p)
      : new Linear(p);
}

/**
 * A line through projected points, as d3-shape's `line().defined()`: a point is drawn iff
 * both coordinates are defined; undefined points break the line.
 */
export function linePath(curve: Curve, px: Float64Array, py: Float64Array): string {
  if (curve === "linear") return linearPath(px, py);
  const p = new Path();
  const e = emitter(curve, p);
  let on = false;
  for (let i = 0; i <= px.length; i++) {
    const ok = i < px.length && defined(px[i]!) && defined(py[i]!);
    if (ok !== on) {
      on = ok;
      if (on) e.lineStart();
      else e.lineEnd();
    }
    if (ok) e.point(px[i]!, py[i]!);
  }
  return p.d;
}

/**
 * curveLinear's output for a line, written into a local string: the emitter protocol costs
 * 45% on 100k points (perf log, M3 guard), and linear is the common large case. A one-point
 * run is `Mx,yZ`, as curveLinear writes it.
 */
function linearPath(px: Float64Array, py: Float64Array): string {
  pos = 0;
  let run = 0;
  for (let i = 0; i < px.length; i++) {
    const x = px[i]!;
    const y = py[i]!;
    if (defined(x) && defined(y)) {
      point(run === 0 ? 77 : 76, x, y); // M, L
      run++;
    } else {
      if (run === 1) close();
      run = 0;
    }
  }
  if (run === 1) close();
  return end();
}

/**
 * An area between `top` and `bottom` over `px`, as d3-shape's `area().defined()`: per run
 * of defined points, the top edge forward, then the bottom edge backward, closed.
 */
export function areaPath(
  curve: Curve,
  px: Float64Array,
  top: Float64Array,
  bottom: Float64Array,
): string {
  const p = new Path();
  const e = emitter(curve, p);
  let start = -1;
  for (let i = 0; i <= px.length; i++) {
    const ok = i < px.length && defined(px[i]!) && defined(top[i]!) && defined(bottom[i]!);
    if (ok && start < 0) {
      start = i;
      e.line = 0;
      e.lineStart();
    } else if (!ok && start >= 0) {
      e.lineEnd();
      e.lineStart();
      for (let k = i - 1; k >= start; k--) e.point(px[k]!, bottom[k]!);
      e.lineEnd();
      e.line = Number.NaN;
      start = -1;
    }
    if (ok) e.point(px[i]!, top[i]!);
  }
  return p.d;
}
