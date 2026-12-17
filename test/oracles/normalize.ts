/**
 * Output with `<desc>` removed and def ids made canonical (`id="ID-n"`, `url(#ID-n)`): what
 * stays fixed when only the default description changes (the id hash covers `<desc>`).
 * Both historical snapshots predate the glow centre class. Translate only that exact
 * attribute pair back to its original paint. The dot tests check the live markup.
 */
export function withoutDesc(svg: string): string {
  return svg
    .replaceAll('class="chart-dot-core" fill="none"', 'fill="var(--chart-surface)"')
    .replace(/<desc>[^<]*<\/desc>/g, "")
    .replace(/(id="|url\(#)[A-Za-z][\w-]*?-(\d+)/g, "$1ID-$2");
}
