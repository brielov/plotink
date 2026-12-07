import { expect, test } from "bun:test";

import * as lib from "../src/index.ts";

test("the package entry loads", () => {
  expect(typeof lib).toBe("object");
});
