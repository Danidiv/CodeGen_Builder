/**
 * Image library: the rules and helpers that do not need a browser (so they can be tested).
 * The browser parts (reading a zip or a PDF, shrinking, uploading) are in lib/archive.ts and lib/userImages.ts.
 */

export const MB = 1024 * 1024;
/** An uploaded zip/pdf may be this big. It is read piece by piece, never as one big text. */
export const MAX_ARCHIVE_BYTES = 250 * MB;
/** A zip with more entries than this is refused (zip bombs). */
export const MAX_ENTRIES = 5000;
/** One image inside an archive may not unpack to more than this. */
export const MAX_ENTRY_BYTES = 40 * MB;
/** All images in one archive together may not unpack to more than this. */
export const MAX_UNPACKED_BYTES = 1500 * MB;
/** At most this many images are taken from one upload. */
export const MAX_IMAGES_PER_UPLOAD = 300;
export const MAX_PDF_PAGES = 60;
/** Photos are shrunk to this many pixels on the long side. */
export const MAX_SIDE = 1600;
export const WEBP_QUALITY = 0.82;
/** PDF pages are drawn larger, so a small logo on a page is still sharp when it is cut out. */
export const PDF_SIDE = 2400;
/** Must match the bucket limit in supabase/images.sql. */
export const MAX_STORED_BYTES = 5 * MB;
/** The AI gets at most this many images per message. */
export const MAX_IMAGES_FOR_AI = 40;
/** An SVG (logo, drawing) may be this big. It is turned into a picture, never stored as SVG. */
export const MAX_SVG_BYTES = 1 * MB;
/** SVG is a drawing, so it is drawn at this size on the long side (sharp, and still small as WebP). */
export const SVG_SIDE = 1200;

import type { LogoInfo } from "./logoStore";

export type UserImage = { name: string; url: string; path: string; width: number; height: number; bytes: number };

export type FileKind = "zip" | "rar" | "pdf" | "image" | "other";

const IMAGE_EXT = /\.(jpe?g|png|webp|gif|svg)$/i;

/** What a chosen file is (by its name first, then by its type). */
export function kindOf(name: string, mime = ""): FileKind {
  const n = name.toLowerCase();
  if (/\.zip$/.test(n) || mime === "application/zip" || mime === "application/x-zip-compressed") return "zip";
  if (/\.rar$/.test(n) || mime === "application/vnd.rar" || mime === "application/x-rar-compressed") return "rar";
  if (/\.pdf$/.test(n) || mime === "application/pdf") return "pdf";
  if (IMAGE_EXT.test(n) || /^image\/(jpeg|png|webp|gif|svg\+xml)$/.test(mime)) return "image";
  return "other";
}

/** True for an image path inside a zip that is worth reading (no folders, hidden files or Mac leftovers). */
export function isImageEntry(path: string): boolean {
  if (path.endsWith("/")) return false;
  const parts = path.split("/");
  const base = parts[parts.length - 1];
  if (!base || base.startsWith(".") || parts.some((p) => p === "__MACOSX")) return false;
  return IMAGE_EXT.test(base);
}

/** Shrinks a size to fit `max` on the long side. It never makes a picture bigger. */
export function fitSize(w: number, h: number, max = MAX_SIDE): { width: number; height: number } {
  if (!(w > 0) || !(h > 0)) return { width: 1, height: 1 };
  const long = Math.max(w, h);
  if (long <= max) return { width: Math.round(w), height: Math.round(h) };
  const k = max / long;
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
}

/** A safe, unique file name for storage: "Summer Photos/IMG 01.JPG" -> "img-01.webp". */
export function safeFileName(path: string, taken: Set<string>, ext = "webp"): string {
  const base = (path.split("/").pop() ?? "image").replace(/\.[^.]*$/, "");
  let stem = base
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
  if (!stem) stem = "image";
  let name = `${stem}.${ext}`;
  for (let i = 2; taken.has(name); i++) name = `${stem}-${i}.${ext}`;
  taken.add(name);
  return name;
}

export function storagePath(userId: string, projectId: string, fileName: string): string {
  return `${userId}/${projectId}/${fileName}`;
}

export function orientationOf(w: number, h: number): "landscape" | "portrait" | "square" {
  if (w > h * 1.15) return "landscape";
  if (h > w * 1.15) return "portrait";
  return "square";
}

export function formatBytes(n: number): string {
  if (n >= 1024 * MB) return (n / (1024 * MB)).toFixed(1) + " GB";
  if (n >= MB) return (n / MB).toFixed(n >= 10 * MB ? 0 : 1) + " MB";
  if (n >= 1024) return Math.round(n / 1024) + " KB";
  return n + " B";
}

/** A message when this archive/file cannot be taken, or null. */
export function checkFileAllowed(file: { name: string; size: number; type?: string }): string | null {
  const kind = kindOf(file.name, file.type ?? "");
  if (kind === "rar") return "RAR files are not supported yet. Please turn it into a ZIP file (7-Zip or WinRAR: Add to archive, format ZIP) and upload that.";
  if (kind === "other") return `"${file.name}" is not a ZIP, PDF or image (JPG, PNG, WebP, GIF, SVG).`;
  if (kind !== "image" && file.size > MAX_ARCHIVE_BYTES) {
    return `This file is ${formatBytes(file.size)}. The limit is ${formatBytes(MAX_ARCHIVE_BYTES)}. Split it into smaller ZIP files and upload them one by one.`;
  }
  if (/\.svg$/i.test(file.name) && file.size > MAX_SVG_BYTES) return `"${file.name}" is too big for a logo or drawing (${formatBytes(file.size)}). The limit for SVG is 1 MB.`;
  if (kind === "image" && file.size > 40 * MB) return `"${file.name}" is too big (${formatBytes(file.size)}). The limit for one photo is 40 MB.`;
  return null;
}

