export { plot } from "./plot.ts";
export { line } from "./marks/line.ts";
export { lineY } from "./marks/line-y.ts";
export { areaY } from "./marks/area.ts";
export { barY } from "./marks/bar.ts";
export { dot } from "./marks/dot.ts";
export { ruleX, ruleY } from "./marks/rule.ts";
export { sans, mono } from "./engine/metrics.ts";

export type { PlotOptions, ScaleOptions, Formatters } from "./plot/resolve.ts";
export type { Mark, StrokeStyle, FillStyle } from "./marks/mark.ts";
export type { AreaOptions } from "./marks/area.ts";
export type { BarOptions } from "./marks/bar.ts";
export type { DotOptions } from "./marks/dot.ts";
export type { RuleOptions } from "./marks/rule.ts";
export type { Curve } from "./engine/curve.ts";
export type { Channel } from "./marks/channel.ts";
export type { LineOptions, LineStyle } from "./marks/line.ts";
export type { FontMetrics } from "./engine/metrics.ts";
