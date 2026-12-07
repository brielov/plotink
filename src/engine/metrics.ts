/**
 * Text measurement without a font engine: per-character advance widths in em, for code
 * points 32–255, plus a fallback for everything else.
 *
 * The tables here are provisional (M1). Milestone 2 replaces them with tables generated
 * from real fonts.
 */

export interface FontMetrics {
  /** Advance widths in em for code points 32..255 (index = code point − 32). */
  readonly widths: Float32Array;
  /** Advance width in em for any other code point. */
  readonly fallback: number;
}

function table(fill: number, entries: Readonly<Record<string, number>>): Float32Array {
  const widths = new Float32Array(224).fill(fill);
  for (const [chars, width] of Object.entries(entries)) {
    for (const c of chars) widths[c.charCodeAt(0) - 32] = width;
  }
  return widths;
}

/** Provisional proportional sans metrics, close to Arial for digits and punctuation. */
export const sans: FontMetrics = {
  widths: table(0.6, {
    "0123456789": 0.556,
    [`., ${String.fromCharCode(0xa0)}`]: 0.278,
    "-": 0.333,
  }),
  fallback: 0.6,
};

/** Monospace metrics: every character is 0.6 em. */
export const mono: FontMetrics = { widths: new Float32Array(224).fill(0.6), fallback: 0.6 };

/** Width in pixels of `text` set at `size` pixels. */
export function measure(text: string, size: number, metrics: FontMetrics): number {
  let em = 0;
  for (const c of text) {
    const i = c.codePointAt(0)! - 32;
    em += i >= 0 && i < 224 ? metrics.widths[i]! : metrics.fallback;
  }
  return em * size;
}
