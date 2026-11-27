/**
 * "Rebuild same" mode: turns the HTML of a website the USER OWNS into a faithful, ordered outline
 * (every heading, paragraph, button, link, image address and form field in page order) plus the
 * theme colours and fonts. The AI is told to rebuild exactly that, word for word.
 * Pure functions, no network. The normal inspiration brief lives in siteBrief.ts.
 */
import { analyzeHtml } from "./siteBrief";

export const COPY_MARK = "EXACT COPY OF WEBSITE";

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", copy: "©" };

function decode(s: string): string {
  return s
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, g: string) => {
      if (g[0] === "#") {
        const n = g[1].toLowerCase() === "x" ? parseInt(g.slice(2), 16) : parseInt(g.slice(1), 10);
        return Number.isFinite(n) && n > 0 && n < 0x10ffff ? String.fromCodePoint(n) : " ";
      }
      return ENT[g.toLowerCase()] ?? m;
    })
    .replace(/\s+/g, " ")
    .trim();
}

function attr(tag: string, name: string): string {
  const m = tag.match(new RegExp(`[\\s"']${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return m ? decode(m[1] ?? m[2] ?? m[3] ?? "") : "";
}

function cut(s: string, n: number): string {
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}

function abs(href: string, base: URL): string | null {
  const h = href.trim();
  if (!h || h.startsWith("data:") || h.startsWith("javascript:") || h === "#") return null;
  try {
    return new URL(h, base).toString();
  } catch {
    return null;
  }
}

/** The best picture address of an <img>: lazy-load attributes first, then the biggest srcset entry. */
function imgSrc(tag: string, base: URL): string | null {
  for (const name of ["data-src", "data-lazy-src", "data-original", "data-lazy"]) {
    const v = abs(attr(tag, name), base);
    if (v) return v;
  }
  const set = attr(tag, "data-srcset") || attr(tag, "srcset");
  if (set) {
    const best = set
      .split(",")
      .map((p) => p.trim().split(/\s+/))
      .filter((p) => p[0] && !p[0].startsWith("data:"))
      .map((p) => ({ url: p[0], w: parseInt(p[1] ?? "0", 10) || 0 }))
      .sort((a, b) => b.w - a.w)[0];
    if (best) {
      const v = abs(best.url, base);
      if (v) return v;
    }
  }
  return abs(attr(tag, "src"), base);
}

const SKIP_IMG = /\/tr\?id=|pixel|spacer|1x1|blank\.(gif|png)|gravatar\.com\/avatar\/?$/i;
const BLOCK = new Set(["p", "div", "section", "li", "ul", "ol", "header", "footer", "nav", "main", "article", "aside", "form", "label", "blockquote", "figure", "figcaption", "tr", "td", "th", "table", "br", "hr", "dt", "dd", "address", "details", "summary"]);
const SECTION_TAG = new Set(["header", "nav", "main", "section", "footer", "aside"]);
const SECTION_CLASS = /\b(e-parent|elementor-top-section|et_pb_section|vc_row|wpb_row|wp-block-cover|wp-block-group)\b/;

type Link = { text: string; url: string };

export type Outline = { lines: string[]; links: Link[]; truncated: boolean };

/** Walks the page in order and writes one short line per piece of content. */
export function outlinePage(html: string, pageUrl: string, maxChars = 12000): Outline {
  const base = new URL(pageUrl);
  const body = (html.match(/<body\b[\s\S]*<\/body>/i)?.[0] ?? html)
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|template|select)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, " ");

  const lines: string[] = [];
  const links: Link[] = [];
  let used = 0;
  let truncated = false;
  const recent: string[] = [];

  const push = (line: string) => {
    if (truncated) return;
    const l = line.trim();
    if (!l) return;
    // Menus are often written twice (desktop + mobile): skip exact repeats seen a moment ago.
    if (recent.includes(l)) return;
    recent.push(l);
    if (recent.length > 40) recent.shift();
    if (used + l.length + 1 > maxChars) {
      truncated = true;
      return;
    }
    lines.push(l);
    used += l.length + 1;
  };

  let buf = "";
  let heading = 0;
  let linkText: string | null = null;
  let linkHref = "";
  let linkHead = 0;
  let inListItem = 0;

  const flush = () => {
    const t = decode(buf);
    buf = "";
    if (!t) return;
    const cleaned = t.length > 500 ? cut(t, 500) : t;
    if (heading) push(`h${heading}: ${cleaned}`);
    else if (inListItem > 0) push(`- ${cleaned}`);
    else push(`text: ${cleaned}`);
  };

  const re = /<(\/?)([a-z][a-z0-9-]*)\b([^>]*)>|([^<]+)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) {
    if (m[4] !== undefined) {
      if (linkText !== null) linkText += m[4];
      else buf += m[4];
      continue;
    }
    const closing = m[1] === "/";
    const tag = m[2].toLowerCase();
    const rest = m[3] ?? "";

    if (/^h[1-6]$/.test(tag)) {
      if (linkText !== null) {
        if (!closing) linkHead = Number(tag[1]);
        continue;
      }
      flush();
      heading = closing ? 0 : Number(tag[1]);
      continue;
    }

    if (tag === "a") {
      if (!closing) {
        flush();
        linkText = "";
        linkHead = 0;
        linkHref = attr(rest, "href");
      } else if (linkText !== null) {
        const text = decode(linkText);
        const url = abs(linkHref, base);
        linkText = null;
        if (text) {
          if (linkHead && url) {
            if (url) links.push({ text, url });
            push(`h${linkHead}: ${cut(text, 300)} (link -> ${url})`);
          } else if (text.length > 80) {
            buf += text;
            flush();
          } else if (url) {
            links.push({ text, url });
            push(`link: "${text}" -> ${url}`);
          } else {
            push(heading ? `h${heading}: ${text}` : `text: ${text}`);
          }
        }
      }
      continue;
    }

    if (tag === "button") {
      if (!closing) flush();
      else {
        const t = decode(buf);
        buf = "";
        if (t) push(`button: "${cut(t, 60)}"`);
      }
      continue;
    }

    if (closing) {
      if (BLOCK.has(tag)) flush();
      if (tag === "li") inListItem = Math.max(0, inListItem - 1);
      continue;
    }

    if (tag === "img") {
      const src = imgSrc(rest, base);
      const w = parseInt(attr(rest, "width"), 10);
      const h = parseInt(attr(rest, "height"), 10);
      const tiny = (Number.isFinite(w) && w <= 2) || (Number.isFinite(h) && h <= 2);
      if (src && !tiny && !SKIP_IMG.test(src)) {
        if (linkText === null) flush();
        const alt = cut(attr(rest, "alt"), 80);
        const size = Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0 ? ` ${w}x${h}` : "";
        push(`image: ${src}${size}${alt ? ` alt="${alt}"` : ""}`);
      }
      continue;
    }
    if (tag === "video" || tag === "source") {
      const src = abs(attr(rest, "src"), base);
      if (src && /\.(mp4|webm|ogg)(\?|$)/i.test(src) && tag === "video") push(`video file: ${src}`);
      continue;
    }
    if (tag === "iframe") {
      const src = abs(attr(rest, "src") || attr(rest, "data-src") || attr(rest, "data-lazy-src"), base);
      if (src) {
        flush();
        push(/youtube|youtu\.be|vimeo/i.test(src) ? `video embed: ${src}` : `embed: ${src}`);
      }
      continue;
    }
    if (tag === "input" || tag === "textarea") {
      const type = attr(rest, "type").toLowerCase() || "text";
      if (!/^(hidden|submit|button|image|checkbox|radio)$/.test(type)) {
        const label = attr(rest, "placeholder") || attr(rest, "aria-label") || attr(rest, "name");
        push(`form field: ${type}${label ? ` "${cut(label, 40)}"` : ""}`);
      } else if (type === "submit") {
        const v = attr(rest, "value");
        if (v) push(`button: "${cut(v, 40)}"`);
      }
      continue;
    }
    if (tag === "form") {
      flush();
      push("form:");
      continue;
    }
    if (tag === "li") inListItem++;

    // Background pictures written directly on the element.
    const style = attr(rest, "style");
    const bg = style.match(/url\(\s*['"]?([^'")]+)['"]?\s*\)/i)?.[1] ?? attr(rest, "data-bg") ?? "";
    if (bg) {
      const u = abs(bg, base);
      if (u && !SKIP_IMG.test(u)) {
        flush();
        push(`background image: ${u}`);
      }
    }

    const cls = attr(rest, "class");
    if (SECTION_TAG.has(tag) || (tag === "div" && SECTION_CLASS.test(cls))) {
      flush();
      const id = attr(rest, "id");
      const label = tag === "div" ? (cls.match(SECTION_CLASS)?.[1] ?? "block") : tag;
      push(`== ${label.toUpperCase()}${id ? ` #${cut(id, 30)}` : ""} ==`);
      continue;
    }
    if (BLOCK.has(tag)) flush();
  }
  flush();
  return { lines, links, truncated };
}

/** Colours and fonts from theme variables (Elementor and most WordPress themes) in the CSS. */
export function themeVars(css: string): { colors: string[]; fonts: string[] } {
  const colors: string[] = [];
  for (const m of css.matchAll(/--(?:e-global-color|wp--preset--color|color)-([a-z0-9-]{1,24})\s*:\s*(#[0-9a-f]{3,8}|rgba?\([^)]{5,30}\))/gi)) {
    const item = `${m[1]} ${m[2].toLowerCase()}`;
    if (!colors.includes(item)) colors.push(item);
    if (colors.length >= 8) break;
  }
  const fonts: string[] = [];
  for (const m of css.matchAll(/--e-global-typography-([a-z0-9-]+?)-font-family\s*:\s*["']?([^;"'}]+)/gi)) {
    const item = `${m[1]}: ${m[2].trim()}`;
    if (!fonts.includes(item)) fonts.push(item);
    if (fonts.length >= 4) break;
  }
  return { colors, fonts };
}

/** Picture addresses written in stylesheets (hero banners and so on), in file order. */
export function cssBackgrounds(css: string, base: URL, max = 8): string[] {
  const out: string[] = [];
  for (const m of css.matchAll(/background(?:-image)?\s*:[^;}]*url\(\s*['"]?([^'")]+)['"]?\s*\)/gi)) {
    if (/\.(jpe?g|png|webp|avif|gif)(\?|$)/i.test(m[1])) {
      const u = abs(m[1], base);
      if (u && !out.includes(u)) out.push(u);
    }
    if (out.length >= max) break;
  }
  return out;
}

/** True when the user asks for the SAME website (their own), not just inspiration. */
export function wantsExactCopy(text: string): boolean {
  const t = text.toLowerCase();
  return /\b(same to same|same[- ]to[- ]same|exact(ly)?|identical|clone|replica|replicate|duplicate|rebuild|re-?create|copy|bilkul|bilkul wais?a|wais?a hi|jaisa hi|same website|same site|no change|koi change nahi|koyi bi change nahi|rebuild same)\b/.test(t) || /\bsame\b/.test(t) && /https?:\/\//.test(t);
}

/** The hidden message part that is sent to the AI together with the request. */
export function buildCopyBrief(html: string, pageUrl: string, css = "", maxChars = 12000, existing = false): string {
  const base = new URL(pageUrl);
  const host = base.hostname.replace(/^www\./, "");
  const info = analyzeHtml(html, host, css);
  const out = outlinePage(html, pageUrl, maxChars);
  const theme = themeVars(css);
  const bgs = cssBackgrounds(css, base);
  const htmlTag = html.match(/<html\b[^>]*>/i)?.[0] ?? "";
  const lang = attr(htmlTag, "lang");
  const dir = attr(htmlTag, "dir");

  const pages = new Map<string, string>();
  for (const l of out.links) {
    try {
      const u = new URL(l.url);
      if (u.hostname.replace(/^www\./, "") !== host) continue;
      if (u.pathname === "/" || u.pathname === base.pathname || /\.(jpe?g|png|pdf|zip|webp|svg)$/i.test(u.pathname)) continue;
      if (!pages.has(u.origin + u.pathname)) pages.set(u.origin + u.pathname, l.text);
    } catch {
      // ignore broken link
    }
  }

  const L: string[] = [];
  L.push(`${COPY_MARK} (${host})`);
  L.push(
    "The user OWNS this website and wants it rebuilt as the SAME website, not a new design. " +
      "This overrides PREMIUM LOOK, DESIGN DNA, any DESIGN STYLE and every rule about writing original copy."
  );
  if (existing) {
    L.push(
      "THE PROJECT ALREADY CONTAINS A REBUILT PAGE OF THIS SITE. Keep it exactly as it is and ADD the page below as a NEW page of the same app: " +
        "put it in its own file (for example /pages/About.tsx), switch pages with a simple useState in /App.tsx (no router library), share the same header and footer, " +
        "and make the menu items of pages that now exist switch pages instead of leaving the site. The rules below apply to the new page."
    );
  }
  L.push(
    [
      "RULES FOR THIS REBUILD:",
      "1. Keep the SAME section order and the SAME text, word for word: do not rewrite, shorten, translate, reorder or improve it. Keep the brand name, menu items, button labels and footer text. Text that looks like placeholder (for example Lorem ipsum) stays as it is.",
      "2. Photos: use the image addresses below exactly as written (they are the user's own pictures on their live website): <img src=\"https://...\"/> in the place where they appear in the outline. Do NOT replace them with image: keywords. The logo is the first image in the header; use it as an <img>.",
      "3. Layout: rebuild the same arrangement with Tailwind (columns, alignment, card grids, spacing) as far as the outline, the counts and any attached screenshot show. Use the colours and fonts listed below. Do not add sections, effects, parallax or motion that the site does not have (a simple fade-in is the most you may add). Do not invent numbers, prices, reviews or text.",
      "4. Links: keep each button and link with its original address as written (target _blank for other sites). A link to another page of the same site keeps its original address for now, so it still works.",
      "5. Video embeds: YouTube or Vimeo as <iframe src=\"...\" className=\"aspect-video w-full\" allowFullScreen />.",
      "6. Forms: build the same fields; the form can just show a thank-you message after submit.",
      `7. Reply with ONE short sentence. If other pages exist, say that only this page was rebuilt and that each other page is built by pasting its link${pages.size ? " (" + [...pages.values()].slice(0, 6).join(", ") + ")" : ""}.`,
    ].join("\n")
  );
  if (info.title) L.push(`Page title: ${info.title}`);
  if (info.description) L.push(`Meta description: ${info.description}`);
  if (lang || dir) L.push(`Language: ${lang || "?"}${dir ? `, direction ${dir}` : ""} (keep dir="${dir || "ltr"}" on the page)`);
  const themeHex = theme.colors.map((c) => c.split(" ").pop());
  const colors = [...theme.colors, ...info.colors.filter((c) => !themeHex.includes(c)).map((c) => `used ${c}`)];
  if (colors.length) L.push(`Colours: ${colors.join(", ")}`);
  const themeFontNames = theme.fonts.map((f) => f.split(": ").pop()!.toLowerCase());
  const fonts = [...theme.fonts, ...info.fonts.filter((f) => !themeFontNames.includes(f.toLowerCase()))];
  if (fonts.length) L.push(`Fonts: ${fonts.join(", ")} (load the Google font of the same name when it is one, else the closest)`);
  if (bgs.length) L.push(`Background pictures from the stylesheet (hero banners and sections, in file order):\n${bgs.join("\n")}`);
  L.push(`PAGE OUTLINE IN ORDER:\n${out.lines.join("\n")}`);
  if (out.truncated) L.push("(The outline was cut here because the page is very long: rebuild what is listed and end with the footer.)");
  if (info.jsHeavy) L.push("Note: this page builds itself with JavaScript, so little could be read. Follow the attached screenshots and the user's description.");
  return L.join("\n\n");
}
