/**
 * Output with `<desc>` removed and def ids made canonical (`id="ID-n"`, `url(#ID-n)`): what
 * stays fixed when only the default description changes (the id hash covers `<desc>`).
 */
export function withoutDesc(svg: string): string {
  return svg
    .replace(/<desc>[^<]*<\/desc>/g, "")
    .replace(/(id="|url\(#)[A-Za-z][\w-]*?-(\d+)/g, "$1ID-$2");
}
