import { stylesheet } from "../gallery/figure.ts";
/**
 * Writes the gallery (M5 V7), styled only by the gallery’s `stylesheet`:
 * - gallery/index.html: the scenarios and every fixture, each in a light and a dark panel.
 *   Dark panels use the stylesheet's own dark tokens, rewritten from its
 *   `prefers-color-scheme` block to a `.dark` scope, so no browser setting is assumed.
 * - gallery/scheme.html: the scenarios with the stylesheet unmodified, to view under the
 *   browser's (or an emulated) colour scheme.
 * - gallery/embed.svg: scenario 5's standalone file.
 */
import { fixtures } from "../gallery/fixtures.ts";
import { embed, sections } from "../gallery/scenarios.ts";

// The stylesheet's dark block, `@media (prefers-color-scheme: dark){:where(:root){…}…}`, is
// its last rule; the gallery replaces it with the same tokens on `.dark`.
const MEDIA = "@media (prefers-color-scheme: dark){";
const at = stylesheet.lastIndexOf(MEDIA);
// Exactly the token block and the standalone root colour, or the rewrite would drop rules.
const DARK = /^:where\(:root\)\{([^}]*)\}\.chart:root\{[^}]*\}\}$/.exec(
  stylesheet.slice(at + MEDIA.length),
);
if (at < 0 || !DARK) throw new Error("gallery: the stylesheet's dark block changed shape");
const scoped = `${stylesheet.slice(0, at)}.dark{${DARK[1]}}`;

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

// Scenario 2's series colours, light and dark: both pages use these.
const SERIES_LIGHT = "--usd:#0969da;--eur:#8250df;--brl:#1a7f37;--ars:#bc4c00";
const SERIES_DARK = "--usd:#4493f8;--eur:#ab7df8;--brl:#3fb950;--ars:#f0883e";

// Page tokens for scenario 2, and layout only: no chart styling beyond `stylesheet`.
const PAGE = `
body { font: 14px system-ui, sans-serif; margin: 2rem; }
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
.pair.stack { grid-template-columns: 1fr; }
.light, .dark { padding: 1rem; border-radius: 8px; overflow: hidden; }
.light { background: #ffffff; color: #1f2328; ${SERIES_LIGHT}; }
.dark { background: #121212; color: #e6edf3; ${SERIES_DARK}; }
.frame { margin-bottom: 1rem; outline: 1px dashed #8888; }
.grid3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1rem; }
.pair-r3 { display: grid; grid-template-columns: 3fr 1fr; gap: 1rem; }
.key { display: flex; gap: 1rem; list-style: none; padding: 0; }
.light .key span { color: #1f2328; }
.dark .key span { color: #e6edf3; }
.rows th { text-align: left; font-weight: normal; padding-right: 1rem; }
.rows .cell { width: 120px; height: 32px; padding: 4px 0; }
.rows .cell.wide { width: 240px; }
`;

const page = (title: string, css: string, body: string) =>
  `<!doctype html><meta charset="utf-8"><title>${title}</title>
<style>${css}${PAGE}</style>
<h1>${title}</h1>
${body}
`;

const pair = (light: string, dark: string, stack?: true) =>
  `<div class="pair${stack ? " stack" : ""}"><div class="light">${light}</div><div class="dark">${dark}</div></div>`;

const scenarios = sections();
const scenarioPanels = scenarios
  .map(
    (s) =>
      `<section><h2>${escape(s.title)}</h2>${pair(s.html("l"), s.html("d"), s.stack)}</section>`,
  )
  .join("\n");

const fixturePanels = fixtures
  .map(([title, render]) => {
    const out = render();
    // Shown at design size (the viewBox width), so label fit is judged as rendered.
    const width = /viewBox="0 0 (\d+(?:\.\d+)?)/.exec(out)?.[1];
    const svg = !out
      ? '<p><em>empty ("")</em></p>'
      : width && out.startsWith("<svg")
        ? `<div style="max-width:${width}px">${out}</div>`
        : out;
    return `<section><h2>${escape(title)}</h2>${pair(svg, svg)}</section>`;
  })
  .join("\n");

const index = page(
  "plotink gallery",
  scoped,
  `<p>Styled only by <code>stylesheet</code>; dark panels use its dark tokens. <a href="scheme.html">Unmodified stylesheet under the browser's colour scheme</a>.</p>
${scenarioPanels}
<h1>Fixtures</h1>
${fixturePanels}`,
);
const scheme = page(
  "plotink: stylesheet under the browser's colour scheme",
  `${stylesheet}:root{${SERIES_LIGHT}}` +
    "@media (prefers-color-scheme: dark){body{background:#121212;color:#e6edf3}" +
    `:root{${SERIES_DARK}}}`,
  scenarios.map((s) => `<section><h2>${escape(s.title)}</h2>${s.html("s")}</section>`).join("\n"),
);
const svg = embed();

const dir = `${import.meta.dir}/../gallery`;
await Bun.write(`${dir}/index.html`, index);
await Bun.write(`${dir}/scheme.html`, scheme);
await Bun.write(`${dir}/embed.svg`, svg);
console.log(
  `gallery: ${scenarios.length} scenario sections, ${fixtures.length} fixtures → gallery/index.html, scheme.html, embed.svg`,
);

// `bun run gallery --serve` also serves the pages on localhost (PORT, default 4517).
if (process.argv.includes("--serve")) {
  const port = process.env.PORT === undefined ? 4517 : Number(process.env.PORT);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error(`gallery: PORT must be a port number, got "${process.env.PORT}"`);
    process.exit(1);
  }
  const html = { "content-type": "text/html; charset=utf-8" };
  try {
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port,
      routes: {
        "/": new Response(index, { headers: html }),
        "/index.html": new Response(index, { headers: html }),
        "/scheme.html": new Response(scheme, { headers: html }),
        "/embed.svg": new Response(svg, { headers: { "content-type": "image/svg+xml" } }),
      },
      fetch: () => new Response("not found", { status: 404 }),
    });
    console.log(`gallery: serving on ${server.url.href}`);
  } catch {
    console.error(`gallery: cannot listen on port ${port} (in use?); set PORT to another one`);
    process.exit(1);
  }
}
