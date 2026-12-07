/**
 * Curve emitters, ported from d3-shape 3 (`curveLinear`, `curveMonotoneX`,
 * `curveStepAfter`) with d3-path's output at two decimals. Lines and areas drive them
 * exactly as d3-shape's `line()` and `area()` do, so the path data is d3's.
 */

import { num } from "../svg/write.ts";
import { defined } from "./scale.ts";

export type Curve = "linear" | "monotone-x" | "step-after";

/** d3-path, writing coordinates through `num` (two decimals, as `digits(2)`; `num` also guards non-finite values). */
class Path {
  d = "";
  private open = false;
  moveTo(x: number, y: number): void {
    this.d += `M${num(x)},${num(y)}`;
    this.open = true;
  }
  lineTo(x: number, y: number): void {
    this.d += `L${num(x)},${num(y)}`;
  }
  bezierCurveTo(x1: number, y1: number, x2: number, y2: number, x: number, y: number): void {
    this.d += `C${num(x1)},${num(y1)},${num(x2)},${num(y2)},${num(x)},${num(y)}`;
  }
  closePath(): void {
    if (this.open) this.d += "Z";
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
  let d = "";
  let run = 0;
  for (let i = 0; i < px.length; i++) {
    const x = px[i]!;
    const y = py[i]!;
    if (defined(x) && defined(y)) {
      d += `${run === 0 ? "M" : "L"}${num(x)},${num(y)}`;
      run++;
    } else {
      if (run === 1) d += "Z";
      run = 0;
    }
  }
  if (run === 1) d += "Z";
  return d;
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
