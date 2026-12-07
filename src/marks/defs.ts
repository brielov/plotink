/**
 * The context-free defs behind `fade` and `glow` (architecture §Output SVG, Defs): alpha
 * masks over gradients driven by `stop-opacity` only, in objectBoundingBox units, with no
 * colour, `currentColor` or `var()`, so marks painted by each row's own colour can share
 * them. A def that references another is registered after it.
 */

import type { RenderContext } from "./mark.ts";

const STOPS = (from: number) =>
  `<stop offset="0" stop-opacity="${from}"/><stop offset="1" stop-opacity="0"/>`;

/** The vertical fade (opaque at the top, clear at the bottom); returns `url(#…)`. */
export function fadeMask(ctx: RenderContext): string {
  const gradient = ctx.def("linearGradient", { x1: 0, y1: 0, x2: 0, y2: 1 }, STOPS(1));
  return mask(ctx, gradient);
}

/** The radial glow halo (D-M3-5: 0.5 at the centre to 0 at the edge); returns `url(#…)`. */
export function glowMask(ctx: RenderContext): string {
  const gradient = ctx.def("radialGradient", {}, STOPS(0.5));
  return mask(ctx, gradient);
}

function mask(ctx: RenderContext, gradient: string): string {
  const id = ctx.def(
    "mask",
    { "mask-type": "alpha", maskContentUnits: "objectBoundingBox" },
    `<rect width="1" height="1" fill="url(#${gradient})"/>`,
  );
  return `url(#${id})`;
}
