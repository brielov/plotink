/**
 * V4 for `responsive` (architecture §Verification, M5 plan): parses the emitted figure
 * markup and the CSS actually emitted (`stylesheet` and the scoped `<style>`, no entity
 * decoding), matches selectors against the wrapper's real children, and computes each
 * render's `display` and `max-width` from the cascade (specificity, then source order)
 * under every `@container` condition. Exactly one render shows at a display scale of
 * 0.8–1.25 (the smallest below its threshold; the last capped by `max-width`); with the
 * scoped style removed, without container queries, or (default sizes) without
 * `stylesheet`, every render shows.
 */
import { expect, test } from "bun:test";

import { SaxesParser } from "saxes";

import { responsive, stylesheet } from "../../gallery/figure.ts";
import type { Size } from "../../src/index.ts";
import { LONG_TIMEOUT, budget, rng } from "./random.ts";

interface Element {
  name: string;
  classes: string[];
  children: Element[];
  text: string;
}

function parseMarkup(html: string): Element {
  const parser = new SaxesParser();
  const root: Element = { name: "#root", classes: [], children: [], text: "" };
  const stack = [root];
  let failure: Error | undefined;
  parser.on("error", (e) => {
    failure ??= e;
  });
  parser.on("opentag", (tag) => {
    const cls = tag.attributes["class"];
    const el: Element = {
      name: tag.name,
      classes: typeof cls === "string" ? cls.split(/\s+/).filter(Boolean) : [],
      children: [],
      text: "",
    };
    stack.at(-1)!.children.push(el);
    stack.push(el);
  });
  parser.on("text", (t) => {
    stack.at(-1)!.text += t;
  });
  parser.on("cdata", (t) => {
    stack.at(-1)!.text += t;
  });
  parser.on("closetag", () => {
    stack.pop();
  });
  parser.write(html).close();
  if (failure) throw failure;
  return root.children[0]!;
}

interface Rule {
  container: string | undefined;
  media: string | undefined;
  selectors: string;
  decls: Record<string, string>;
  order: number;
}

/** A small CSS parser for flat rules, `@container` and `@media` blocks. */
function parseCss(css: string, rules: Rule[] = []): Rule[] {
  let i = 0;
  const block = (container?: string, media?: string): void => {
    while (i < css.length) {
      if (css[i] === "}") {
        i++;
        return;
      }
      const open = css.indexOf("{", i);
      if (open < 0) throw new Error(`unterminated CSS at ${i}`);
      const prelude = css.slice(i, open).trim();
      i = open + 1;
      if (prelude.startsWith("@container")) {
        block(prelude.slice("@container".length).trim(), media);
      } else if (prelude.startsWith("@media")) {
        block(container, prelude.slice("@media".length).trim());
      } else {
        const close = css.indexOf("}", i);
        const decls: Record<string, string> = {};
        for (const d of css.slice(i, close).split(";")) {
          const colon = d.indexOf(":");
          if (colon > 0) decls[d.slice(0, colon).trim()] = d.slice(colon + 1).trim();
        }
        rules.push({ container, media, selectors: prelude, decls, order: rules.length });
        i = close + 1;
      }
    }
  };
  block();
  return rules;
}

interface Compound {
  classes: string[];
  nth: number | "n" | undefined;
}

/** `.a.b:nth-of-type(k)` compounds joined by `>`, or undefined for any other selector. */
function parseSelector(sel: string): Compound[] | undefined {
  const parts = sel.split(">").map((p) => p.trim());
  const out: Compound[] = [];
  for (const part of parts) {
    const m = /^((?:\.[\w-]+)+)(?::nth-of-type\((\d+|n)\))?$/.exec(part);
    if (!m) return undefined;
    out.push({
      classes: m[1]!.slice(1).split("."),
      nth: m[2] === undefined ? undefined : m[2] === "n" ? "n" : Number(m[2]),
    });
  }
  return out;
}

