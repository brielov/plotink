/**
 * Gallery and SVG output (M5 CP1): `stylesheet` tokens and contrast, `standalone`, `responsive`
 * markup and errors, and V3 well-formedness on every figure output.
 */
import { describe, expect, test } from "bun:test";

import { SaxesParser } from "saxes";

import { stylesheet } from "../gallery/figure.ts";
import * as api from "../src/index.ts";
import { dot, line, plot, responsive, responsiveCSS, standalone } from "../src/index.ts";
import type { Size } from "../src/index.ts";
import { checkDefs } from "./oracles/defs.ts";
import { assertWellFormed } from "./oracles/xml.ts";

/** WCAG 2 relative luminance of `#rrggbb`. */
function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => {
    const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (hi! + 0.05) / (lo! + 0.05);
}
/** Each token's value in a declaration block `--a:#x;--b:#y`. */
function tokens(block: string): Record<string, string> {
  return Object.fromEntries(
    [...block.matchAll(/(--chart-[\w-]+):(#[0-9a-f]{6})/g)].map((m) => [m[1]!, m[2]!]),
  );
}

describe("gallery theme", () => {
  const dark = /@media \(prefers-color-scheme: dark\)\{(.*)\}$/.exec(stylesheet)?.[1] ?? "";
  const light = stylesheet.slice(0, stylesheet.indexOf("@media (prefers-color-scheme"));
  const rootBlock = (css: string) => /:where\(:root\)\{([^}]*)\}/.exec(css)?.[1] ?? "";
  const standaloneColor = (css: string) =>
    /\.chart:root\{color:var\(--chart-color,(#[0-9a-f]{6})\)\}/.exec(css)?.[1] ?? "";
  const schemes = [
    ["light", tokens(rootBlock(light)), standaloneColor(light), "#ffffff"],
    ["dark", tokens(rootBlock(dark)), standaloneColor(dark), "#121212"],
  ] as const;

  test("token defaults meet the contrast floors in light and dark (D-M5-5)", () => {
    for (const [scheme, t, color, bg] of schemes) {
      const where = (k: string) => `${scheme} ${k}`;
      expect(Object.keys(t).sort()).toEqual([
        "--chart-grid",
        "--chart-surface",
        "--chart-text",
        "--chart-zero",
      ]);
      expect(`${where("text")} ${contrast(t["--chart-text"]!, bg) >= 4.5}`).toBe(
        `${where("text")} true`,
      );
      expect(`${where("zero")} ${contrast(t["--chart-zero"]!, bg) >= 3}`).toBe(
        `${where("zero")} true`,
      );
      expect(`${where("color")} ${contrast(color, bg) >= 3}`).toBe(`${where("color")} true`);
      expect(t["--chart-surface"]).toBe(bg);
    }
  });

  test("the contrast check fails on a colour just under a floor", () => {
    // #767676 is the classic 4.54:1 grey on white; #777777 is 4.48:1.
    expect(contrast("#767676", "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#777777", "#ffffff")).toBeLessThan(4.5);
    // Each floor rejects a token value about 0.1 under it: #787878 is 4.42:1, #969696 2.96:1.
    expect(contrast("#787878", "#ffffff")).toBeLessThan(4.5);
    expect(contrast("#787878", "#ffffff")).toBeGreaterThan(4.4);
    expect(contrast("#969696", "#ffffff")).toBeLessThan(3);
    expect(contrast("#969696", "#ffffff")).toBeGreaterThan(2.9);
  });

  test("rules applying a token reset the markup's opacity, so tokens are final colours", () => {
    expect(stylesheet).toContain(".chart-axis{fill:var(--chart-text);fill-opacity:1}");
    expect(stylesheet).toContain(".chart-grid{stroke:var(--chart-grid);stroke-opacity:1}");
    expect(stylesheet).toContain(".chart-zero{stroke:var(--chart-zero);stroke-opacity:1}");
  });

  test("--chart-color has no page default: unset, a chart inherits its container's colour", () => {
    expect(stylesheet).toContain(".chart{color:var(--chart-color)}");
    expect(rootBlock(light)).not.toContain("--chart-color");
    expect(rootBlock(dark)).not.toContain("--chart-color");
    // Sizing never applies to a standalone root.
    expect(stylesheet).toContain(".chart:not(:root){width:100%;height:auto;display:block}");
    expect(stylesheet).toContain(".chart-stretch:not(:root){height:100%}");
    expect(stylesheet).not.toMatch(/(^|\})\.chart\{width/);
  });

  test("is well-formed inside a standalone CDATA section", () => {
    assertWellFormed(
      standalone(
        plot({
          width: 200,
          height: 100,
          marks: [
            line(
              [
                [0, 1],
                [1, 2],
              ],
              { x: (d) => d[0], y: (d) => d[1] },
            ),
          ],
        }),
        stylesheet,
      ),
    );
  });
});

test("the public API leaves the theme to the caller", () => {
  expect("stylesheet" in api).toBe(false);
});

describe("standalone", () => {
  const svg = '<svg viewBox="0 0 320 160" class="chart" aria-hidden="true"><g/></svg>';

  test("no built-in CSS for standalone documents or inline charts", () => {
    const chart = plot({ width: 320, height: 160, marks: [dot([1, 2], { glow: true })] });
    expect(chart).toStartWith("<svg ");
    expect(standalone(chart)).toBe(standalone(chart, ""));
    expect(standalone(chart)).not.toMatch(/<style| style=|--chart-|<div/);
  });

  test("adds xmlns, width and height from the viewBox, and the CSS first", () => {
    expect(standalone(svg, ".a{}")).toBe(
      '<svg viewBox="0 0 320 160" class="chart" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="320" height="160"><style><![CDATA[.a{}]]></style><g/></svg>',
    );
  });

  test("keeps xmlns, width and height that are present", () => {
    const own =
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="5" viewBox="0 0 320 160"><g/></svg>';
    const out = standalone(own, "");
    expect(out).toBe(own);
    assertWellFormed(standalone(standalone(svg)));
  });

  test("splits ]]> in the CSS and writes no style for empty CSS", () => {
    const out = standalone(svg, "a]]>b");
    expect(out).toContain("<style><![CDATA[a]]]]><![CDATA[>b]]></style>");
    let cdata = "";
    const parser = new SaxesParser();
    parser.on("cdata", (t) => {
      cdata += t;
    });
    parser.write(out).close();
    expect(cdata).toBe("a]]>b");
    expect(standalone(svg, "")).not.toContain("<style>");
  });

  test("a self-closing root and the empty chart", () => {
    expect(standalone('<svg viewBox="0 0 4 2"/>', "")).toBe(
      '<svg viewBox="0 0 4 2" xmlns="http://www.w3.org/2000/svg" width="4" height="2"></svg>',
    );
    expect(standalone("")).toBe("");
  });

  test("errors", () => {
    expect(() => standalone(1 as never)).toThrow(/^plotink: standalone svg must be a string$/);
    expect(() => standalone(svg, null as never)).toThrow(
      /^plotink: standalone css must be a string$/,
    );
    expect(() => standalone("<div></div>")).toThrow(TypeError);
    expect(() => standalone('<svgx viewBox="0 0 1 1"></svgx>')).toThrow(
      /^plotink: standalone takes an <svg …> string$/,
    );
    expect(() => standalone('<svg class="chart"></svg>')).toThrow(/viewBox/);
    expect(() => standalone('<svg viewBox="0 0 1 1"')).toThrow(TypeError);
  });

  test("a `>` inside a root attribute value does not end the tag", () => {
    expect(standalone('<svg aria-label="a>b" viewBox="0 0 4 2"><g/></svg>', "")).toBe(
      '<svg aria-label="a>b" viewBox="0 0 4 2" xmlns="http://www.w3.org/2000/svg" width="4" height="2"><g/></svg>',
    );
  });
});

describe("responsive", () => {
  const stub = (s: { width: number; height: number }) =>
    `<svg viewBox="0 0 ${s.width} ${s.height}" class="chart"></svg>`;

  test("renders each size in ascending order, inside chart-size divs", () => {
    const seen: [number, number][] = [];
    const out = responsive((s) => {
      seen.push([s.width, s.height]);
      return stub(s);
    });
    expect(seen).toEqual([
      [360, 240],
      [560, 280],
      [800, 320],
    ]);
    expect(out).toBe(
      `<div class="chart-responsive chart-responsive-default"><style>${responsiveCSS()}</style><div class="chart-size">${stub({ width: 360, height: 240 })}</div><div class="chart-size" hidden="">${stub({ width: 560, height: 280 })}</div><div class="chart-size" hidden="">${stub({ width: 800, height: 320 })}</div></div>`,
    );
  });

  test("the inline block matches the CSP input and contains only layout rules", () => {
    for (const sizes of [
      undefined,
      [
        { width: 300, height: 200 },
        { width: 450, height: 220 },
      ],
    ]) {
      const css = responsiveCSS(sizes);
      for (const render of [stub, () => '<svg aria-label="Some data"/>']) {
        const html = responsive(render, sizes);
        expect(html.match(/<style>/g)).toHaveLength(1);
        expect(html).toContain(`<style>${css}</style>`);
      }
      expect(css).toContain("container-type:inline-size");
      expect(css).toContain(">.chart-size>svg{display:block;width:100%;height:auto}");
      expect(css).toContain("@container");
      expect(css).not.toMatch(
        /color|background|fill|stroke|opacity|font|var\(|--chart|@media|<|url\(/i,
      );
    }
    expect(() => responsiveCSS([])).toThrow(RangeError);
    expect(() => responsiveCSS([{ width: NaN, height: 1 }])).toThrow(RangeError);
  });

  test("custom sizes are fixed before the render callback runs", () => {
    const sizes = [
      { width: 300, height: 160 },
      { width: 450, height: 200 },
    ];
    const expected = responsive(stub, sizes);
    const html = responsive((size) => {
      sizes[1]!.width = 500;
      return stub(size);
    }, sizes);
    expect(html).toBe(expected);
  });

  test("sizes equal to the defaults use the default class; others a scoped, hashed class", () => {
    const defaults = [
      { width: 360, height: 240 },
      { width: 560, height: 280 },
      { width: 800, height: 320 },
    ];
    expect(responsive(stub, defaults)).toBe(responsive(stub));
    const custom = [
      { width: 300, height: 200 },
      { width: 450, height: 220 },
    ];
    const a = responsive(stub, custom);
    expect(a).toMatch(
      /^<div class="chart-responsive chart-r[0-9a-z]+"><style>\.chart-r[0-9a-z]+\{container-type:inline-size/,
    );
    expect(responsive(stub, custom)).toBe(a);
    expect(responsive(stub, [custom[0]!, { width: 450, height: 221 }])).not.toBe(a);
  });

  test('all renders empty → ""; some empty → TypeError', () => {
    expect(responsive(() => "")).toBe("");
    let calls = 0;
    expect(() => responsive(() => (calls++ === 0 ? stub({ width: 1, height: 1 }) : ""))).toThrow(
      /^plotink: responsive renders disagree on drawability/,
    );
  });

  test("errors: types are TypeError, D21 values RangeError", () => {
    expect(() => responsive(1 as never)).toThrow(TypeError);
    expect(() => responsive(() => 1 as never)).toThrow(
      /^plotink: responsive render must return a string$/,
    );
    expect(() => responsive(stub, {} as never)).toThrow(TypeError);
    expect(() => responsive(stub, [null as never])).toThrow(TypeError);
    expect(() => responsive(stub, [{ width: "1", height: 2 } as never])).toThrow(TypeError);
    expect(() => responsive(stub, [])).toThrow(RangeError);
    // Holes in a sparse array are checked, not skipped.
    const holeAtEnd: { width: number; height: number }[] = [
      { width: 360, height: 240 },
      { width: 560, height: 280 },
    ];
    holeAtEnd.length = 3;
    expect(() => responsive(stub, holeAtEnd)).toThrow(/^plotink: responsive sizes\[2\]/);
    // oxlint-disable-next-line no-sparse-arrays
    expect(() => responsive(stub, [, { width: 100, height: 100 }] as Size[])).toThrow(
      /^plotink: responsive sizes\[0\]/,
    );
    expect(() => responsive(stub, [{ width: 0, height: 2 }])).toThrow(RangeError);
    expect(() => responsive(stub, [{ width: Infinity, height: 2 }])).toThrow(RangeError);
    expect(() =>
      responsive(stub, [
        { width: 10, height: 2 },
        { width: 10, height: 2 },
      ]),
    ).toThrow(/ascending/);
    expect(() =>
      responsive(stub, [
        { width: 10, height: 2 },
        { width: 5, height: 2 },
      ]),
    ).toThrow(/ascending/);
    expect(() =>
      responsive(stub, [
        { width: 100, height: 2 },
        { width: 156.26, height: 2 },
      ]),
    ).toThrow(/1\.5625/);
    expect(() =>
      responsive(stub, [
        { width: 100, height: 2 },
        { width: 156.25, height: 2 },
      ]),
    ).not.toThrow();
  });

  test("V3: figure output with hostile strings is well-formed", () => {
    const ch = String.fromCharCode;
    const hostile = ['<&">', "]]>", ch(1), ch(0xd800), ch(0xffff), "😀", "שלום"];
    for (const h of hostile) {
      const chart = (s: { width: number; height: number }) =>
        plot({
          width: s.width,
          height: s.height,
          label: h,
          className: h,
          marks: [
            line(
              [0, 1, 2].map((x) => ({ x, y: x * x })),
              { x: "x", y: "y", stroke: h, className: h },
            ),
            dot([{ x: 2, y: 4 }], { x: "x", y: "y", glow: true, fill: h }),
          ],
        });
      assertWellFormed(responsive(chart));
      assertWellFormed(
        responsive(chart, [
          { width: 300, height: 200 },
          { width: 400, height: 200 },
        ]),
      );
      assertWellFormed(standalone(chart({ width: 300, height: 200 })));
      assertWellFormed(standalone(chart({ width: 300, height: 200 }), h));
      // Def checks: on standalone output, and on each render of a figure (checkDefs reads
      // the first <defs> only).
      checkDefs(standalone(chart({ width: 300, height: 200 })));
      for (const r of responsive(chart)
        .split(/<div class="chart-size"[^>]*>/)
        .slice(1))
        checkDefs(r);
    }
  });
});

test("standalone reads the root's own attributes, not names inside another one's value", () => {
  // A value ending in `name=` meets its own closing quote: ` name="` inside the value.
  for (const label of ["Rates xmlns=", "bar width=", "tall height=", "a viewBox="]) {
    const svg = plot({
      width: 400,
      height: 200,
      label,
      marks: [
        line(
          [
            { x: 1, y: 1 },
            { x: 2, y: 2 },
          ],
          { x: "x", y: "y" },
        ),
      ],
    });
    const out = standalone(svg, "");
    const root = /^<svg (?:[^>"']|"[^"]*"|'[^']*')*>/.exec(out)![0];
    expect(root).toContain(' xmlns="http://www.w3.org/2000/svg"');
    expect(root).toContain(' width="400"');
    expect(root).toContain(' height="200"');
    expect(root).toContain(' viewBox="0 0 400 200"');
  }
});
