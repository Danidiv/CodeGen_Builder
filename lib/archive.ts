/**
 * Browser-only helpers that turn what the user picked (a photo, a ZIP, a PDF) into small WebP pictures.
 * Everything happens in the user's browser, one picture at a time, so a big ZIP never sits in memory as
 * many decoded pictures. Nothing here talks to the server; lib/userImages.ts uploads the results.
 */
import { PDF_SIDE, MAX_SVG_BYTES, MAX_ENTRIES, MAX_ENTRY_BYTES, MAX_IMAGES_PER_UPLOAD, MAX_PDF_PAGES, MAX_SIDE, MAX_STORED_BYTES, MAX_UNPACKED_BYTES, WEBP_QUALITY, fitSize, isImageEntry, svgSize } from "./imageLib";

export type Shrunk = { blob: Blob; width: number; height: number; ext: "webp" | "jpg" };
export type RawImage = { path: string; blob: Blob };

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), type, quality));
}

/** Encodes a canvas as WebP (JPEG where the browser has no WebP encoder) and keeps it under the storage limit. */
export async function encode(canvas: HTMLCanvasElement): Promise<Shrunk | null> {
  const { width, height } = canvas;
  for (const q of [WEBP_QUALITY, 0.7, 0.55, 0.4]) {
    const b = await toBlob(canvas, "image/webp", q);
    if (b && b.type === "image/webp") {
      if (b.size <= MAX_STORED_BYTES) return { blob: b, width, height, ext: "webp" };
      continue;
    }
    // No WebP encoder (older Safari): JPEG has no transparency, so paint white behind it first.
    const flat = document.createElement("canvas");
    flat.width = width;
    flat.height = height;
    const ctx = flat.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(canvas, 0, 0);
    const j = await toBlob(flat, "image/jpeg", q);
    if (j && j.size <= MAX_STORED_BYTES) return { blob: j, width, height, ext: "jpg" };
  }
  return null;
}

/**
 * Draws an SVG (a logo, a drawing) as a picture with a transparent background. The SVG is only shown through an
 * <img> element: there its scripts and links to other sites do not run, and the result is a plain bitmap.
 */
async function rasterizeSvg(blob: Blob): Promise<Shrunk | null> {
  if (blob.size > MAX_SVG_BYTES) return null;
  const text = await blob.text();
  if (!/<svg\b/i.test(text)) return null;
  const { width, height } = svgSize(text);
  const url = URL.createObjectURL(new Blob([text], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.width = width;
    img.height = height;
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, width, height);
    return await encode(canvas);
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Reads, scales down (never up) and re-encodes one picture. Returns null when it is not a real picture. */
export async function shrinkImage(blob: Blob, name = ""): Promise<Shrunk | null> {
  if (blob.type === "image/svg+xml" || /\.svg$/i.test(name)) return rasterizeSvg(blob);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
  } catch {
    return null; // not a picture the browser can read (also catches renamed files)
  }
  try {
    const { width, height } = fitSize(bitmap.width, bitmap.height, MAX_SIDE);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, width, height);
    return await encode(canvas);
  } finally {
    bitmap.close();
  }
}

/** Takes the pictures out of a ZIP, one at a time. Entries that are too big or not pictures are skipped. */
export async function* readZipImages(file: File, note: (m: string) => void): AsyncGenerator<RawImage> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(file);
  const entries = Object.values(zip.files);
  if (entries.length > MAX_ENTRIES) throw new Error(`This ZIP has more than ${MAX_ENTRIES} files. Please upload a smaller ZIP.`);
  let unpacked = 0;
  let skippedBig = 0;
  const wanted = entries.filter((e) => !e.dir && isImageEntry(e.name));
  if (wanted.length === 0) throw new Error("No pictures (JPG, PNG, WebP, GIF, SVG) found in this ZIP.");
  let taken = 0;
  for (const entry of wanted) {
    if (taken >= MAX_IMAGES_PER_UPLOAD) {
      note(`Only the first ${MAX_IMAGES_PER_UPLOAD} pictures were taken. Upload the rest in another ZIP.`);
      break;
    }
    // The size the entry will have after unpacking (JSZip keeps it in its internal data); checked before unpacking.
    const size = (entry as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0;
    if (size > MAX_ENTRY_BYTES) {
      skippedBig++;
      continue;
    }
    if (unpacked + size > MAX_UNPACKED_BYTES) {
      note("Stopped early: this ZIP unpacks to more than 1.5 GB.");
      break;
    }
    unpacked += size;
    const blob = await entry.async("blob");
    taken++;
    yield { path: entry.name, blob };
  }
  if (skippedBig > 0) note(`${skippedBig} picture(s) skipped because they are bigger than 40 MB.`);
}

const PDFJS = "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js";
const PDFJS_WORKER = "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js";

type PdfLib = {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument: (src: { url: string }) => { promise: Promise<PdfDoc>; destroy?: () => unknown };
};
type PdfDoc = { numPages: number; getPage: (n: number) => Promise<PdfPage> };
type PdfPage = {
  getViewport: (o: { scale: number }) => { width: number; height: number };
  render: (o: { canvasContext: CanvasRenderingContext2D; viewport: { width: number; height: number } }) => { promise: Promise<void> };
  cleanup: () => void;
};

let pdfLoading: Promise<PdfLib> | null = null;
function loadPdfJs(): Promise<PdfLib> {
  const w = window as unknown as { pdfjsLib?: PdfLib };
  if (w.pdfjsLib) return Promise.resolve(w.pdfjsLib);
  if (!pdfLoading) {
    pdfLoading = new Promise<PdfLib>((resolve, reject) => {
      const s = document.createElement("script");
      s.src = PDFJS;
      s.onload = () => {
        if (!w.pdfjsLib) return reject(new Error("The PDF reader did not load."));
        w.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
        resolve(w.pdfjsLib);
      };
      s.onerror = () => reject(new Error("Could not load the PDF reader (no internet?). Try again, or use a ZIP of pictures."));
      document.head.appendChild(s);
    }).catch((e) => {
      pdfLoading = null;
      throw e;
    });
  }
  return pdfLoading;
}

/** Turns each page of a PDF into a picture (at most MAX_PDF_PAGES pages). */
export async function* readPdfPages(file: File, note: (m: string) => void): AsyncGenerator<{ path: string; shrunk: Shrunk }> {
  const lib = await loadPdfJs();
  const url = URL.createObjectURL(file);
  const task = lib.getDocument({ url });
  try {
    const doc = await task.promise;
    const pages = Math.min(doc.numPages, MAX_PDF_PAGES);
    if (doc.numPages > MAX_PDF_PAGES) note(`Only the first ${MAX_PDF_PAGES} pages of the PDF were taken.`);
    const base = file.name.replace(/\.pdf$/i, "") || "page";
    for (let n = 1; n <= pages; n++) {
      const page = await doc.getPage(n);
      const first = page.getViewport({ scale: 1 });
      const { width, height } = fitSize(first.width * 2, first.height * 2, PDF_SIDE);
      const viewport = page.getViewport({ scale: width / first.width });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height || height);
      const ctx = canvas.getContext("2d");
      if (!ctx) continue;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport }).promise;
      page.cleanup();
      const shrunk = await encode(canvas);
      if (shrunk) yield { path: `${base}-page-${String(n).padStart(2, "0")}`, shrunk };
    }
  } finally {
    // Cleanup must never turn a finished import into an error (the method differs between pdf.js versions).
    try {
      await task.destroy?.();
    } catch {
      /* ignore */
    }
    URL.revokeObjectURL(url);
  }
}
