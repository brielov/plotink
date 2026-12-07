import { describe, expect, test } from "bun:test";

import { areaY, lineY, plot } from "../src/index.ts";
import type { Mark } from "../src/index.ts";
import { glowMask } from "../src/marks/defs.ts";
import { checkDefs } from "./oracles/defs.ts";
import { assertWellFormed } from "./oracles/xml.ts";

const values = [3, 5, 4, 6, 8, 7, 9];
const faded = (o = {}) =>
  plot({ width: 300, height: 120, marks: [areaY(values, { fade: true, fillOpacity: 0.2 })], ...o });

describe("defs and masks", () => {
  test("fade: the area references an alpha mask over a stop-opacity gradient", () => {
    const svg = faded();
    assertWellFormed(svg);
    checkDefs(svg);
    expect(svg).toMatch(/<defs><linearGradient id="(c\w+-0)" x1="0" y1="0" x2="0" y2="1">/);
    expect(svg).toMatch(
      /<mask id="c\w+-1" mask-type="alpha" maskContentUnits="objectBoundingBox">/,
    );
    expect(svg).toMatch(/<rect width="1" height="1" fill="url\(#c\w+-0\)"\/>/);
    expect(svg).toMatch(
      /<path class="chart-area" d="[^"]+" fill="currentColor" fill-opacity="0.2" mask="url\(#c\w+-1\)"\/>/,
    );
  });

  test("identical defs within an SVG are written once (D-M3-4)", () => {
    const svg = plot({
      width: 300,
      height: 120,
      marks: [
        areaY(values, { fade: true }),
        areaY(
          values.map((v) => v / 2),
          { fade: true, fill: "red" },
        ),
      ],
    });
    checkDefs(svg);
    expect(svg.match(/<mask /g)?.length).toBe(1);
    expect(svg.match(/<linearGradient /g)?.length).toBe(1);
    expect(svg.match(/mask="url\(#/g)?.length).toBe(2);
  });

  test("ids are content hashes: equal charts share them, different charts and ids do not", () => {
    expect(faded()).toBe(faded());
    const id = (svg: string) => / id="([^"]+)"/.exec(svg)![1];
    expect(id(faded())).not.toBe(
      id(plot({ width: 300, height: 120, marks: [areaY([1, 2, 3], { fade: true })] })),
    );
    expect(id(faded({ id: "spark" }))).toMatch(/^spark\w+-0$/);
  });

  test("glow: a radial gradient from 0.5 to 0 under an alpha mask (D-M3-5)", () => {
    const halo: Mark = {
      kind: "halo",
      drawable: true,
      minRun: 1,
      channels: {},
      render: (ctx) => `<circle r="9" fill="currentColor" mask="${glowMask(ctx)}"/>`,
    };
    const svg = plot({ width: 300, height: 120, marks: [areaY(values, { fade: true }), halo] });
    checkDefs(svg);
    expect(svg).toMatch(
      /<radialGradient id="c\w+-2"><stop offset="0" stop-opacity="0.5"\/><stop offset="1" stop-opacity="0"\/><\/radialGradient>/,
    );
    expect(svg.match(/<mask /g)?.length).toBe(2);
  });

  test("a def attribute that references another def keeps its placeholder unescaped", () => {
    const ref: Mark = {
      kind: "ref",
      drawable: true,
      minRun: 1,
      channels: {},
      render: (ctx) => {
        const g = ctx.def("linearGradient", {}, '<stop offset="0" stop-opacity="1"/>');
        const p = ctx.def("linearGradient", { href: `#${g}` }, "");
        return `<rect width="1" height="1" fill="url(#${p})"/>`;
      },
    };
    const svg = plot({ width: 300, height: 120, marks: [areaY(values, {}), ref] });
    checkDefs(svg);
    expect(svg).toMatch(/<linearGradient id="(c\w+)-1" href="#\1-0"><\/linearGradient>/);
  });

  test("a chart without fade writes no defs", () => {
    const svg = plot({ width: 300, height: 120, marks: [areaY(values, {}), lineY(values)] });
    expect(svg).not.toContain("<defs>");
    checkDefs(svg);
  });

  test("checkDefs catches broken references, unreferenced defs and colours", () => {
    const ok = faded();
    expect(() => checkDefs(ok.replace(/mask="url\(#[^)]+\)"/, 'mask="url(#nope)"'))).toThrow(
      "names no def",
    );
    expect(() => checkDefs(ok.replace(/ mask="url\(#[^)]+\)"/, ""))).toThrow("never referenced");
    expect(() =>
      checkDefs(ok.replace('stop-opacity="1"', 'stop-opacity="1" stop-color="red"')),
    ).toThrow("I10");
    expect(() =>
      checkDefs(
        ok.replace('<rect width="1"', '<rect fill-opacity="1" stroke="currentColor" width="1"'),
      ),
    ).toThrow("I10");
  });
});
