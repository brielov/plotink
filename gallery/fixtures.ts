/** Charts shown in the gallery, light and dark. Each entry is a title and a render. */
import { lineY, plot } from "../src/index.ts";

const day = (i: number) => 1000 + 200 * Math.sin(i / 30) + 40 * Math.sin(i / 4) + i;

export const fixtures: [title: string, svg: () => string][] = [
  [
    "lineY, 365 points, 720×260",
    () =>
      plot({
        width: 720,
        height: 260,
        label: "Daily",
        marks: [lineY(Array.from({ length: 365 }, (_, i) => day(i)))],
      }),
  ],
  [
    "lineY with gaps and a lone point",
    () =>
      plot({
        width: 720,
        height: 260,
        label: "Gaps",
        marks: [lineY([3, 4, 6, null, 5, null, 7, 8, 6, 9, null, null, 10, 9, 11])],
      }),
  ],
  [
    "negative values: zero rule",
    () =>
      plot({
        width: 720,
        height: 260,
        label: "Signed",
        marks: [lineY(Array.from({ length: 120 }, (_, i) => 40 * Math.sin(i / 12) + 5))],
      }),
  ],
  [
    "nice: true, x grid, es-AR",
    () =>
      plot({
        width: 720,
        height: 260,
        locale: "es-AR",
        x: { grid: true },
        y: { nice: true },
        label: "Niced",
        marks: [lineY(Array.from({ length: 365 }, (_, i) => day(i) * 1000))],
      }),
  ],
  [
    "narrow 320×200",
    () =>
      plot({
        width: 320,
        height: 200,
        label: "Narrow",
        marks: [lineY(Array.from({ length: 365 }, (_, i) => day(i)))],
      }),
  ],
  [
    "huge labels dropped (degrade)",
    () => plot({ width: 320, height: 160, label: "Huge", marks: [lineY([0, 3e59, 1e60])] }),
  ],
];
