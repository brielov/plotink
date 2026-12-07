/**
 * Def checks for any rendered SVG.
 * - Integrity: every `url(#…)` and `href="#…"` names an id defined in the same SVG, every
 *   def is referenced, and no U+FFFF (an unswapped placeholder) is left.
 * - I10: no def holds a colour: no `currentColor`, `var(`, `stop-color`, hex, rgb/hsl, or a
 *   fill/stroke that is not a def reference. References are removed first, since a content
 *   hash such as `url(#c1a2b3)` looks like a hex colour.
 */
export function checkDefs(svg: string): void {
  if (svg.includes(String.fromCharCode(0xffff))) throw new Error("unswapped def placeholder");
  const defs = /<defs>(.*?)<\/defs>/s.exec(svg)?.[1] ?? "";
  const ids = new Set([...defs.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]!));
  const refs = new Set(
    [...svg.matchAll(/url\(#([^)]+)\)|href="#([^"]+)"/g)].map((m) => (m[1] ?? m[2])!),
  );
  for (const r of refs) if (!ids.has(r)) throw new Error(`url(#${r}) names no def`);
  for (const id of ids) if (!refs.has(id)) throw new Error(`def ${id} is never referenced`);
  const bare = defs.replace(/url\(#[^)]+\)/g, "url()").replace(/ (?:id|href)="[^"]+"/g, "");
  const colour =
    /currentColor|var\(|stop-color|#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|(?:fill|stroke)="(?!url\(\))/i;
  const hit = colour.exec(bare);
  if (hit) throw new Error(`I10: def holds a colour (${hit[0]}): ${defs}`);
}
