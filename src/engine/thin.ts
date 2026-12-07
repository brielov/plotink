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
 * are ≥ the write position plus their rank, so in place is safe.
 */
export function thin(px: Float64Array, ys: readonly Float64Array[]): number {
  const n = px.length;
  const edges = ys.length;
  const lo = new Float64Array(edges);
  const hi = new Float64Array(edges);
  const loAt = new Int32Array(edges);
  const hiAt = new Int32Array(edges);
  const keep = new Int32Array(2 + 2 * edges);
  let w = 0;
  let start = -1;
  let column = 0;
  let gap = false;

  const copy = (k: number): void => {
    px[w] = px[k]!;
    for (let j = 0; j < edges; j++) ys[j]![w] = ys[j]![k]!;
    w++;
  };
  // Writes the run [start, end]: short runs copy through; longer ones keep their extremes.
  const flush = (end: number): void => {
    if (end - start < 2) {
      for (let k = start; k <= end; k++) copy(k);
      return;
    }
    let m = 0;
    keep[m++] = start;
    keep[m++] = end;
    for (let j = 0; j < edges; j++) {
      keep[m++] = loAt[j]!;
      keep[m++] = hiAt[j]!;
    }
    // Insertion sort of at most six indices, then each distinct index once.
    for (let a = 1; a < m; a++) {
      const v = keep[a]!;
      let b = a - 1;
      for (; b >= 0 && keep[b]! > v; b--) keep[b + 1] = keep[b]!;
      keep[b + 1] = v;
    }
    for (let a = 0; a < m; a++) if (a === 0 || keep[a] !== keep[a - 1]) copy(keep[a]!);
  };

  for (let i = 0; i < n; i++) {
    const x = px[i]!;
    let ok = defined(x);
    for (let j = 0; j < edges && ok; j++) ok = defined(ys[j]![i]!);
    if (!ok) {
      if (start >= 0) flush(i - 1);
      start = -1;
      if (!gap) copy(i);
      gap = true;
      continue;
    }
    gap = false;
    const c = Math.floor(x);
    if (start >= 0 && c !== column) {
      flush(i - 1);
      start = -1;
    }
    if (start < 0) {
      start = i;
      column = c;
      for (let j = 0; j < edges; j++) {
        lo[j] = hi[j] = ys[j]![i]!;
        loAt[j] = hiAt[j] = i;
      }
      continue;
    }
    for (let j = 0; j < edges; j++) {
      const v = ys[j]![i]!;
      if (v < lo[j]!) {
        lo[j] = v;
        loAt[j] = i;
      }
      if (v > hi[j]!) {
        hi[j] = v;
        hiAt[j] = i;
      }
    }
  }
  if (start >= 0) flush(n - 1);
  return w;
}

/** `thin` when the series has more than two points per column of `width` (D14's trigger). */
export function thinned(px: Float64Array, ys: readonly Float64Array[], width: number): number {
  return px.length > 2 * width ? thin(px, ys) : px.length;
}
