/**
 * Pure picture maths for the logo tool (no browser needed, so it can be tested):
 * find the part of a picture that is not empty background, tell a dark logo from a light one,
 * and make a plain white background see-through.
 * `data` is RGBA like ImageData.data.
 */

export type Rect = { x: number; y: number; width: number; height: number };
export type Tone = "dark" | "light" | "mixed";

const TOLERANCE = 30;

type Background = { transparent: boolean; r: number; g: number; b: number };

/** The background is "see-through" when the corners are transparent, else the colour the corners share. */
export function detectBackground(data: Uint8ClampedArray, w: number, h: number): Background {
  const idx = [0, (w - 1) * 4, (h - 1) * w * 4, ((h - 1) * w + (w - 1)) * 4];
  if (idx.filter((i) => data[i + 3] < 16).length >= 3) return { transparent: true, r: 0, g: 0, b: 0 };
  const opaque = idx.filter((i) => data[i + 3] >= 16);
  const avg = (o: number) => Math.round(opaque.reduce((s, i) => s + data[i + o], 0) / Math.max(1, opaque.length));
  return { transparent: false, r: avg(0), g: avg(1), b: avg(2) };
}

function isContent(data: Uint8ClampedArray, i: number, bg: Background, tol: number): boolean {
  if (data[i + 3] < 16) return false;
  if (bg.transparent) return true;
  return Math.max(Math.abs(data[i] - bg.r), Math.abs(data[i + 1] - bg.g), Math.abs(data[i + 2] - bg.b)) > tol;
}

