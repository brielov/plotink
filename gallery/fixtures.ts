/** Charts shown in the gallery, light and dark. Each entry is a title and a render. */
import { line, lineY, plot } from "../src/index.ts";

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
  ...signOff(),
];

/**
 * The M2 axis sign-off (D10 two-line time labels, D13 compact numbers): a 1-year and a
 * 15-year daily series at the three Goal sizes, in en-US and es-AR.
 */
function signOff(): [string, () => string][] {
  const DAY = 864e5;
  const daily = (years: number, scale: number) =>
    Array.from({ length: Math.round(365.25 * years) }, (_, i) => ({
      date: new Date(Date.UTC(2011, 0, 1) + i * DAY),
      sell: scale * (1000 + 200 * Math.sin(i / 60) + 40 * Math.sin(i / 7) + i * 0.4),
    }));
  const out: [string, () => string][] = [];
  for (const [years, scale] of [
    [1, 1],
    [15, 1000],
  ] as const)
    for (const [width, height] of [
      [360, 240],
      [560, 280],
      [800, 320],
    ] as const)
      for (const locale of ["en-US", "es-AR"]) {
        const rows = daily(years, scale);
        out.push([
          `sign-off: ${years}-year daily, ${width}×${height}, ${locale}`,
          () =>
            plot({
              width,
              height,
              locale,
              label: `${years}-year daily`,
              marks: [line(rows, { x: "date", y: "sell" })],
            }),
        ]);
      }
  return out;
}
