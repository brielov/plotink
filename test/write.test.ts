import { describe, expect, test } from "bun:test";

import { escapeAttr, escapeText, num } from "../src/svg/write.ts";
import { LONG_TIMEOUT, budget, rng } from "./oracles/random.ts";
import { assertWellFormed, parseXml } from "./oracles/xml.ts";

describe("V3 oracle rejects malformed XML", () => {
  const cases: Record<string, string> = {
    "bare <": "<svg>a < b</svg>",
    "bare &": "<svg>a & b</svg>",
    "U+0001": "<svg>\u0001</svg>",
    "broken quote": '<svg a="x></svg>',
    "unclosed tag": "<svg><g></svg>",
    "lone high surrogate": "<svg>\uD800</svg>",
  };
  for (const [name, xml] of Object.entries(cases)) {
    test(name, () => expect(() => assertWellFormed(xml)).toThrow());
  }
});

/** Expected text after a round trip: forbidden characters replaced by U+FFFD. */
function expected(s: string): string {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    const high = c >= 0xd800 && c <= 0xdbff;
    const low = c >= 0xdc00 && c <= 0xdfff;
    if (high && i + 1 < s.length) {
      const n = s.charCodeAt(i + 1);
      if (n >= 0xdc00 && n <= 0xdfff) {
        out += s[i]! + s[i + 1]!;
        i++;
        continue;
      }
    }
    const forbidden =
      (c < 0x20 && c !== 0x9 && c !== 0xa && c !== 0xd) ||
      high ||
      low ||
      c === 0xfffe ||
      c === 0xffff;
    out += forbidden ? String.fromCharCode(0xfffd) : s[i]!;
  }
  return out;
}

const ALPHABET = [
  "a",
  "&",
  "<",
  ">",
  '"',
  "'",
  "\t",
  "\n",
  "\r",
  "\r\n",
  "\u0000",
  "\u0001",
  "\u001f",
  "\u000b",
  "\u000c",
  String.fromCharCode(0xd800),
  String.fromCharCode(0xdc00),
  String.fromCodePoint(0x1f600),
  String.fromCharCode(0xfffe),
  String.fromCharCode(0xffff),
  "]]>",
  " ",
  "é",
  String.fromCharCode(0x2028),
];

function randomString(r: () => number): string {
  let s = "";
  const n = Math.floor(r() * 12);
  for (let i = 0; i < n; i++) s += ALPHABET[Math.floor(r() * ALPHABET.length)]!;
  return s;
}

test(
  "escaped text and attributes round-trip through an XML parser",
  () => {
    const r = rng(0xe5c);
    const cases = budget(2_000, 200_000);
    for (let c = 0; c < cases; c++) {
      const s = randomString(r);
      const [node] = parseXml(`<t a="${escapeAttr(s)}">${escapeText(s)}</t>`);
      const want = expected(s);
      if (node!.text !== want || node!.attributes.a !== want) {
        throw new Error(`case ${c}: ${JSON.stringify(s)} → ${JSON.stringify(node)}`);
      }
    }
    expect(true).toBe(true);
  },
  LONG_TIMEOUT,
);

describe("num", () => {
  test("rounds to two decimals and writes -0 as 0", () => {
    expect(num(1.005)).toBe(String(Math.round(1.005 * 100) / 100));
    expect(num(12.3456)).toBe("12.35");
    expect(num(-0.001)).toBe("0");
    expect(num(-0)).toBe("0");
    expect(num(100)).toBe("100");
    expect(num(-3.5)).toBe("-3.5");
  });
  test("throws on non-finite coordinates, which are bugs", () => {
    expect(() => num(Number.NaN)).toThrow();
    expect(() => num(Infinity)).toThrow();
  });
});
