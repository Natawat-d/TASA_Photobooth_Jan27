// Builds the print form of the manual from docs/manual/README.md, for Chrome's "print to PDF".
//   node build-manual.mjs ../README.md out      →  out/manual.html
// How to turn that into the PDF: see "Rebuilding the manual's PDF" in the README at the top of the repository.
import { marked } from "marked";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";

const [src, outDir] = process.argv.slice(2);
if (!src || !outDir) { console.error("usage: node build-manual.mjs <manual.md> <out-dir>"); process.exit(1); }
const REPO = "https://github.com/Natawat-d/TASA_Photobooth_Jan27/blob/main/";
const md = readFileSync(src, "utf8");
const srcDir = path.dirname(path.resolve(src));
mkdirSync(outDir, { recursive: true });

// GitHub-style heading slugs, so the manual's own "#section" links keep working.
const seen = new Map();
const slug = (text) => {
  const base = text.toLowerCase().replace(/<[^>]+>/g, "").replace(/&[a-z]+;/g, "").replace(/[^\p{L}\p{N}\s-]/gu, "").trim().replace(/\s/g, "-");
  const n = seen.get(base) ?? 0; seen.set(base, n + 1);
  return n ? `${base}-${n}` : base;
};
const esc = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
const toc = [];
const renderer = new marked.Renderer();
renderer.heading = function ({ tokens, depth }) {
  const html = this.parser.parseInline(tokens);
  const id = slug(html);
  if (depth === 2) toc.push({ id, html });
  // "s-" keeps every anchor clear of names the viewer reserves (a heading called "Settings", for one).
  return `<h${depth} id="s-${id}">${html}</h${depth}>\n`;
};
renderer.link = function ({ href, title, tokens }) {
  const text = this.parser.parseInline(tokens);
  let to = href;
  if (href.startsWith("#")) to = `#s-${href.slice(1)}`;
  else if (!/^[a-z]+:/i.test(href)) to = REPO + path.posix.normalize(path.posix.join("docs/manual", href));
  const ext = /^https?:/.test(to) ? ' target="_blank" rel="noopener"' : "";
  return `<a href="${esc(to)}"${title ? ` title="${esc(title)}"` : ""}${ext}>${text}</a>`;
};
renderer.table = function (token) {
  const row = (cells, tag) => `<tr>${cells.map((c) => `<${tag}${c.align ? ` style="text-align:${c.align}"` : ""}>${this.parser.parseInline(c.tokens)}</${tag}>`).join("")}</tr>`;
  return `<div class="table-wrap"><table><thead>${row(token.header, "th")}</thead><tbody>${token.rows.map((r) => row(r, "td")).join("")}</tbody></table></div>\n`;
};
const figure = (file, alt, width) => {
  const phone = width ? Number(width) <= 400 : /(^|\/)s\d\d-|phone/.test(file);
  return `<figure class="${phone ? "shot phone" : "shot desk"}"><img src="${esc(file)}" alt="${esc(alt)}" loading="lazy"><figcaption>${alt}</figcaption></figure>`;
};
renderer.image = ({ href, text }) => figure(href, text ?? "", null);

let body = marked.parse(md, { renderer, gfm: true });
// Raw <img … width="300"> tags from the Markdown become the same figures.
body = body.replace(/<img\s+([^>]*?)\/?>(?!<figcaption>)/g, (m, attrs) => {
  if (m.includes('loading="lazy"')) return m;
  const get = (n) => (attrs.match(new RegExp(`${n}="([^"]*)"`)) ?? [])[1] ?? "";
  return figure(get("src"), get("alt"), get("width"));
});
body = body.replace(/<p>\s*(<figure[\s\S]*?<\/figure>)\s*<\/p>/g, "$1");
// Side-by-side when a paragraph held several phone screenshots.
body = body.replace(/<p>((?:\s*<figure class="shot phone">[\s\S]*?<\/figure>\s*){2,})<\/p>/g, '<div class="shots">$1</div>');
body = body.replace(/<p><strong>Careful:<\/strong>/g, '<p class="careful"><strong>Careful:</strong>');
// The title and the Markdown's own contents list are replaced by the page header and its nav.
const titleMatch = body.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
const title = titleMatch ? titleMatch[1].replace(/<[^>]+>/g, "") : "TASA photo booth manual";
body = body.replace(/<h1[^>]*>[\s\S]*?<\/h1>\n?/, "");
const nav = toc.filter((t) => !/^contents$/i.test(t.html)).map((t) => `<a href="#s-${t.id}">${t.html}</a>`).join("");
body = body.replace(/<h2 id="s-contents">[\s\S]*?(?=<h2 )/, "");

const css = readFileSync(new URL("./manual.css", import.meta.url), "utf8");
// The brand line above already says "TASA Snap Studio": the headline does not repeat it.
const short = title.replace(/^TASA Snap Studio:\s*/i, "");
const headline = short.charAt(0).toUpperCase() + short.slice(1);
const header = `<header class="top"><div class="wrap"><p class="brand">TASA Snap Studio</p><h1>${headline}</h1><p class="lede">For the committee running the graduation photo booth: what a student does, what staff do, and how to set it up.</p></div></header>`;
const main = `${header}<div class="wrap layout"><nav class="toc" aria-label="Sections"><p class="toc-label">Sections</p>${nav}</nav><main class="doc">${body}</main></div>`;
const fonts = `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Poppins:ital,wght@0,400;0,500;0,600;0,700;1,400&family=Sacramento&display=swap">`;
const printBody = main.replace(/src="img\//g, `src="file://${srcDir}/img/`).replace(/ loading="lazy"/g, "");
writeFileSync(path.join(outDir, "manual.html"),
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>${fonts}<style>${css}</style></head><body class="print">${printBody}</body></html>`);
console.log(`built: ${toc.length} sections, ${(body.match(/<figure/g) ?? []).length} figures, title "${title}"`);