function matches(compound: Compound, el: Element, parent: Element | undefined): boolean {
  if (!compound.classes.every((c) => el.classes.includes(c))) return false;
  if (compound.nth === undefined || compound.nth === "n") return true;
  const same = parent!.children.filter((c) => c.name === el.name);
  return same.indexOf(el) + 1 === compound.nth;
}

/** Specificity of a supported selector: classes and pseudo-classes (no ids or types). */
const specificity = (c: Compound[]) =>
  c.reduce((s, x) => s + x.classes.length + (x.nth === undefined ? 0 : 1), 0);

function selectorMatches(sel: Compound[], el: Element, parent: Element, wrapper: Element) {
  if (sel.length === 1) return matches(sel[0]!, el, parent);
  if (sel.length === 2) return matches(sel[0]!, wrapper, undefined) && matches(sel[1]!, el, parent);
  return false;
}

/**
 * The container query's truth for container width c: `(width >= Xpx)`, `(Xpx > width)`.
 * Any other unit (`em`, `rem`) throws, which is how V4 checks that switching does not
 * depend on the root font size (the plan's "at root font sizes 10 and 20 px").
 */
function holds(query: string, c: number): boolean {
  return query.split(" and ").every((q) => {
    let m = /^\(width >= ([\d.e+-]+)px\)$/.exec(q.trim());
    if (m) return c >= Number(m[1]);
    m = /^\(([\d.e+-]+)px > width\)$/.exec(q.trim());
    if (m) return Number(m[1]) > c;
    throw new Error(`unsupported container condition ${q}`);
  });
}

interface Options {
  stylesheet: boolean;
  scoped: boolean;
  containerQueries: boolean;
}

/** For container width c: per render, [shown, displayed width]. */
function evaluate(html: string, c: number, o: Options): [boolean, number][] {
  const wrapper = parseMarkup(html);
  const css: Rule[] = [];
  if (o.stylesheet) parseCss(stylesheet, css);
  const style = wrapper.children.find((e) => e.name === "style");
  if (o.scoped && style) parseCss(style.text, css);
  const renders = wrapper.children.filter((e) => e.classes.includes("chart-size"));
  // The wrapper is a container if a rule matching it alone sets container-type.
  let isContainer = false;
  for (const r of css) {
    if (r.container !== undefined || r.media !== undefined) continue;
    for (const s of r.selectors.split(",")) {
      const sel = parseSelector(s.trim());
      if (sel?.length === 1 && matches(sel[0]!, wrapper, undefined) && r.decls["container-type"])
        isContainer = true;
    }
  }
  return renders.map((el) => {
    let display: [number, number, string] = [-1, -1, "block"];
    let maxWidth: [number, number, number] = [-1, -1, Infinity];
    for (const r of css) {
      if (r.media !== undefined) continue; // only prefers-color-scheme: no layout
      if (r.container !== undefined) {
        if (!o.containerQueries || !isContainer || !holds(r.container, c)) continue;
      }
      for (const s of r.selectors.split(",")) {
        const sel = parseSelector(s.trim());
        if (!sel) {
          if (s.includes("chart-size")) throw new Error(`unsupported selector ${s}`);
          continue;
        }
        if (!selectorMatches(sel, el, wrapper, wrapper)) continue;
        const key: [number, number] = [specificity(sel), r.order];
        const wins = (old: [number, number, unknown]) =>
          key[0] > old[0] || (key[0] === old[0] && key[1] >= old[1]);
        if (r.decls["display"] && wins(display)) display = [...key, r.decls["display"]];
        if (r.decls["max-width"] && wins(maxWidth))
          maxWidth = [...key, Number(r.decls["max-width"].replace("px", ""))];
      }
    }
    return [display[2] !== "none", Math.min(c, maxWidth[2])];
  });
}

const stub = (s: Size) => `<svg viewBox="0 0 ${s.width} ${s.height}" class="chart"></svg>`;

