/** Browser side of the logo tool: load a stored picture, find the logo on it, cut it out. The maths is in imageEdit.ts. */
import { encode, type Shrunk } from "./archive";
import { MAX_SIDE, fitSize } from "./imageLib";
import { Rect, Tone, WhiteMode, clampRect, contentBounds, detectBackground, hasWhiteBackground, removeWhite, toneOf } from "./imageEdit";

/** Loads a picture from its public address (the storage server allows this). */
export async function loadBitmap(url: string): Promise<ImageBitmap> {
  const res = await fetch(url, { mode: "cors" });
  if (!res.ok) throw new Error("Could not load the picture.");
  return createImageBitmap(await res.blob());
}

function cut(bitmap: ImageBitmap, rect: Rect, maxSide: number): HTMLCanvasElement {
  const r = clampRect(rect, bitmap.width, bitmap.height);
  const { width, height } = fitSize(r.width, r.height, maxSide); // only ever smaller
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("The browser cannot draw pictures.");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, r.x, r.y, r.width, r.height, 0, 0, width, height);
  return canvas;
}

export type Analysis = { bounds: Rect | null; whiteBackground: boolean };

/** Where the logo is (the part that is not empty background) and whether the background is white. */
export function analyze(bitmap: ImageBitmap): Analysis {
  const small = cut(bitmap, { x: 0, y: 0, width: bitmap.width, height: bitmap.height }, 700);
  const ctx = small.getContext("2d", { willReadFrequently: true })!;
  const { data } = ctx.getImageData(0, 0, small.width, small.height);
  const b = contentBounds(data, small.width, small.height);
  const k = bitmap.width / small.width;
  return {
    bounds: b ? clampRect({ x: b.x * k, y: b.y * k, width: b.width * k, height: b.height * k }, bitmap.width, bitmap.height) : null,
    whiteBackground: hasWhiteBackground(data, small.width, small.height),
  };
}

export type Cut = { canvas: HTMLCanvasElement; tone: Tone; transparent: boolean };

/** The chosen part as a canvas, optionally with the white around (or inside) the logo made see-through. */
export function cutLogo(bitmap: ImageBitmap, rect: Rect, white: WhiteMode, maxSide = MAX_SIDE): Cut {
  const canvas = cut(bitmap, rect, maxSide);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  if (white !== "none") {
    removeWhite(img.data, canvas.width, canvas.height, white);
    ctx.putImageData(img, 0, 0);
  }
  const tone = toneOf(img.data, canvas.width, canvas.height).tone;
  const transparent = detectBackground(img.data, canvas.width, canvas.height).transparent;
  return { canvas, tone, transparent };
}

/** The final picture to store (WebP, or JPEG on old Safari where see-through is lost). */
export async function finishLogo(c: Cut): Promise<(Shrunk & { tone: Tone; transparent: boolean }) | null> {
  const shrunk = await encode(c.canvas);
  if (!shrunk) return null;
  return { ...shrunk, tone: c.tone, transparent: c.transparent && shrunk.ext === "webp" };
}
