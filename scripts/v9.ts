/**
 * V9, the mask spike (architecture §Verification): identical faded sparklines under
 * `color: red` and `color: green`, sharing one alpha mask, inline and as `<img>`.
 * Writes gallery/v9.html for browser checks and checks the fade in resvg here: the mask
 * must make the fill fade from opaque at the top to clear at the bottom.
 * `bun scripts/v9.ts --serve` also serves the page on 127.0.0.1 (PORT, default 4518).
 */
import { Resvg } from "@resvg/resvg-js";

import { areaY, lineY, plot } from "../src/index.ts";

const values = [4, 6, 5, 8, 7, 9, 12, 10, 13, 15, 14, 18];
const spark = (fill?: string) =>
  plot({
    width: 240,
    height: 80,
    label: "Spark",
    x: { axis: false },
    y: { axis: false, grid: false },
    margin: { top: 4, right: 4, bottom: 4, left: 4 },
    marks: [
      areaY(values, { fade: true, fillOpacity: 0.6, curve: "monotone-x", fill }),
      lineY(values, { curve: "monotone-x", stroke: fill }),
    ],
  });

const svg = spark();
// Inline SVG needs no namespace; a file or <img> does (M5's standalone() will add it).
const file = (s: string) => s.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ');
const img = (s: string) =>
  `<img alt="" width="240" height="80" src="data:image/svg+xml;utf8,${encodeURIComponent(file(s))}">`;
const row = (color: string) =>
  `<tr style="color:${color}"><th>${color}</th><td>${svg}</td><td>${svg}</td><td>${img(spark(color))}</td></tr>`;
const html = `<!doctype html><meta charset="utf-8"><title>V9 mask spike</title>
<style>body{font:14px system-ui,sans-serif;margin:2rem}td{padding:8px;width:240px}.chart{width:240px;height:auto;display:block}</style>
<h1>V9: shared alpha masks</h1>
<p>Each row: two identical inline charts (same ids, one shared mask) coloured by the row's
<code>color</code>, then the chart as an &lt;img&gt; with an explicit fill. Pass: every
area takes its row's colour and fades to clear at the bottom.</p>
<table>${row("red")}${row("green")}</table>
`;
await Bun.write(`${import.meta.dir}/../gallery/v9.html`, html);

// resvg: alpha along the vertical centre line, top of the area vs near its bottom.
const red = spark("red");
const png = new Resvg(file(red), { fitTo: { mode: "width", value: 240 } }).render();
const { width, height, pixels } = png;
const alphaAt = (x: number, y: number) => pixels[(y * width + x) * 4 + 3]!;
const x = Math.floor(width * 0.9);
let top = -1;
for (let y = 0; y < height; y++) {
  if (alphaAt(x, y) > 0) {
    top = y;
    break;
  }
}
const nearTop = alphaAt(x, top + 6);
const nearBottom = alphaAt(x, height - 6);
const pass = top >= 0 && nearTop > 2 * nearBottom && nearBottom < 40;
console.log(
  `V9 resvg: alpha near top ${nearTop}, near bottom ${nearBottom} (column ${x}) → ${pass ? "PASS" : "FAIL"}`,
);
console.log("V9: gallery/v9.html written; open it in each browser to check the shared mask");
if (!pass) process.exitCode = 1;

if (process.argv.includes("--serve")) {
  const port = process.env.PORT === undefined ? 4518 : Number(process.env.PORT);
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port,
    fetch: () => new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } }),
  });
  console.log(`V9: serving on ${server.url.href}`);
}
