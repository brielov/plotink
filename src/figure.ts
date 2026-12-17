import { badNumber, fail } from "./errors.ts";
import { fnv1a } from "./svg/hash.ts";
import { scrub } from "./svg/write.ts";

export interface Size {
  width: number;
  height: number;
}

const DEFAULT_SIZES: readonly Size[] = [
  { width: 360, height: 240 },
  { width: 560, height: 280 },
  { width: 800, height: 320 },
];
const DEFAULT_CLASS = "chart-responsive-default";
/** A render shows from w / 1.25, so each displays at 0.8–1.25 of its width. */
const SCALE = 1.25;
/** The widest adjacent ratio that keeps the display scale within 0.8–1.25. */
const MAX_RATIO = SCALE * SCALE;

function checkSizes(sizes: unknown = DEFAULT_SIZES): readonly Size[] {
  if (sizes === DEFAULT_SIZES) return DEFAULT_SIZES;
  if (!Array.isArray(sizes)) fail("responsive sizes must be an array of { width, height }");
  if (sizes.length === 0) badNumber("responsive sizes must not be empty");
  const list: Size[] = [];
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
      const prev = list[i - 1]!.width;
      if (!(width > prev)) badNumber("responsive sizes must have strictly ascending widths");
      if (width / prev > MAX_RATIO)
        badNumber(`responsive adjacent widths must differ by at most ${MAX_RATIO}×`);
    }
    list.push({ width, height });
  }
  return list;
}

function sizeClass(list: readonly Size[]): string {
  if (
    list.length === DEFAULT_SIZES.length &&
    list.every(
      (s, i) => s.width === DEFAULT_SIZES[i]!.width && s.height === DEFAULT_SIZES[i]!.height,
    )
  )
    return DEFAULT_CLASS;
  return `chart-r${fnv1a(list.map((s) => `${s.width}x${s.height}`).join(","))}`;
}

/**
 * Before any queries match, only the smallest render is visible. Each threshold
 * switches the previous render off and the next one on. Equal specificity lets
 * later thresholds win. The queries also work as XML text.
 */
function sizeRules(list: readonly Size[], cls: string): string {
  const child = (n: number) => `.${cls}>.chart-size:nth-of-type(${n})`;
  let css = `.${cls}{container-type:inline-size;width:100%}.${cls}>.chart-size>svg{display:block;width:100%;height:auto}`;
  for (let i = 1; i < list.length; i++) {
    css += `@container (width >= ${String(list[i]!.width / SCALE)}px){${child(i)}{display:none}${child(i + 1)}{display:block}}`;
  }
  return css + `${child(list.length)}{max-width:${String(list[list.length - 1]!.width * SCALE)}px}`;
}

/** The exact text inside responsive()'s style element, for a Content Security Policy hash. */
export function responsiveCSS(sizes?: readonly Size[]): string {
  const list = checkSizes(sizes);
  return sizeRules(list, sizeClass(list));
}

/**
 * One render per size, in ascending width; exactly one shows, the widest whose width is ≤
 * the container width × 1.25. `""` when every render is `""`.
 */
export function responsive(render: (size: Size) => string, sizes?: readonly Size[]): string {
  if (typeof render !== "function") fail("responsive render must be a function");
  const list = checkSizes(sizes);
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
  const cls = sizeClass(list);
  let out = `<div class="chart-responsive ${cls}"><style>${sizeRules(list, cls)}</style>`;
  for (const [i, svg] of renders.entries()) {
    out += `<div class="chart-size"${i === 0 ? "" : ' hidden=""'}>${svg}</div>`;
  }
  return `${out}</div>`;
}

/**
 * A self-contained SVG document: `xmlns`, an intrinsic `width` and `height` from the
 * viewBox (each unless present), and optional caller CSS in a CDATA `<style>` as the root's first child.
 */
export function standalone(svg: string, css: string = ""): string {
  if (typeof svg !== "string") fail("standalone svg must be a string");
  if (typeof css !== "string") fail("standalone css must be a string");
  if (svg === "") return "";
  // The end of the root tag: the first `>` outside a quoted attribute value.
  const tag = /^<svg (?:[^>"']|"[^"]*"|'[^']*')*>/.exec(svg);
  if (!tag) fail("standalone takes an <svg …> string");
  const close = tag[0].length - 1;
  const selfClosing = svg[close - 1] === "/";
  const open = svg.slice(0, selfClosing ? close - 1 : close);
  // The root's attributes, whole: a name inside another attribute's value is not one.
  const attrs = new Map<string, string>();
  for (const [, name, dq, sq] of open.matchAll(/\s([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    attrs.set(name!, dq ?? sq!);
  }
  const box = attrs.get("viewBox");
  if (box === undefined) fail("standalone needs an <svg> with a viewBox");
  const [, , w, h] = box.trim().split(/[\s,]+/);
  if (w === undefined || h === undefined) fail("standalone needs a viewBox of four numbers");
  let head = open;
  if (!attrs.has("xmlns")) head += ' xmlns="http://www.w3.org/2000/svg"';
  if (!attrs.has("width")) head += ` width="${w}"`;
  if (!attrs.has("height")) head += ` height="${h}"`;
  const style =
    css === ""
      ? ""
      : `<style><![CDATA[${scrub(css).replaceAll("]]>", "]]]]><![CDATA[>")}]]></style>`;
  const rest = selfClosing ? "</svg>" : svg.slice(close + 1);
  return `${head}>${style}${rest}`;
}
