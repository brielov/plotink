/** Grid, zero rule and axis labels, in the exact markup of the output contract. */

import { escapeText, num } from "../svg/write.ts";
import { project } from "./resolve.ts";
import type { Resolved } from "./resolve.ts";

const GRID_PAINT = 'stroke="currentColor" stroke-opacity="0.1"';
const ZERO_PAINT = 'stroke="currentColor" stroke-opacity="0.4"';
const TEXT_PAINT = 'fill="currentColor" fill-opacity="0.7"';

/** Everything plot draws behind the marks: grid, zero rule, then the y and x axes. */
export function axes(r: Resolved): string {
  const iw = num(r.innerWidth);
  const ih = num(r.innerHeight);
  const ys = project(r.y.ticks, r.y.scale);
  // x ticks sit at band centres; continuous scales have bandwidth 0.
  const xs = project(r.x.ticks, r.x.scale).map((x) => x + r.x.scale.bandwidth / 2);
  let out = "";
  if (r.y.grid) {
    for (const y of ys) {
      out += `<line class="chart-grid" x1="0" x2="${iw}" y1="${num(y)}" y2="${num(y)}" ${GRID_PAINT}/>`;
    }
  }
  if (r.x.grid) {
    for (const x of xs) {
      out += `<line class="chart-grid" x1="${num(x)}" x2="${num(x)}" y1="0" y2="${ih}" ${GRID_PAINT}/>`;
    }
  }
  const [d0, d1] = r.y.domain;
  if (r.y.grid && Math.min(d0, d1) < 0 && Math.max(d0, d1) > 0) {
    const y = num(project([0], r.y.scale)[0]!);
    out += `<line class="chart-zero" x1="0" x2="${iw}" y1="${y}" y2="${y}" ${ZERO_PAINT}/>`;
  }
  const font = num(r.fontSize);
  if (r.y.labels.length > 0) {
    out += `<g class="chart-axis chart-axis-y" font-size="${font}" ${TEXT_PAINT} text-anchor="end">`;
    r.y.labels.forEach((label, i) => {
      if (label[0] === "") return; // y labels are one line
      out += `<text class="chart-tick" x="-8" y="${num(ys[i]!)}" dy="0.32em">${escapeText(label[0]!)}</text>`;
    });
    out += "</g>";
  }
  if (r.x.labels.length > 0) {
    const y = num(r.innerHeight + 8);
    out += `<g class="chart-axis chart-axis-x" font-size="${font}" ${TEXT_PAINT} text-anchor="middle">`;
    r.x.labels.forEach(([line1, line2], i) => {
      if (line1 === "" && !line2) return; // a label of "" lines is no label
      const x = num(r.x.anchors[i]!);
      const second =
        line2 === undefined ? "" : `<tspan x="${x}" dy="1em">${escapeText(line2)}</tspan>`;
      out += `<text class="chart-tick" x="${x}" y="${y}" dy="0.71em">${escapeText(line1!)}${second}</text>`;
    });
    out += "</g>";
  }
  return out;
}
