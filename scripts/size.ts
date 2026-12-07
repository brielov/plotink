/** Library size: src/index.ts bundled, minified and gzipped. Recorded, not yet enforced. */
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
console.log(
  `size: ${code.byteLength} B minified, ${gzip} B gzip (budget 12288 B gzip, enforced from M4)`,
);
