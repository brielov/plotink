/**
 * `plot(options)`: resolves scales and layout, renders axes and marks, and returns one
 * SVG string, or "" when nothing is drawable.
 */

import { valueFormatters } from "./engine/format.ts";
import type { Formatters } from "./engine/format.ts";
import { defined } from "./engine/scale.ts";
import type { RenderContext } from "./marks/mark.ts";
import { axes } from "./plot/axes.ts";
import { resolve } from "./plot/resolve.ts";
import type { PlotOptions, Resolved } from "./plot/resolve.ts";
import { fnv1a } from "./svg/hash.ts";
import { escapeAttr, escapeText, num } from "./svg/write.ts";

/** U+FFFF never survives escaping, so it can only come from a real def placeholder. */
const DELIMITER = String.fromCharCode(0xffff);
const PLACEHOLDER = new RegExp(`${DELIMITER}(\\d+)${DELIMITER}`, "g");

/** Def attributes; a value holding a placeholder (a reference to another def) is not escaped. */
function attrs(a: Readonly<Record<string, string | number>>): string {
  let out = "";
  for (const [k, v] of Object.entries(a)) {
    const text = typeof v === "number" ? String(v) : v.includes(DELIMITER) ? v : escapeAttr(v);
    out += ` ${k}="${text}"`;
  }
  return out;
}

const SERIES = new Set(["line", "lineY", "areaY"]);

/**
 * The default description (architecture §Accessibility): from the first drawn line, lineY
 * or areaY with a y channel, over its points whose projected x and y are both defined:
 * `"<label>. <first x> (<first y>) – <last x> (<last y>). <min y> – <max y>."`, without the
 * x parts when x is the row index. "" when no such mark has a point.
 */
function summary(label: string, r: Resolved, f: Formatters): string {
  const mark = r.marks.find((m) => SERIES.has(m.kind) && m.channels.y);
  const xc = mark?.channels.x;
  if (!mark || !xc || xc.kind === "ordinal") return "";
  const ys = (mark.channels.y as { values: Float64Array }).values;
  const n = ys.length;
  const px = new Float64Array(n);
  const py = new Float64Array(n);
  r.x.scale.project(xc.values, px);
  r.y.scale.project(ys, py);
  let first = -1;
  let last = -1;
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < n; i++) {
    if (!defined(px[i]!) || !defined(py[i]!)) continue;
    if (first < 0) first = i;
    last = i;
    min = Math.min(min, ys[i]!);
    max = Math.max(max, ys[i]!);
  }
  if (first < 0) return "";
  // The scale decides, as on the axis: epoch-ms numbers on a utc x are dates too.
  const time = r.x.scale.type === "utc";
  const x = (i: number) => f.x(time ? new Date(xc.values[i]!) : xc.values[i]!);
  const ends = xc.index
    ? `${f.y(ys[first]!)} – ${f.y(ys[last]!)}`
    : `${x(first)} (${f.y(ys[first]!)}) – ${x(last)} (${f.y(ys[last]!)})`;
  return `${label}. ${ends}. ${f.y(min)} – ${f.y(max)}.`;
}

export function plot(options: PlotOptions): string {
  const r = resolve(options);
  if (r === undefined) return "";

  const defs: string[] = [];
  // Byte-identical defs share one placeholder within an SVG (D-M3-4).
  const seen = new Map<string, string>();
  const ctx: RenderContext = {
    x: r.x.scale,
    y: r.y.scale,
    width: r.innerWidth,
    height: r.innerHeight,
    stretch: r.stretch,
    def(tag, a, children) {
      const body = `${attrs(a)}>${children}</${tag}>`;
      let ref = seen.get(tag + body);
      if (ref === undefined) {
        ref = `${DELIMITER}${defs.length}${DELIMITER}`;
        seen.set(tag + body, ref);
        defs.push(`<${tag} id="${ref}"${body}`);
      }
      return ref;
    },
  };
  let body = axes(r);
  r.marks.forEach((mark, i) => {
    const xBand = r.xBands[i];
    body += mark.render(xBand ? { ...ctx, xBand } : ctx);
  });

  const label = options.label ? escapeAttr(options.label) : "";
  let cls = r.stretch ? "chart chart-stretch" : "chart";
  if (options.className) cls += ` ${escapeAttr(options.className)}`;
  let svg = `<svg viewBox="0 0 ${num(r.width)} ${num(r.height)}"`;
  if (r.stretch) svg += ` preserveAspectRatio="none"`;
  svg += ` class="${cls}"`;
  svg += label ? ` role="img" aria-label="${label}">` : ` aria-hidden="true">`;
  const d = options.description;
  const f = () => valueFormatters(r.y.ticks, r.y.domain, r.y.scale.type === "log", r.locale);
  // A function gets the description formatters; its result goes through String().
  const desc =
    typeof d === "function"
      ? String(d(f()))
      : typeof d === "string"
        ? d
        : d === undefined && options.label
          ? summary(options.label, r, f())
          : "";
  if (desc) svg += `<desc>${escapeText(desc)}</desc>`;
  if (defs.length > 0) svg += `<defs>${defs.join("")}</defs>`;
  svg += `<g transform="translate(${num(r.margin.left)},${num(r.margin.top)})">${body}</g></svg>`;

  if (defs.length === 0) return svg;
  const prefix = (options.id ?? "c") + fnv1a(svg, `|${r.width}x${r.height}`);
  return svg.replace(PLACEHOLDER, (_, i: string) => `${prefix}-${i}`);
}
