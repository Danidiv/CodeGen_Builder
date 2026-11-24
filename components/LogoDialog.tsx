"use client";

import { Loader2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { analyze, cutLogo, finishLogo, loadBitmap } from "@/lib/imageCrop";
import { Rect, WhiteMode, clampRect, rectFromPoints } from "@/lib/imageEdit";
import type { Shrunk } from "@/lib/archive";
import type { Tone } from "@/lib/imageEdit";
import type { UserImage } from "@/lib/imageLib";

export type LogoResult = Shrunk & { tone: Tone; transparent: boolean };

/**
 * "Make logo": the user drags a box around the logo on a picture (a PDF page, for example). The empty edges are
 * trimmed automatically first. The white background can be made see-through. A preview shows the result on a
 * light and on a dark place. Saving gives a new small picture, which the panel stores and marks as the logo.
 */
export default function LogoDialog({ image, onCancel, onSave }: { image: UserImage; onCancel: () => void; onSave: (r: LogoResult) => void | Promise<void> }) {
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const [white, setWhite] = useState<WhiteMode>("outer");
  const [whiteBg, setWhiteBg] = useState(false);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    let alive = true;
    loadBitmap(image.url)
      .then((bm) => {
        if (!alive) return;
        setBitmap(bm);
        const a = analyze(bm);
        setWhiteBg(a.whiteBackground);
        setWhite(a.whiteBackground ? "outer" : "none");
        setRect(a.bounds ?? { x: 0, y: 0, width: bm.width, height: bm.height });
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : "Could not load the picture."));
    return () => {
      alive = false;
    };
  }, [image.url]);

  // Live preview of what will be saved (small, so it is fast).
  useEffect(() => {
    if (!bitmap || !rect) return;
    try {
      const c = cutLogo(bitmap, rect, white, 360);
      setPreview(c.canvas.toDataURL("image/png"));
    } catch {
      setPreview(null);
    }
  }, [bitmap, rect, white]);

  const shownUrl = image.url;
  const pct = useMemo(() => {
    if (!bitmap || !rect) return null;
    return { left: (rect.x / bitmap.width) * 100, top: (rect.y / bitmap.height) * 100, width: (rect.width / bitmap.width) * 100, height: (rect.height / bitmap.height) * 100 };
  }, [bitmap, rect]);

  function toImagePoint(e: React.PointerEvent): { x: number; y: number } | null {
    const el = stage.current;
    if (!el || !bitmap) return null;
    const b = el.getBoundingClientRect();
    return { x: ((e.clientX - b.left) / b.width) * bitmap.width, y: ((e.clientY - b.top) / b.height) * bitmap.height };
  }

  async function save() {
    if (!bitmap || !rect || saving) return;
    setSaving(true);
    setError(null);
    try {
      const done = await finishLogo(cutLogo(bitmap, rect, white));
      if (!done) throw new Error("Could not make the picture.");
      await onSave(done);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the logo.");
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Make logo">
      <div className="card flex max-h-[94vh] w-full max-w-3xl flex-col gap-3 overflow-y-auto p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">Make logo</h2>
            <p className="text-xs text-white/50">Drag a box around the logo. The empty edges were trimmed for you.</p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onCancel} disabled={saving}>
            <X size={16} />
          </button>
        </div>

        {error && <p className="rounded-btn bg-red-950/70 px-3 py-2 text-sm text-red-200">{error}</p>}
        {!bitmap && !error && (
          <p className="flex items-center gap-2 py-8 text-sm text-white/60">
            <Loader2 size={16} className="animate-spin" /> Loading picture...
          </p>
        )}

        {bitmap && rect && pct && (
          <>
            <div className="flex justify-center rounded-btn bg-black/40 p-2">
              <div
                ref={stage}
                data-testid="stage"
                className="relative inline-block max-w-full cursor-crosshair touch-none select-none overflow-hidden"
                onPointerDown={(e) => {
                  const p = toImagePoint(e);
                  if (!p) return;
                  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                  start.current = p;
                  setRect(rectFromPoints(p.x, p.y, p.x, p.y, bitmap.width, bitmap.height));
                }}
                onPointerMove={(e) => {
                  const s = start.current;
                  const p = toImagePoint(e);
                  if (!s || !p) return;
                  setRect(rectFromPoints(s.x, s.y, p.x, p.y, bitmap.width, bitmap.height));
                }}
                onPointerUp={() => {
                  start.current = null;
                  // A click without dragging would leave a 1 px box: use the whole picture instead.
                  setRect((r) => (r && (r.width < 8 || r.height < 8) ? { x: 0, y: 0, width: bitmap.width, height: bitmap.height } : r));
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={shownUrl} alt="" draggable={false} className="block max-h-[46vh] max-w-full" />
                <div
                  data-testid="box"
                  className="pointer-events-none absolute border-2 border-indigo-400"
                  style={{ left: `${pct.left}%`, top: `${pct.top}%`, width: `${pct.width}%`, height: `${pct.height}%`, boxShadow: "0 0 0 9999px rgba(0,0,0,0.55)" }}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  const a = analyze(bitmap);
                  setRect(a.bounds ?? { x: 0, y: 0, width: bitmap.width, height: bitmap.height });
                }}
              >
                Trim empty edges
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setRect(clampRect({ x: 0, y: 0, width: bitmap.width, height: bitmap.height }, bitmap.width, bitmap.height))}>
                Whole picture
              </button>
              <label className="ml-auto flex items-center gap-2 text-white/80">
                White background
                <select className="input h-8 w-auto py-0 text-xs" value={white} onChange={(e) => setWhite(e.target.value as WhiteMode)} aria-label="White background">
                  <option value="outer">Remove around the logo{whiteBg ? "" : " (needs a white page)"}</option>
                  <option value="all">Remove everywhere (also inside letters)</option>
                  <option value="none">Keep as it is</option>
                </select>
              </label>
            </div>

            {preview && (
              <div className="grid grid-cols-2 gap-2" aria-label="Preview of the logo on a light and a dark place">
                {[
                  { bg: "#ffffff", label: "On light" },
                  { bg: "#111827", label: "On dark" },
                ].map((s) => (
                  <div key={s.label} className="flex h-24 items-center justify-center rounded-btn p-2" style={{ background: s.bg }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={preview} alt={s.label} className="max-h-full max-w-full object-contain" />
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={() => void save()} disabled={!bitmap || !rect || saving}>
            {saving ? "Saving..." : "Save as my logo"}
          </button>
        </div>
      </div>
    </div>
  );
}
