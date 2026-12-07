/** Writes gallery/index.html: every fixture in a light and a dark panel. */
import { fixtures } from "../gallery/fixtures.ts";

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const panels = fixtures
  .map(([title, render]) => {
    const svg = render() || '<p><em>empty ("")</em></p>';
    return `<section><h2>${escape(title)}</h2><div class="pair"><div class="light">${svg}</div><div class="dark">${svg}</div></div></section>`;
  })
  .join("\n");

// Stub stylesheet until M5 ships the real one: charts are readable without it.
const html = `<!doctype html><meta charset="utf-8"><title>charts-svg gallery</title>
<style>
body { font: 14px system-ui, sans-serif; margin: 2rem; }
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
.light, .dark { padding: 1rem; border-radius: 8px; }
.light { background: #fff; color: #1f2328; }
.dark { background: #0d1117; color: #e6edf3; }
.chart { width: 100%; height: auto; display: block; font-family: system-ui, sans-serif; }
.chart-line { stroke: #0969da; }
.dark .chart-line { stroke: #4493f8; }
</style>
<h1>charts-svg gallery</h1>
${panels}
`;
await Bun.write(`${import.meta.dir}/../gallery/index.html`, html);
console.log(`gallery: ${fixtures.length} fixtures → gallery/index.html`);

// `bun run gallery --serve` also serves the page on localhost (PORT, default 4517).
if (process.argv.includes("--serve")) {
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: Number(process.env.PORT) || 4517,
    fetch: () => new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } }),
  });
  console.log(`gallery: serving on ${server.url.href}`);
}
