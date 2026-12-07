/**
 * SVG text output: escaping and coordinate formatting. Everything that reaches the
 * document from user input passes through `escapeText` or `escapeAttr`.
 */

/**
 * Characters XML 1.0 forbids: C0 controls other than tab, LF and CR; lone surrogates;
 * U+FFFE and U+FFFF. They become U+FFFD, so the output always parses.
 */
// Built from a string with escaped backslashes: the formatter rewrites `\u` escapes in
// regex and string literals as raw characters, and raw U+FFFE/U+FFFF must not be in source.
const FORBIDDEN = new RegExp(
  "[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\uFFFE\\uFFFF]" +
    "|[\\uD800-\\uDBFF](?![\\uDC00-\\uDFFF])|(?<![\\uD800-\\uDBFF])[\\uDC00-\\uDFFF]",
  "g",
);
const REPLACEMENT = String.fromCharCode(0xfffd);

const TEXT = /[&<>\r]/g;
const ATTR = /[&<>"\t\n\r]/g;

const ENTITY: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "\t": "&#9;",
  "\n": "&#10;",
  "\r": "&#13;",
};

function entity(c: string): string {
  return ENTITY[c]!;
}

/** Escapes character data. CR is written as a reference so a parser keeps it. */
export function escapeText(value: string): string {
  return value.replace(FORBIDDEN, REPLACEMENT).replace(TEXT, entity);
}

/**
 * Escapes a double-quoted attribute value. Tab, LF and CR are written as references,
 * because a parser normalizes the literal characters to spaces.
 */
export function escapeAttr(value: string): string {
  return value.replace(FORBIDDEN, REPLACEMENT).replace(ATTR, entity);
}

/**
 * A coordinate rounded to two decimals (`String(-0)` is already `"0"`). Callers pass only
 * defined coordinates (`defined` in the engine); anything else is a bug.
 */
export function num(v: number): string {
  const r = Math.round(v * 100) / 100;
  if (!Number.isFinite(r))
    throw new Error(`charts-svg: internal error, non-finite coordinate ${v}`);
  return String(r);
}
