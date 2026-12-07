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

/** Scenario 1: a responsive detail chart. */
export const detail = () =>
  responsive((size) =>
    lineChart(history, { x: "date", y: "sell", label: "Daily sell price", ...size }),
  );

const FRAMES = [320, 375, 414, 600, 768, 1200];

/** Scenario 2: three series from page tokens, one too short to draw; the key matches. */
function comparison(): string {
  const gap = (seed: number) => walk(120, seed, 5).map((y, i) => ({ x: day(i), y }));
  const series: SeriesInput[] = [
    { data: gap(1), color: "var(--usd)", label: "USD" },
    { data: gap(2), color: "var(--eur)", label: "EUR" },
    { data: [{ x: day(0), y: 4 }], color: "var(--brl)", label: "BRL" },
    { data: gap(3), color: "var(--ars)", label: "ARS" },
  ];
  // The README predicate: build the key from exactly the series the chart draws.
  const drawn = series.filter((s) => line(s.data, { x: "x", y: "y" }).drawable);
  const key = drawn
    .map((s) => `<li style="color:${s.color}">● <span>${s.label}</span></li>`)
    .join("");
  const chart = responsive((size) =>
    multiLineChart(series, { label: "Exchange-rate gaps", suffix: "%", ...size }),
  );
  return `<ul class="key">${key}</ul>${chart}`;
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
  readonly html: string;
  /** Too wide for side-by-side panels: show light above dark. */
  readonly stack?: true;
}

export function sections(): Section[] {
  const fig = detail();
  return [
    {
      title: "Scenario 1: detail page, responsive, at frames 320–1200 px",
      html: FRAMES.map(
        (w) => `<div class="frame" style="width:${w}px"><small>${w} px</small>${fig}</div>`,
      ).join(""),
      stack: true,
    },
    {
      title: "Scenario 1 in a grid cell (three columns)",
      html: `<div class="grid3"><div>${fig}</div><div>${fig}</div><div>${fig}</div></div>`,
    },
    {
      title: "R3: the same responsive chart in a main column and a sidebar",
      html: `<div class="pair-r3"><main>${fig}</main><aside>${fig}</aside></div>`,
    },
    { title: "Scenario 2: comparison, page tokens, a short series left out", html: comparison() },
    { title: "Scenario 4: list rows (stretch, coloured by CSS color)", html: rows() },
    {
      title: "Scenario 5: standalone .svg as <img> (its own stylesheet, no page CSS)",
      html: '<img src="embed.svg" alt="Embedded chart" width="560" height="280">',
    },
  ];
}
