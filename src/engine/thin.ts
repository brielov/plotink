/**
 * Thinning (architecture §Thinning rule, D14, I8): one streaming pass in index order. A run
 * is a maximal sequence of consecutive defined points in the same column, floor(px), of one
 * viewBox unit. From each run it keeps first, last, and each edge's argmin and argmax (first
 * occurrence on ties), deduplicated and in index order. Undefined points stay, one per gap,
 * so paths break where they did.
 */

import { defined } from "./scale.ts";

/**
 * Compacts `px` and every `ys[j]` in place to the points thinning keeps and returns their
 * count m: the arrays' first m entries. Writes never overtake reads: a run's kept indices
 * are ≥ the write position plus their rank, so in place is safe. One edge (lines) takes
 * its own loop, with no per-point indirection through the edge list (plan §Data layout).
 */
export function thin(px: Float64Array, ys: readonly Float64Array[]): number {
  return ys.length === 1 ? thinOne(px, ys[0]!) : thinEdges(px, ys);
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
    const c = ok ? Math.floor(x) : 0;
    if (start >= 0 && (!ok || c !== column)) {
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
    const y = py[i]!;
    if (start < 0) {
      start = i;
      column = c;
      lo = hi = y;
      loAt = hiAt = i;
    } else if (y < lo) {
      lo = y;
      loAt = i;
    } else if (y > hi) {
      hi = y;
      hiAt = i;
    }
  }
  return w;
}

/** Copies point k to position w of every array. */
function move(px: Float64Array, ys: readonly Float64Array[], k: number, w: number): void {
  px[w] = px[k]!;
  for (let j = 0; j < ys.length; j++) ys[j]![w] = ys[j]![k]!;
}

function thinEdges(px: Float64Array, ys: readonly Float64Array[]): number {
  const n = px.length;
  const edges = ys.length;
  const lo = new Float64Array(edges);
  const hi = new Float64Array(edges);
  const keep = new Int32Array(2 + 2 * edges);
  let w = 0;
  let start = -1;
  let column = 0;
  let gap = false;
  // keep[2 + 2j] and keep[3 + 2j] are edge j's argmin and argmax; i = n flushes the last run.
  for (let i = 0; i <= n; i++) {
    const x = i < n ? px[i]! : Number.NaN;
    let ok = i < n && defined(x);
    for (let j = 0; j < edges && ok; j++) ok = defined(ys[j]![i]!);
    const c = ok ? Math.floor(x) : 0;
    if (start >= 0 && (!ok || c !== column)) {
      const end = i - 1;
      if (end - start < 2) {
        for (let k = start; k <= end; k++) move(px, ys, k, w++);
      } else {
        keep[0] = start;
        keep[1] = end;
        // Insertion sort of at most 2 + 2 × edges indices, then each distinct index once.
        for (let a = 1; a < keep.length; a++) {
          const v = keep[a]!;
          let b = a - 1;
          for (; b >= 0 && keep[b]! > v; b--) keep[b + 1] = keep[b]!;
          keep[b + 1] = v;
        }
        for (let a = 0; a < keep.length; a++)
          if (a === 0 || keep[a] !== keep[a - 1]) move(px, ys, keep[a]!, w++);
      }
      start = -1;
    }
    if (i === n) break;
    if (!ok) {
      if (!gap) move(px, ys, i, w++);
      gap = true;
      continue;
    }
    gap = false;
    if (start < 0) {
      start = i;
      column = c;
      for (let j = 0; j < edges; j++) {
        lo[j] = hi[j] = ys[j]![i]!;
        keep[2 + 2 * j] = keep[3 + 2 * j] = i;
      }
      continue;
    }
    for (let j = 0; j < edges; j++) {
      const v = ys[j]![i]!;
      if (v < lo[j]!) {
        lo[j] = v;
        keep[2 + 2 * j] = i;
      }
      if (v > hi[j]!) {
        hi[j] = v;
        keep[3 + 2 * j] = i;
      }
    }
  }
  return w;
}

/** `thin` when the series has more than two points per column of `width` (D14's trigger). */
export function thinned(px: Float64Array, ys: readonly Float64Array[], width: number): number {
  return px.length > 2 * width ? thin(px, ys) : px.length;
}
