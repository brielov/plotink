// Token defaults (light / dark), against #ffffff and #121212: --chart-text ≥ 4.5:1,
// --chart-zero and the standalone colour ≥ 3:1, --chart-grid decorative.
const LIGHT =
  "--chart-text:#57606a;--chart-grid:#d0d7de;--chart-zero:#848d97;--chart-surface:#ffffff";
const DARK =
  "--chart-text:#9198a1;--chart-grid:#30363d;--chart-zero:#6e7681;--chart-surface:#121212";

/**
 * Gallery theme. Token defaults sit at zero specificity on `:root`, so page tokens
 * on any ancestor win. `--chart-color` has no page default: unset, `color` inherits, so
 * charts keep their container's colour; only a standalone root gets one. Tokens are final
 * colours: the rules applying them reset the markup's opacities.
 */
export const stylesheet: string =
  ".chart:not(:root){width:100%;height:auto;display:block}" +
  ".chart{color:var(--chart-color)}" +
  ".chart:root{color:var(--chart-color,#0969da)}" +
  ".chart-stretch:not(:root){height:100%}" +
  ".chart-axis{fill:var(--chart-text);fill-opacity:1}" +
  ".chart-tick{font-family:var(--chart-font,system-ui,sans-serif);font-variant-numeric:tabular-nums}" +
  ".chart-grid{stroke:var(--chart-grid);stroke-opacity:1}" +
  ".chart-zero{stroke:var(--chart-zero);stroke-opacity:1}" +
  ".chart-dot-core{fill:var(--chart-surface)}" +
  `:where(:root){${LIGHT}}` +
  `@media (prefers-color-scheme: dark){:where(:root){${DARK}}.chart:root{color:var(--chart-color,#4493f8)}}`;
