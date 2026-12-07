/** The thinning rule written over plain arrays, independent of src/engine/thin.ts (I8). */

export const ok = (v: number) => Number.isFinite(v) && Math.abs(v) < 1e9;

/** The rule, over plain arrays: the kept indices in order. */
export function reference(px: readonly number[], ys: readonly (readonly number[])[]): number[] {
  const kept: number[] = [];
  const isDefined = (i: number) => ok(px[i]!) && ys.every((y) => ok(y[i]!));
  let i = 0;
  while (i < px.length) {
    if (!isDefined(i)) {
      kept.push(i);
      while (i < px.length && !isDefined(i)) i++;
      continue;
    }
    const column = Math.floor(px[i]!);
    const run: number[] = [];
    while (i < px.length && isDefined(i) && Math.floor(px[i]!) === column) run.push(i++);
    const pick = new Set([run[0]!, run.at(-1)!]);
    for (const y of ys) {
      let lo = run[0]!;
      let hi = run[0]!;
      for (const k of run) {
        if (y[k]! < y[lo]!) lo = k;
        if (y[k]! > y[hi]!) hi = k;
      }
      pick.add(lo).add(hi);
    }
    kept.push(...[...pick].sort((a, b) => a - b));
  }
  return kept;
}