const TONE_HELP = {
  dark: "the logo is dark: it needs a light or white place behind it (a dark header would hide it, so give it a white rounded pill there)",
  light: "the logo is light: it needs a dark or coloured place behind it",
  mixed: "the logo works on both light and dark places",
} as const;

/** The logo line of the request: where and how the AI must place it. */
export function describeLogo(logo: LogoInfo): string {
  const ratio = logo.height > 0 ? (logo.width / logo.height).toFixed(2) : "1";
  return (
    `LOGO: ${logo.url} (${logo.width}x${logo.height}, width/height ratio ${ratio}, ${logo.transparent ? "transparent background" : "has its own background"}). ` +
    "This is the user's real logo. Show it at the top left of the navigation bar (about h-9 to h-12, w-auto, object-contain) and again in the footer. " +
    "Never crop, stretch, recolour or filter it, and do not draw another logo or a text logo next to it. Give the img a meaningful alt (the business name). " +
    `Tone: ${TONE_HELP[logo.tone]}.`
  );
}

/** The part added to the request so that the AI uses exactly these photos (and the logo, when there is one). */
export function describeImages(images: UserImage[], max = MAX_IMAGES_FOR_AI, logo?: LogoInfo | null): string {
  const list = images.filter((im) => !logo || im.path !== logo.path).slice(0, max);
  const lines = list.map((im, i) => `${i + 1}. ${im.name} (${im.width}x${im.height}, ${orientationOf(im.width, im.height)}) ${im.url}`);
  const more = images.length > max ? `\n(${images.length - max} more images were not included.)` : "";
  return (
    "USER IMAGES (the user uploaded these photos for this site). Use them in the site: pick the right ones for the hero, the gallery, products, people and so on. " +
    'Write each as <img src="THE_URL" alt="..."/> with the exact URL from this list, never change or invent an address. ' +
    'Use landscape photos for wide places and portrait ones for tall places (object-cover). Do not use "image:KEYWORDS" for places that one of these photos fits.\n' +
    (logo ? describeLogo(logo) + (lines.length > 0 ? "\nOther photos:\n" : "") : "") +
    lines.join("\n") +
    more
  );
}

/** The chat message sent when the user presses "Use in my site". */
export function useImagesMessage(images: UserImage[], extra = "", logo?: LogoInfo | null): string {
  const intro = extra.trim() || (logo && images.length === 0 ? "Use my logo in the site." : "Use my uploaded photos in the site.");
  return `${intro}\n\n${describeImages(images, MAX_IMAGES_FOR_AI, logo)}`;
}

/** Stores the size in the file name ("img-01.webp" -> "img-01-1600x900.webp"), so a list needs no extra reads. */
export function withDims(fileName: string, width: number, height: number): string {
  const m = fileName.match(/^(.*)\.([a-z0-9]+)$/i);
  const stem = m ? m[1] : fileName;
  const ext = m ? m[2] : "webp";
  return `${stem}-${Math.round(width)}x${Math.round(height)}.${ext}`;
}

/** Reads the size back: "img-01-1600x900.webp" -> { label: "img-01.webp", width: 1600, height: 900 }. */
export function parseDims(fileName: string): { label: string; width: number; height: number } {
  const m = fileName.match(/^(.*)-(\d{1,5})x(\d{1,5})\.([a-z0-9]+)$/i);
  if (!m) return { label: fileName, width: 0, height: 0 };
  return { label: `${m[1]}.${m[4]}`, width: Number(m[2]), height: Number(m[3]) };
}

const IMAGES_MARK = "\n\nUSER IMAGES (";

/** For the chat bubble: hides the long list of addresses and says how many photos (and a logo) were handed over. */
export function splitImagesMessage(content: string): { text: string; count: number; logo: boolean } {
  const i = content.indexOf(IMAGES_MARK);
  if (i < 0) return { text: content, count: 0, logo: false };
  const rest = content.slice(i);
  const count = (rest.match(/^\d+\. .+ https?:\/\//gm) ?? []).length;
  return { text: content.slice(0, i), count, logo: /^LOGO: https?:\/\//m.test(rest) };
}

/**
 * The drawing size of an SVG (its text), as a ratio: reads width/height in px or plain numbers, else the viewBox,
 * else a square. Percent or "auto" sizes are ignored. Returns the size scaled to `side` pixels on the long side.
 */
export function svgSize(svg: string, side = SVG_SIDE): { width: number; height: number } {
  const tag = svg.match(/<svg\b[^>]*>/i)?.[0] ?? "";
  const attr = (n: string) => tag.match(new RegExp(`\\s${n}\\s*=\\s*["']([^"']+)["']`, "i"))?.[1];
  const num = (v?: string) => {
    const m = v?.trim().match(/^([0-9]*\.?[0-9]+)(px)?$/i);
    return m ? Number(m[1]) : 0;
  };
  let w = num(attr("width"));
  let h = num(attr("height"));
  if (!(w > 0 && h > 0)) {
    const vb = attr("viewBox")?.trim().split(/[\s,]+/).map(Number);
    if (vb && vb.length === 4 && vb[2] > 0 && vb[3] > 0) {
      w = vb[2];
      h = vb[3];
    } else {
      w = 1;
      h = 1;
    }
  }
  const k = side / Math.max(w, h);
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
}
