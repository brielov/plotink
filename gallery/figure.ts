/**
 * The gallery owns its page layout and colours. These helpers exercise the original
 * container-query design (D21) outside the package. The chart renderer only supplies SVG.
 */
import { badNumber, fail } from "../src/errors.ts";
import type { Size } from "../src/index.ts";
import { fnv1a } from "../src/svg/hash.ts";

const DEFAULT_SIZES: readonly Size[] = [
  { width: 360, height: 240 },
  { width: 560, height: 280 },
  { width: 800, height: 320 },
];
const DEFAULT_CLASS = "chart-responsive-default";
/** A render shows from w / 1.25, so each displays at 0.8–1.25 of its width (D21). */
const SCALE = 1.25;
/** The widest adjacent ratio that keeps the display scale within 0.8–1.25 (D21). */
const MAX_RATIO = SCALE * SCALE;

/**
 * Container-query rules that show render k of the figure `sel` for container widths in
 * [w_k / 1.25, w_{k+1} / 1.25). Conditions use only `>=` and `>` (valid as HTML text and as
 * XML). Hiding sits inside a container query too, so without container queries all show;
 * hide and show selectors have equal specificity, so source order decides.
 */
function sizeRules(sel: string, widths: readonly number[]): string {
  const child = (k: number | "n") => `${sel}>.chart-size:nth-of-type(${k})`;
  let css = `@container (width >= 0px){${child("n")}{display:none}}`;
  widths.forEach((w, i) => {
    const conditions: string[] = [];
    if (i > 0) conditions.push(`(width >= ${String(w / SCALE)}px)`);
    if (i < widths.length - 1) conditions.push(`(${String(widths[i + 1]! / SCALE)}px > width)`);
    const query = conditions.length > 0 ? conditions.join(" and ") : "(width >= 0px)";
    css += `@container ${query}{${child(i + 1)}{display:block}}`;
  });
  const last = widths.length;
  css += `${child(last)}{max-width:${String(widths[last - 1]! * SCALE)}px}`;
  return css;
}

// Token defaults (light / dark), against #ffffff and #121212 (D-M5-5): --chart-text ≥ 4.5:1,
// --chart-zero and the standalone colour ≥ 3:1, --chart-grid decorative.
const LIGHT =
  "--chart-text:#57606a;--chart-grid:#d0d7de;--chart-zero:#848d97;--chart-surface:#ffffff";
const DARK =
  "--chart-text:#9198a1;--chart-grid:#30363d;--chart-zero:#6e7681;--chart-surface:#121212";

/**
 * Default theme (D-M5-3). Token defaults sit at zero specificity on `:root`, so page tokens
 * on any ancestor win. `--chart-color` has no page default: unset, `color` inherits, so
 * charts keep their container's colour; only a standalone root gets one. Tokens are final
 * colours: the rules applying them reset the markup's opacities.
 */
export const stylesheet: string =
  ".chart:not(:root){width:100%;height:auto;display:block}" +
  ".chart{color:var(--chart-color)}" +
  ".chart:root{color:var(--chart-color,#0969da)}" +
  ".chart-stretch:not(:root){height:100%}" +
  ".chart-axis{fill:var(--chart-text);fill-opacity:1}" +
  ".chart-tick{font-family:var(--chart-font,system-ui,sans-serif);font-variant-numeric:tabular-nums}" +
  ".chart-grid{stroke:var(--chart-grid);stroke-opacity:1}" +
  ".chart-zero{stroke:var(--chart-zero);stroke-opacity:1}" +
  ".chart-dot-core{fill:var(--chart-surface)}" +
  ".chart-responsive{width:100%;container-type:inline-size}" +
  sizeRules(
    `.${DEFAULT_CLASS}`,
    DEFAULT_SIZES.map((s) => s.width),
  ) +
  `:where(:root){${LIGHT}}` +
  `@media (prefers-color-scheme: dark){:where(:root){${DARK}}.chart:root{color:var(--chart-color,#4493f8)}}`;

function checkSizes(sizes: unknown): readonly Size[] {
  if (!Array.isArray(sizes)) fail("responsive sizes must be an array of { width, height }");
  if (sizes.length === 0) badNumber("responsive sizes must not be empty");
  // An index loop, not forEach: a hole in a sparse array must be checked, not skipped.
  for (let i = 0; i < sizes.length; i++) {
    const s: unknown = sizes[i];
    if (typeof s !== "object" || s === null)
      fail(`responsive sizes[${i}] must be { width, height }`);
    const { width, height } = s as Record<string, unknown>;
    if (typeof width !== "number" || typeof height !== "number")
      fail(`responsive sizes[${i}] width and height must be numbers`);
    if (!(width > 0 && height > 0 && Number.isFinite(width) && Number.isFinite(height)))
      badNumber(`responsive sizes[${i}] must have finite width and height > 0`);
    if (i > 0) {
      const prev = (sizes[i - 1] as Size).width;
      if (!(width > prev)) badNumber("responsive sizes must have strictly ascending widths");
      if (width / prev > MAX_RATIO)
        badNumber(`responsive adjacent widths must differ by at most ${MAX_RATIO}×`);
    }
  }
  return sizes as readonly Size[];
}

const sameSizes = (a: readonly Size[], b: readonly Size[]) =>
  a.length === b.length && a.every((s, i) => s.width === b[i]!.width && s.height === b[i]!.height);

/**
 * One render per size, in ascending width; exactly one shows, the widest whose width is ≤
 * the container width × 1.25 (D21). `""` when every render is `""`.
 */
export function responsive(render: (size: Size) => string, sizes?: readonly Size[]): string {
  if (typeof render !== "function") fail("responsive render must be a function");
  const list = sizes === undefined ? DEFAULT_SIZES : checkSizes(sizes);
  const renders = list.map((s) => {
    const out: unknown = render({ width: s.width, height: s.height });
    if (typeof out !== "string") fail("responsive render must return a string");
    return out;
  });
  const empty = renders.filter((r) => r === "").length;
  if (empty === renders.length) return "";
  if (empty > 0)
    fail(
      "responsive renders disagree on drawability (pass an array, not a one-shot iterable; or data lies ~1e6 widths outside an explicit domain)",
    );
  let cls = DEFAULT_CLASS;
  let style = "";
  if (!sameSizes(list, DEFAULT_SIZES)) {
    cls = `chart-r${fnv1a(list.map((s) => `${s.width}x${s.height}`).join(","))}`;
    const widths = list.map((s) => s.width);
    style = `<style>.${cls}{container-type:inline-size}${sizeRules(`.${cls}`, widths)}</style>`;
  }
  let out = `<div class="chart-responsive ${cls}">${style}`;
  for (const r of renders) out += `<div class="chart-size">${r}</div>`;
  return `${out}</div>`;
}
