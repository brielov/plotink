/**
 * `plot(options)`: resolves scales and layout, renders axes and marks, and returns one
 * SVG string, or "" when nothing is drawable.
 */

import { valueFormatters } from "./engine/format.ts";
import type { RenderContext } from "./marks/mark.ts";
import { axes } from "./plot/axes.ts";
import { resolve } from "./plot/resolve.ts";
import type { PlotOptions } from "./plot/resolve.ts";
import { escapeAttr, escapeText, num } from "./svg/write.ts";

/** U+FFFF never survives escaping, so it can only come from a real def placeholder. */
const DELIMITER = String.fromCharCode(0xffff);
const PLACEHOLDER = new RegExp(`${DELIMITER}(\\d+)${DELIMITER}`, "g");

/** FNV-1a 32-bit over UTF-16 code units, in base 36. */
function fnv1a(...parts: string[]): string {
  // Hashing the parts in turn equals hashing their concatenation, without copying the SVG.
  let h = 0x811c9dc5;
  for (const text of parts) {
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
  }
  return (h >>> 0).toString(36);
}

/** Def attributes; a value holding a placeholder (a reference to another def) is not escaped. */
function attrs(a: Readonly<Record<string, string | number>>): string {
  let out = "";
  for (const [k, v] of Object.entries(a)) {
    const text = typeof v === "number" ? String(v) : v.includes(DELIMITER) ? v : escapeAttr(v);
    out += ` ${k}="${text}"`;
  }
  return out;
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
  // A function gets the description formatters; its result goes through String().
  const desc =
    typeof d === "function"
      ? String(d(valueFormatters(r.y.ticks, r.y.scale.type === "log", r.locale)))
      : typeof d === "string"
        ? d
        : "";
  if (desc) svg += `<desc>${escapeText(desc)}</desc>`;
  if (defs.length > 0) svg += `<defs>${defs.join("")}</defs>`;
  svg += `<g transform="translate(${num(r.margin.left)},${num(r.margin.top)})">${body}</g></svg>`;

  if (defs.length === 0) return svg;
  const prefix = (options.id ?? "c") + fnv1a(svg, `|${r.width}x${r.height}`);
  return svg.replace(PLACEHOLDER, (_, i: string) => `${prefix}-${i}`);
}
