/**
 * `plot(options)`: resolves scales and layout, renders axes and marks, and returns one
 * SVG string, or "" when nothing is drawable.
 */

import type { RenderContext } from "./marks/mark.ts";
import { axes } from "./plot/axes.ts";
import { resolve } from "./plot/resolve.ts";
import type { PlotOptions } from "./plot/resolve.ts";
import { escapeAttr, escapeText, num } from "./svg/write.ts";

/** U+FFFF never survives escaping, so it can only come from a real def placeholder. */
const DELIMITER = String.fromCharCode(0xffff);
const PLACEHOLDER = new RegExp(`${DELIMITER}(\\d+)${DELIMITER}`, "g");

/** FNV-1a 32-bit over UTF-16 code units, in base 36. */
function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

function attrs(a: Readonly<Record<string, string | number>>): string {
  let out = "";
  for (const [k, v] of Object.entries(a)) {
    out += ` ${k}="${typeof v === "number" ? String(v) : escapeAttr(v)}"`;
  }
  return out;
}

export function plot(options: PlotOptions): string {
  const r = resolve(options);
  if (r === undefined) return "";

  const defs: string[] = [];
  const ctx: RenderContext = {
    x: r.x.scale,
    y: r.y.scale,
    width: r.innerWidth,
    height: r.innerHeight,
    stretch: false,
    def(tag, a, children) {
      const ref = `${DELIMITER}${defs.length}${DELIMITER}`;
      defs.push(`<${tag} id="${ref}"${attrs(a)}>${children}</${tag}>`);
      return ref;
    },
  };
  let body = axes(r);
  for (const mark of r.marks) body += mark.render(ctx);

  const label = options.label ? escapeAttr(options.label) : "";
  const cls = options.className ? `chart ${escapeAttr(options.className)}` : "chart";
  let svg = `<svg viewBox="0 0 ${num(r.width)} ${num(r.height)}" class="${cls}"`;
  svg += label ? ` role="img" aria-label="${label}">` : ` aria-hidden="true">`;
  if (typeof options.description === "string" && options.description) {
    svg += `<desc>${escapeText(options.description)}</desc>`;
  }
  if (defs.length > 0) svg += `<defs>${defs.join("")}</defs>`;
  svg += `<g transform="translate(${num(r.margin.left)},${num(r.margin.top)})">${body}</g></svg>`;

  if (defs.length === 0) return svg;
  const prefix = (options.id ?? "c") + fnv1a(`${svg}|${r.width}x${r.height}`);
  return svg.replace(PLACEHOLDER, (_, i: string) => `${prefix}-${i}`);
}
