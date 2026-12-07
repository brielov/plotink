/**
 * V3: XML well-formedness through saxes, an independent conforming parser. saxes accepts
 * lone surrogates, so `isWellFormed()` covers those.
 */
import { SaxesParser } from "saxes";

export interface ParsedNode {
  readonly name: string;
  readonly attributes: Readonly<Record<string, string>>;
  readonly text: string;
}

/** Parses `xml` strictly and returns its elements in document order, or throws. */
export function parseXml(xml: string): ParsedNode[] {
  if (!xml.isWellFormed()) throw new Error("output contains a lone surrogate");
  const parser = new SaxesParser({ xmlns: true });
  const nodes: { name: string; attributes: Record<string, string>; text: string }[] = [];
  const open: number[] = [];
  let failure: Error | undefined;
  parser.on("error", (e) => {
    failure ??= e;
  });
  parser.on("opentag", (tag) => {
    const attributes: Record<string, string> = {};
    for (const [k, a] of Object.entries(tag.attributes)) attributes[k] = a.value;
    open.push(nodes.length);
    nodes.push({ name: tag.local, attributes, text: "" });
  });
  parser.on("text", (t) => {
    const top = open.at(-1);
    if (top !== undefined) nodes[top]!.text += t;
  });
  parser.on("closetag", () => {
    open.pop();
  });
  parser.write(xml).close();
  if (failure) throw failure;
  return nodes;
}

/** Throws unless `xml` is a well-formed document. */
export function assertWellFormed(xml: string): void {
  parseXml(xml);
}
