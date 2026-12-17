import { fail } from "./errors.ts";
import { scrub } from "./svg/write.ts";

export interface Size {
  width: number;
  height: number;
}

/**
 * A self-contained SVG document: `xmlns`, an intrinsic `width` and `height` from the
 * viewBox (each unless present), and optional caller CSS in a CDATA `<style>` as the root's first child.
 */
export function standalone(svg: string, css: string = ""): string {
  if (typeof svg !== "string") fail("standalone svg must be a string");
  if (typeof css !== "string") fail("standalone css must be a string");
  if (svg === "") return "";
  // The end of the root tag: the first `>` outside a quoted attribute value.
  const tag = /^<svg (?:[^>"']|"[^"]*"|'[^']*')*>/.exec(svg);
  if (!tag) fail("standalone takes an <svg …> string");
  const close = tag[0].length - 1;
  const selfClosing = svg[close - 1] === "/";
  const open = svg.slice(0, selfClosing ? close - 1 : close);
  // The root's attributes, whole: a name inside another attribute's value is not one.
  const attrs = new Map<string, string>();
  for (const [, name, dq, sq] of open.matchAll(/\s([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    attrs.set(name!, dq ?? sq!);
  }
  const box = attrs.get("viewBox");
  if (box === undefined) fail("standalone needs an <svg> with a viewBox");
  const [, , w, h] = box.trim().split(/[\s,]+/);
  if (w === undefined || h === undefined) fail("standalone needs a viewBox of four numbers");
  let head = open;
  if (!attrs.has("xmlns")) head += ' xmlns="http://www.w3.org/2000/svg"';
  if (!attrs.has("width")) head += ` width="${w}"`;
  if (!attrs.has("height")) head += ` height="${h}"`;
  const style =
    css === ""
      ? ""
      : `<style><![CDATA[${scrub(css).replaceAll("]]>", "]]]]><![CDATA[>")}]]></style>`;
  const rest = selfClosing ? "</svg>" : svg.slice(close + 1);
  return `${head}>${style}${rest}`;
}
