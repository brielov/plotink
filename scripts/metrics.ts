/**
 * Prints a FontMetrics width table for code points 32–255, in the packed form
 * src/engine/metrics.ts reads: two base-36 digits per code point, in thousandths of an em.
 *
 *   bun scripts/metrics.ts --helvetica      Core-14 Helvetica AFM (Arial's metrics)
 *   bun scripts/metrics.ts <font-file>      any font fontkit can open
 *   bun scripts/metrics.ts a b …            the per-glyph maximum over several sources
 *   bun scripts/metrics.ts --packed …       the packed form `sans` is checked in as
 *
 * The default output is a `FontMetrics` value (`font.metrics`).
 *
 * `sans` is `--helvetica /usr/share/fonts/noto/NotoSans-Regular.ttf` (M2 V8 spike:
 * Helvetica alone underestimated Noto Sans, a common system-ui, by up to 12%).
 *
 * Digits are set to the widest digit, as tabular figures render. Code points without a
 * glyph (and the C1 controls 127–159) get the fallback: max(minus sign, mean of a–z).
 */
import { Encodings, Font, FontNames } from "@pdf-lib/standard-fonts";

type Advance = (cp: number) => number | undefined;

function helvetica(): Advance {
  const font = Font.load(FontNames.Helvetica);
  const enc = Encodings.WinAnsi;
  return (cp) => {
    if (cp >= 127 && cp < 160) return undefined;
    try {
      return Number(font.getWidthOfGlyph(enc.encodeUnicodeCodePoint(cp).name)) / 1000;
    } catch {
      return undefined;
    }
  };
}

async function fontFile(path: string): Promise<Advance> {
  const fontkit = await import("fontkit");
  const font = fontkit.openSync(path) as unknown as {
    unitsPerEm: number;
    hasGlyphForCodePoint(cp: number): boolean;
    glyphForCodePoint(cp: number): { advanceWidth: number };
  };
  return (cp) =>
    cp >= 127 && cp < 160
      ? undefined
      : font.hasGlyphForCodePoint(cp)
        ? font.glyphForCodePoint(cp).advanceWidth / font.unitsPerEm
        : undefined;
}

async function source(name: string): Promise<Advance> {
  return name === "--helvetica" ? helvetica() : fontFile(name);
}

export async function generate(
  ...sources: string[]
): Promise<{ packed: string; fallback: number; widths: number[] }> {
  const all = await Promise.all(sources.map(source));
  const advance: Advance = (cp) => {
    const ws = all.map((a) => a(cp)).filter((w) => w !== undefined);
    return ws.length === 0 ? undefined : Math.max(...ws);
  };
  const az = Array.from({ length: 26 }, (_, i) => advance(97 + i) ?? 0);
  // The Core-14 AFM has no U+2212 under WinAnsi; its `minus` glyph is 584 units.
  const minus = Math.max(advance(0x2212) ?? 0, sources.includes("--helvetica") ? 0.584 : 0);
  const fallback = Math.ceil(Math.max(minus, az.reduce((a, b) => a + b, 0) / 26) * 1000) / 1000;
  const digit = Math.max(...Array.from({ length: 10 }, (_, i) => advance(48 + i) ?? 0));
  const widths: number[] = [];
  for (let cp = 32; cp < 256; cp++) {
    const w = cp >= 48 && cp <= 57 ? digit : (advance(cp) ?? fallback);
    widths.push(Math.round(w * 1000));
  }
  const packed = widths.map((w) => w.toString(36).padStart(2, "0")).join("");
  return { packed, fallback, widths: widths.map((w) => w / 1000) };
}

if (import.meta.main) {
  const sources = process.argv.slice(2);
  if (sources.length === 0) {
    console.error("usage: bun scripts/metrics.ts [--packed] (--helvetica | <font-file>)…");
    process.exit(1);
  }
  const packedOnly = sources[0] === "--packed";
  const { packed, fallback, widths } = await generate(...(packedOnly ? sources.slice(1) : sources));
  // Two base-36 digits per entry hold at most 1.295 em; a wider glyph would shift every
  // later entry of the packed string.
  const wide = widths.findIndex((w) => w > 1.295);
  if (packedOnly && wide >= 0)
    throw new RangeError(`code point ${wide + 32} is wider than 1.295 em`);
  // The default output is a FontMetrics value to paste into a site's code; --packed is the
  // compact form the library's own `sans` is checked in as.
  console.log(
    packedOnly
      ? JSON.stringify({ widths: packed, fallback })
      : `{ widths: new Float32Array(${JSON.stringify(widths)}), fallback: ${fallback} }`,
  );
}
