/**
 * The brief's scenarios 1, 2, 4 and 5 as gallery sections (M5 V7), built only from the
 * public API, plus the R3 responsive pair. Each section is shown in a light and a dark panel.
 */
import {
  bars,
  line,
  lineChart,
  multiLineChart,
  responsive,
  sparkline,
  standalone,
} from "../src/index.ts";
import type { SeriesInput } from "../src/index.ts";

/** A deterministic walk (mulberry32), as the large-series fixtures use. */
function walk(n: number, seed: number, start = 1000): number[] {
  let s = seed >>> 0;
  const r = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out: number[] = [];
  let v = start;
  for (let i = 0; i < n; i++) out.push((v += (r() - 0.5) * 12));
  return out;
}

const day = (i: number) => new Date(Date.UTC(2024, 0, 1 + i));
const history = walk(365, 7).map((sell, i) => ({ date: day(i), sell }));

/**
 * Scenario 1: a responsive detail chart. `id` keeps each copy's def ids its own (README
 * "Ids", architecture R3): a copy's hidden renders must not own the masks another uses.
 */
export const detail = (id?: string) =>
  responsive((size) =>
    lineChart(history, { x: "date", y: "sell", label: "Daily sell price", id, ...size }),
  );

const FRAMES = [320, 375, 414, 600, 768, 1200];

/** Scenario 2: three series from page tokens, one too short to draw; the key matches. */
const gap = (seed: number) => walk(120, seed, 5).map((y, i) => ({ x: day(i), y }));
const series: SeriesInput[] = [
  { data: gap(1), color: "var(--usd)", label: "USD" },
  { data: gap(2), color: "var(--eur)", label: "EUR" },
  { data: [{ x: day(0), y: 4 }], color: "var(--brl)", label: "BRL" },
  { data: gap(3), color: "var(--ars)", label: "ARS" },
];
function comparison(id: string): string {
  // The README predicate: build the key from exactly the series the chart draws.
  const drawn = series.filter((s) => line(s.data, { x: "x", y: "y" }).drawable);
  const key = drawn
    .map((s) => `<li style="color:${s.color}">● <span>${s.label}</span></li>`)
    .join("");
  const chart = responsive((size) =>
    multiLineChart(series, { label: "Exchange-rate gaps", suffix: "%", id, ...size }),
  );
  return `<div><ul class="key">${key}</ul>${chart}</div>`;
}

/** A figure at each frame width, then in a three-column grid; every copy with its own id. */
function framed(name: string, fig: (id: string) => string, panel: string): string {
  const frames = FRAMES.map(
    (w) =>
      `<div class="frame" style="width:${w}px"><small>${w} px</small>${fig(`${name}${w}${panel}`)}</div>`,
  ).join("");
  const grid = [1, 2, 3].map((k) => `<div>${fig(`${name}g${k}${panel}`)}</div>`).join("");
  return `${frames}<p>In a grid cell (three columns):</p><div class="grid3">${grid}</div>`;
}

/** Scenario 4: list rows; colours from CSS `color`; no label, so hidden from AT. */
function rows(): string {
  const colours = ["#1a7f37", "#cf222e", "inherit"];
  const body = colours
    .map((c, k) => {
      const v = walk(30, 10 + k, 50);
      const signed = v.map((x) => x - 50);
      return `<tr style="color:${c}"><th>Row ${k + 1}</th><td class="cell">${sparkline(v)}</td><td class="cell wide">${bars(signed)}</td></tr>`;
    })
    .join("");
  return `<table class="rows"><tr><th></th><th>sparkline (120 px)</th><th>bars (240 px)</th></tr>${body}</table>`;
}

/** Scenario 5: the standalone file `<img>` shows (written beside the page). */
export const embed = () =>
  standalone(
    lineChart(history, { x: "date", y: "sell", label: "Embedded", width: 560, height: 280 }),
  );

export interface Section {
  readonly title: string;
  /** The section's markup for one panel ("l" or "d"); ids differ per panel. */
  readonly html: (panel: string) => string;
  /** Too wide for side-by-side panels: show light above dark. */
  readonly stack?: true;
}

export function sections(): Section[] {
  return [
    {
      title: "Scenario 1: detail page, responsive, at frames 320–1200 px and in a grid cell",
      html: (p) => framed("d", detail, p),
      stack: true,
    },
    {
      title: "R3: the same responsive chart in a main column and a sidebar, each with its own id",
      html: (p) =>
        `<div class="pair-r3"><main>${detail(`rm${p}`)}</main><aside>${detail(`ra${p}`)}</aside></div>`,
    },
    {
      title:
        "R3 hazard, for comparison: two copies without ids (the 320 px copy comes first, so the 600 px copy's glow and fade masks sit in its hidden render)",
      html: () =>
        `<div class="frame" style="width:320px">${detail()}</div><div class="frame" style="width:600px">${detail()}</div>`,
      stack: true,
    },
    {
      title:
        "Scenario 2: comparison, page tokens, a short series left out, at frames and in a grid cell",
      html: (p) => framed("c", comparison, p),
      stack: true,
    },
    { title: "Scenario 4: list rows (stretch, coloured by CSS color)", html: () => rows() },
    {
      title:
        "Scenario 5: standalone .svg as a bare <img> (its own stylesheet and size, no page CSS)",
      html: () => '<img src="embed.svg" alt="Embedded chart">',
    },
  ];
}
