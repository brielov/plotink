/**
 * Thinning (architecture §Thinning rule, D14, I8): one streaming pass in index order. A run
 * is a maximal sequence of consecutive defined points in the same column, floor(px), of one
 * viewBox unit. From each run it keeps first, last, and each edge's argmin and argmax (first
 * occurrence on ties), deduplicated and in index order. Undefined points stay, one per gap,
 * so paths break where they did.
 */

import { defined } from "./scale.ts";

/**
 * Compacts `px` and each of the one or two `ys` (a line, or an area's edges) in place to the points thinning keeps and returns their
 * count m: the arrays' first m entries. Writes never overtake reads: a run's kept indices
 * are ≥ the write position plus their rank, so in place is safe. One edge (lines) takes
 * its own loop, with no per-point indirection through the edge list (plan §Data layout).
 */
export function thin(px: Float64Array, ys: readonly Float64Array[]): number {
  return ys.length === 1 ? thinOne(px, ys[0]!) : thinTwo(px, ys[0]!, ys[1]!);
}

function thinOne(px: Float64Array, py: Float64Array): number {
  const n = px.length;
  let w = 0;
  let start = -1;
  let column = 0;
  let gap = false;
  let lo = 0;
  let hi = 0;
  let loAt = 0;
  let hiAt = 0;
  // i = n flushes the last run.
  for (let i = 0; i <= n; i++) {
    const x = i < n ? px[i]! : Number.NaN;
    const ok = i < n && defined(x) && defined(py[i]!);
    if (start >= 0) {
      // Still in the run's column: column ≤ x < column + 1, floor(x) taken once per run.
      if (ok && x >= column && x < column + 1) {
        const y = py[i]!;
        if (y < lo) {
          lo = y;
          loAt = i;
        } else if (y > hi) {
          hi = y;
          hiAt = i;
        }
        continue;
      }
      const end = i - 1;
      if (end - start < 2) {
        for (let k = start; k <= end; k++) {
          px[w] = px[k]!;
          py[w] = py[k]!;
          w++;
        }
      } else {
        // start ≤ a ≤ b ≤ end: write each distinct index once, in order.
        const a = loAt < hiAt ? loAt : hiAt;
        const b = loAt < hiAt ? hiAt : loAt;
        px[w] = px[start]!;
        py[w] = py[start]!;
        w++;
        if (a !== start) {
          px[w] = px[a]!;
          py[w] = py[a]!;
          w++;
        }
        if (b !== a) {
          px[w] = px[b]!;
          py[w] = py[b]!;
          w++;
        }
        if (end !== b) {
          px[w] = px[end]!;
          py[w] = py[end]!;
          w++;
        }
      }
      start = -1;
    }
    if (i === n) break;
    if (!ok) {
      if (!gap) {
        px[w] = x;
        py[w] = py[i]!;
        w++;
      }
      gap = true;
      continue;
    }
    gap = false;
    start = i;
    column = Math.floor(x);
    lo = hi = py[i]!;
    loAt = hiAt = i;
  }
  return w;
}

/** Two edges (an area between y1 and y2): `thinOne` with each edge's argmin and argmax. */
function thinTwo(px: Float64Array, ya: Float64Array, yb: Float64Array): number {
  const n = px.length;
  // A run's kept indices: start, end, then each edge's argmin and argmax.
  const keep = new Int32Array(6);
  let w = 0;
  let start = -1;
  let column = 0;
  let gap = false;
  let aLo = 0;
  let aHi = 0;
  let bLo = 0;
  let bHi = 0;
  // i = n flushes the last run.
  for (let i = 0; i <= n; i++) {
    const x = i < n ? px[i]! : Number.NaN;
    const ok = i < n && defined(x) && defined(ya[i]!) && defined(yb[i]!);
    if (start >= 0) {
      // As in thinOne: still in the run's column.
      if (ok && x >= column && x < column + 1) {
        const a = ya[i]!;
        const b = yb[i]!;
        if (a < aLo) {
          aLo = a;
          keep[2] = i;
        } else if (a > aHi) {
          aHi = a;
          keep[3] = i;
        }
        if (b < bLo) {
          bLo = b;
          keep[4] = i;
        } else if (b > bHi) {
          bHi = b;
          keep[5] = i;
        }
        continue;
      }
      const end = i - 1;
      if (end - start < 2) {
        for (let k = start; k <= end; k++) {
          px[w] = px[k]!;
          ya[w] = ya[k]!;
          yb[w] = yb[k]!;
          w++;
        }
      } else {
        keep[0] = start;
        keep[1] = end;
        // Insertion sort of the 6 indices, then each distinct index once, in order.
        for (let a = 1; a < 6; a++) {
          const v = keep[a]!;
          let b = a - 1;
          for (; b >= 0 && keep[b]! > v; b--) keep[b + 1] = keep[b]!;
          keep[b + 1] = v;
        }
        for (let a = 0; a < 6; a++) {
          if (a > 0 && keep[a] === keep[a - 1]) continue;
          const k = keep[a]!;
          px[w] = px[k]!;
          ya[w] = ya[k]!;
          yb[w] = yb[k]!;
          w++;
        }
      }
      start = -1;
    }
    if (i === n) break;
    if (!ok) {
      if (!gap) {
        px[w] = x;
        ya[w] = ya[i]!;
        yb[w] = yb[i]!;
        w++;
      }
      gap = true;
      continue;
    }
    gap = false;
    start = i;
    column = Math.floor(x);
    aLo = aHi = ya[i]!;
    bLo = bHi = yb[i]!;
    keep[2] = keep[3] = keep[4] = keep[5] = i;
  }
  return w;
}

/** `thin` when the series has more than two points per column of `width` (D14's trigger). */
export function thinned(px: Float64Array, ys: readonly Float64Array[], width: number): number {
  return px.length > 2 * width ? thin(px, ys) : px.length;
}
