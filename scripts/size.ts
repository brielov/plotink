/**
 * Library size (I11): src/index.ts bundled, minified and gzipped. Exits 1 above CEILING.
 * The ceiling is the brief's 12,288 B unless behaviour-preserving work cannot reach it;
 * then it is the measured size rounded up to the next 64 B (D-M4-5), so the gate stops
 * any growth, and the perf log records why.
 */
// M4: 14,510 B after thinning; behaviour-preserving work could not reach 12,288 (perf log).
const CEILING = 14_528;

const result = await Bun.build({
  entrypoints: [`${import.meta.dir}/../src/index.ts`],
  minify: true,
});
if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}
const code = await result.outputs[0]!.arrayBuffer();
const gzip = Bun.gzipSync(new Uint8Array(code)).byteLength;
console.log(`size: ${code.byteLength} B minified, ${gzip} B gzip (ceiling ${CEILING} B gzip)`);
if (gzip > CEILING) {
  console.error(`size: ${gzip} B gzip exceeds the ${CEILING} B ceiling`);
  process.exit(1);
}
