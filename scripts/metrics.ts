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

const USAGE = `usage: bun scripts/metrics.ts [--packed] (--helvetica | <font-file>)…

Prints a width table for plot's font.metrics option:
  { widths: new Float32Array([...224 widths in em...]), fallback: <em> }
Paste it into your code: plot({ ..., font: { metrics: <table> } }).

  --helvetica   the Core-14 Helvetica metrics (Arial, Liberation Sans)
  <font-file>   a .ttf/.otf/.woff font
  several       the per-glyph maximum, safe for whichever of them the browser uses
  --packed      the compact string form the library's own sans is stored in (internal)`;

function exit(message: string): never {
  console.error(message);
  process.exit(1);
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    console.log(USAGE);
    process.exit(0);
  }
  if (args.length === 0) exit(USAGE);
  const packedOnly = args[0] === "--packed";
  const sources = packedOnly ? args.slice(1) : args;
  for (const a of sources) {
    if (a.startsWith("-") && a !== "--helvetica") exit(`metrics: unknown option ${a}\n\n${USAGE}`);
    if (a === "--helvetica") continue;
    const stat = await Bun.file(a)
      .stat()
      .catch(() => undefined);
    if (!stat) exit(`metrics: no such font file: ${a}`);
    if (!stat.isFile()) exit(`metrics: not a font file: ${a}`);
  }
  if (sources.length === 0) exit(USAGE);
  let table: Awaited<ReturnType<typeof generate>>;
  try {
    table = await generate(...sources);
  } catch (e) {
    exit(`metrics: cannot read the font (${e instanceof Error ? e.message : String(e)})`);
  }
  const { packed, fallback, widths } = table;
  // Two base-36 digits per entry hold at most 1.295 em; a wider glyph would shift every
  // later entry of the packed string.
  const wide = widths.findIndex((w) => w > 1.295);
  if (packedOnly && wide >= 0) exit(`metrics: code point ${wide + 32} is wider than 1.295 em`);
  console.log(
    packedOnly
      ? JSON.stringify({ widths: packed, fallback })
      : `{ widths: new Float32Array(${JSON.stringify(widths)}), fallback: ${fallback} }`,
  );
}
