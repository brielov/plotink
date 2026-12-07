/** Content hashes for def ids and scoped figure classes. */

/** FNV-1a 32-bit over UTF-16 code units, in base 36. */
export function fnv1a(...parts: string[]): string {
  // Hashing the parts in turn equals hashing their concatenation, without copying the SVG.
  let h = 0x811c9dc5;
  for (const text of parts) {
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
  }
  return (h >>> 0).toString(36);
}