/** The smallest rectangle that holds everything that is not background, with a little room around it. Null when empty. */
export function contentBounds(data: Uint8ClampedArray, w: number, h: number, tol = TOLERANCE): Rect | null {
  if (w < 1 || h < 1) return null;
  const bg = detectBackground(data, w, h);
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (isContent(data, (y * w + x) * 4, bg, tol)) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  const pad = Math.max(2, Math.round(Math.max(bw, bh) * 0.03));
  const x0 = Math.max(0, minX - pad);
  const y0 = Math.max(0, minY - pad);
  const x1 = Math.min(w, maxX + 1 + pad);
  const y1 = Math.min(h, maxY + 1 + pad);
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/** sRGB channel (0 to 255) to linear light, as in the WCAG contrast formula. */
function lin(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

/**
 * Where does the logo show up well? "dark": hard to see on black (needs a light place), "light": hard to see on white
 * (needs a dark place), "mixed": readable on both (for example a red or a grey logo). Uses WCAG contrast against
 * white and against black with 3:1 as the line.
 */
export function toneOf(data: Uint8ClampedArray, w: number, h: number): { tone: Tone; luminance: number } {
  const bg = detectBackground(data, w, h);
  let sum = 0;
  let n = 0;
  for (let i = 0; i < w * h * 4; i += 4) {
    if (!isContent(data, i, bg, TOLERANCE)) continue;
    sum += 0.2126 * lin(data[i]) + 0.7152 * lin(data[i + 1]) + 0.0722 * lin(data[i + 2]);
    n++;
  }
  if (n === 0) return { tone: "mixed", luminance: 0.5 };
  const luminance = sum / n;
  const onWhite = 1.05 / (luminance + 0.05);
  const onBlack = (luminance + 0.05) / 0.05;
  return { tone: onBlack < 3 ? "dark" : onWhite < 3 ? "light" : "mixed", luminance };
}

/** True when the background is (nearly) white and opaque, the usual case for a logo taken from a PDF. */
export function hasWhiteBackground(data: Uint8ClampedArray, w: number, h: number): boolean {
  const bg = detectBackground(data, w, h);
  return !bg.transparent && bg.r >= 235 && bg.g >= 235 && bg.b >= 235;
}

export type WhiteMode = "none" | "outer" | "all";

/** Lightest channel value that still counts as white paper, and where a grey edge starts to be see-through. */
const PAPER = 245;
const EDGE_START = 215;

/** 0 (fully see-through) to 255 (solid) for a pixel by how close to white it is. Colour is not changed. */
function paperAlpha(r: number, g: number, b: number): number {
  const t = Math.min(r, g, b);
  if (t >= PAPER) return 0;
  if (t <= EDGE_START) return 255;
  return Math.round(((PAPER - t) / (PAPER - EDGE_START)) * 255);
}

/**
 * Makes the white around a logo see-through, so it sits well on any colour.
 *  - "outer": only the white that is connected to the picture's border (flood fill) and a thin soft edge next to it.
 *    White inside the logo (letters, a white word on a blue box) and solid colours stay exactly as they are.
 *  - "all": every near-white pixel becomes see-through, also the white inside letters like O and A.
 *  - "none": nothing changes.
 * Changes `data` in place and returns it.
 */
export function removeWhite(data: Uint8ClampedArray, w: number, h: number, mode: WhiteMode): Uint8ClampedArray {
  if (mode === "none" || w < 1 || h < 1) return data;
  if (mode === "all") {
    for (let i = 0; i < data.length; i += 4) data[i + 3] = Math.min(data[i + 3], paperAlpha(data[i], data[i + 1], data[i + 2]));
    return data;
  }
  const n = w * h;
  const isPaper = (p: number) => data[p * 4 + 3] < 16 || Math.min(data[p * 4], data[p * 4 + 1], data[p * 4 + 2]) >= PAPER;
  const bg = new Uint8Array(n); // 1 = outer background
  const stack: number[] = [];
  const push = (p: number) => {
    if (!bg[p] && isPaper(p)) {
      bg[p] = 1;
      stack.push(p);
    }
  };
  for (let x = 0; x < w; x++) {
    push(x);
    push((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    push(y * w);
    push(y * w + (w - 1));
  }
  while (stack.length > 0) {
    const p = stack.pop()!;
    const x = p % w;
    const y = (p - x) / w;
    if (x > 0) push(p - 1);
    if (x < w - 1) push(p + 1);
    if (y > 0) push(p - w);
    if (y < h - 1) push(p + w);
  }
  // A grey anti-aliased edge sits within two pixels of the background: soften it, do not touch the rest.
  const near = new Uint8Array(n);
  for (let ring = 0; ring < 2; ring++) {
    const prev = ring === 0 ? bg : near;
    const next = new Uint8Array(near);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        if (bg[p] || next[p]) continue;
        if ((x > 0 && prev[p - 1]) || (x < w - 1 && prev[p + 1]) || (y > 0 && prev[p - w]) || (y < h - 1 && prev[p + w])) next[p] = 1;
      }
    }
    near.set(next);
  }
  for (let p = 0; p < n; p++) {
    const i = p * 4;
    if (bg[p]) data[i + 3] = 0;
    else if (near[p]) data[i + 3] = Math.min(data[i + 3], paperAlpha(data[i], data[i + 1], data[i + 2]));
  }
  return data;
}

/** Keeps a rectangle inside the picture and at least 1 px big. */
export function clampRect(r: Rect, w: number, h: number): Rect {
  const x = Math.min(Math.max(0, Math.round(r.x)), Math.max(0, w - 1));
  const y = Math.min(Math.max(0, Math.round(r.y)), Math.max(0, h - 1));
  return { x, y, width: Math.max(1, Math.min(Math.round(r.width), w - x)), height: Math.max(1, Math.min(Math.round(r.height), h - y)) };
}

/** A rectangle from two corner points (any direction), clamped to the picture. */
export function rectFromPoints(ax: number, ay: number, bx: number, by: number, w: number, h: number): Rect {
  return clampRect({ x: Math.min(ax, bx), y: Math.min(ay, by), width: Math.abs(bx - ax), height: Math.abs(by - ay) }, w, h);
}
