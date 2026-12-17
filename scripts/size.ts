/** Maximum gzipped size of the minified public entry point, in bytes. */
const CEILING = 19_072;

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