function widthsFor(sizes: readonly Size[], r: () => number): number[] {
  const out: number[] = [];
  const first = sizes[0]!.width / 1.25;
  for (const s of sizes) {
    const t = s.width / 1.25;
    out.push(t, t - 0.5, t + 0.5, t - 1e-6, t + 0.25);
  }
  out.push(first / 2, sizes.at(-1)!.width * 1.25, sizes.at(-1)!.width * 1.25 + 1, 2000);
  for (let i = 0; i < 20; i++) out.push(first / 2 + r() * (2000 - first / 2));
  return out.filter((c) => c > 0);
}

function checkFigure(sizes: readonly Size[], html: string, r: () => number, custom: boolean) {
  const all = { stylesheet: true, scoped: true, containerQueries: true };
  for (const c of widthsFor(sizes, r)) {
    const shown = evaluate(html, c, all);
    const visible = shown.flatMap(([on], k) => (on ? [k] : []));
    const where = `sizes ${sizes.map((s) => s.width).join(",")} at c=${c}`;
    if (visible.length !== 1) throw new Error(`${visible.length} renders show (${where})`);
    const k = visible[0]!;
    const scale = shown[k]![1] / sizes[k]!.width;
    if (c >= sizes[0]!.width / 1.25) {
      if (!(scale >= 0.8 - 1e-9 && scale <= 1.25 + 1e-9))
        throw new Error(`render ${k} at scale ${scale} (${where})`);
    } else if (k !== 0) throw new Error(`below the first threshold, render ${k} shows (${where})`);
    // Fallbacks: every render shows.
    const fallbacks: Options[] = [{ ...all, containerQueries: false }];
    if (custom) fallbacks.push({ ...all, scoped: false });
    else fallbacks.push({ ...all, stylesheet: false });
    for (const o of fallbacks)
      if (!evaluate(html, c, o).every(([on]) => on))
        throw new Error(`a fallback hides a render (${where}, ${JSON.stringify(o)})`);
  }
  if (custom) {
    // Custom sizes work without `stylesheet`: the scoped style carries its container.
    const c = sizes.at(-1)!.width;
    const shown = evaluate(html, c, { stylesheet: false, scoped: true, containerQueries: true });
    expect(shown.filter(([on]) => on).length).toBe(1);
  }
}

test("V4: the default sizes show one render at 0.8–1.25 at every width", () => {
  const html = responsive(stub);
  expect(html).toContain("chart-responsive-default");
  expect(html).not.toContain("<style>");
  const sizes = [
    { width: 360, height: 240 },
    { width: 560, height: 280 },
    { width: 800, height: 320 },
  ];
  checkFigure(sizes, html, rng(0x4a), false);
  // Exact thresholds of the defaults: 448 and 640 px.
  expect(
    evaluate(html, 448, { stylesheet: true, scoped: true, containerQueries: true }).map(
      ([on]) => on,
    ),
  ).toEqual([false, true, false]);
  expect(
    evaluate(html, 447.99, { stylesheet: true, scoped: true, containerQueries: true }).map(
      ([on]) => on,
    ),
  ).toEqual([true, false, false]);
  expect(
    evaluate(html, 640, { stylesheet: true, scoped: true, containerQueries: true }).map(
      ([on]) => on,
    ),
  ).toEqual([false, false, true]);
});

test(
  "V4: generated size lists show exactly one render at 0.8–1.25",
  () => {
    const r = rng(0x44);
    for (let c = 0; c < budget(500, 20_000); c++) {
      const n = 1 + Math.floor(r() * 6);
      const sizes: Size[] = [];
      let w = 80 + r() * 600;
      for (let i = 0; i < n; i++) {
        sizes.push({ width: w, height: 50 + r() * 400 });
        const prev = w;
        w *= r() < 0.2 ? 1.5625 : 1 + 1e-3 + r() * 0.5615;
        // A ratio of exactly 1.5625 (the D21 limit) can round up: step back below it.
        while (w / prev > 1.5625) w -= w * 2 ** -52;
      }
      checkFigure(sizes, responsive(stub, sizes), r, true);
    }
  },
  LONG_TIMEOUT,
);
