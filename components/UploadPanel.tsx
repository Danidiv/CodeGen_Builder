"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { Crop, ImagePlus, Loader2, Trash2, Upload, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { importFiles } from "@/lib/importImages";
import { MAX_ARCHIVE_BYTES, MAX_IMAGES_FOR_AI, UserImage, formatBytes } from "@/lib/imageLib";
import { LogoInfo, getLogo, setLogo } from "@/lib/logoStore";
import LogoDialog, { type LogoResult } from "./LogoDialog";
import { deleteImages, getSpace, listImages, makeImportDeps } from "@/lib/userImages";
import { useDismiss } from "./ui";

type Props = {
  sb: SupabaseClient;
  userId: string;
  projectId: string;
  onClose: () => void;
  /** The chosen pictures and what the user wants done with them. */
  onUse: (images: UserImage[], text: string, logo: LogoInfo | null) => void;
};

/**
 * "My images": upload photos, a ZIP of photos or a PDF; they are shrunk in the browser and kept in the
 * user's library; the chosen ones are handed to the AI with their web addresses.
 */
export default function UploadPanel({ sb, userId, projectId, onClose, onUse }: Props) {
  const [images, setImages] = useState<UserImage[]>([]);
  const [space, setSpace] = useState<{ used: number; limit: number } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [notes, setNotes] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [drag, setDrag] = useState(false);
  const [logo, setLogoState] = useState<LogoInfo | null>(null);
  const [logoSource, setLogoSource] = useState<UserImage | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [list, sp] = await Promise.all([listImages(sb, userId, projectId), getSpace(sb)]);
      setImages(list);
      setSpace(sp);
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Could not load your images.");
    }
  }, [sb, userId, projectId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // The logo choice is kept in this browser (a pointer to a picture that is in the library).
  useEffect(() => {
    setLogoState(getLogo(typeof window === "undefined" ? null : window.localStorage, projectId));
  }, [projectId]);

  const close = useCallback(() => {
    // While the logo dialog is open, clicks and Esc belong to it, not to this panel.
    if (!busy && !logoSource) onClose();
  }, [busy, logoSource, onClose]);
  useDismiss(box, true, close);

  async function upload(list: FileList | File[]) {
    const files = Array.from(list);
    if (files.length === 0 || busy || !space) return;
    setBusy(true);
    setNotes([]);
    setProgress("Starting...");
    const ac = new AbortController();
    abort.current = ac;
    try {
      const taken = new Set(images.map((i) => i.name));
      const result = await importFiles(
        files,
        { userId, projectId, taken, usedBytes: space.used, limitBytes: space.limit },
        makeImportDeps(sb),
        (p) => setProgress(p.message),
        ac.signal
      );
      setNotes(result.notes);
      setSelected((prev) => new Set([...prev, ...result.added.map((a) => a.path)]));
      if (result.added.length > 0) setProgress(`Done: ${result.added.length} picture(s) added.`);
      else setProgress("");
    } catch (e) {
      setNotes([e instanceof Error ? e.message : "Upload failed."]);
      setProgress("");
    } finally {
      abort.current = null;
      setBusy(false);
      await refresh();
    }
  }

  async function removeSelected() {
    const paths = images.filter((i) => selected.has(i.path)).map((i) => i.path);
    if (paths.length === 0 || busy) return;
    setBusy(true);
    try {
      await deleteImages(sb, paths);
      setSelected(new Set());
    } catch (e) {
      setNotes([e instanceof Error ? e.message : "Could not delete."]);
    } finally {
      setBusy(false);
      await refresh();
    }
  }

  /** Stores the cut-out logo as a new picture and remembers it as this project's logo. */
  async function saveLogo(r: LogoResult) {
    if (!space) throw new Error("Image space is not loaded yet.");
    const file = new File([r.blob], `logo.${r.ext}`, { type: r.blob.type });
    const deps = { ...makeImportDeps(sb), shrink: async () => r };
    const result = await importFiles([file], { userId, projectId, taken: new Set(images.map((i) => i.name)), usedBytes: space.used, limitBytes: space.limit }, deps);
    const added = result.added[0];
    if (!added) throw new Error(result.notes[0] ?? "Could not store the logo.");
    const info: LogoInfo = { path: added.path, url: added.url, name: added.name, width: added.width, height: added.height, tone: r.tone, transparent: r.transparent };
    setLogo(window.localStorage, projectId, info);
    setLogoState(info);
    setLogoSource(null);
    setNotes([]);
    setProgress("Logo saved. It will be used in the header and the footer.");
    await refresh();
  }

  function removeLogo() {
    setLogo(window.localStorage, projectId, null);
    setLogoState(null);
  }

  function toggle(path: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  const chosen = images.filter((i) => selected.has(i.path));
  const pct = space && space.limit > 0 ? Math.min(100, Math.round((space.used / space.limit) * 100)) : 0;

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="My images">
      <div ref={box} className="card flex max-h-[92vh] w-full max-w-3xl flex-col gap-4 overflow-hidden p-5 shadow-xl animate-fadeIn">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">My images</h2>
            <p className="text-xs text-white/50">Upload photos, a ZIP of photos or a PDF. The AI will put them in your site.</p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={close} disabled={busy}>
            <X size={16} />
          </button>
        </div>

        {loadError ? (
          <p className="rounded-btn bg-red-950/70 px-3 py-2 text-sm text-red-200">{loadError}</p>
        ) : (
          <>
            {space && (
              <div>
                <div className="mb-1 flex justify-between text-xs text-white/60">
                  <span>
                    Space used: {formatBytes(space.used)} of {formatBytes(space.limit)}
                  </span>
                  <span>{images.length} picture(s)</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Image space used">
                  <div className={`h-full ${pct >= 90 ? "bg-red-400" : "bg-indigo-400"}`} style={{ width: `${pct}%` }} />
                </div>
              </div>
            )}

            <input
              ref={fileRef}
              type="file"
              multiple
              accept=".zip,.pdf,.rar,.svg,image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
              className="hidden"
              onChange={(e) => {
                if (e.target.files) void upload(e.target.files);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              disabled={busy || !space}
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                void upload(e.dataTransfer.files);
              }}
              className={`flex flex-col items-center gap-1 rounded-card border border-dashed px-4 py-5 text-center transition-colors disabled:opacity-60 ${
                drag ? "border-indigo-400 bg-indigo-400/10" : "border-line bg-white/[0.03] hover:bg-white/[0.06]"
              }`}
            >
              {busy ? <Loader2 size={20} className="animate-spin text-white/70" /> : <Upload size={20} className="text-white/70" />}
              <span className="text-sm text-white">{busy ? progress || "Working..." : "Click or drop files here"}</span>
              <span className="text-xs text-white/50">
                ZIP (up to {formatBytes(MAX_ARCHIVE_BYTES)}), PDF or pictures (JPG, PNG, WebP, GIF, SVG logos). RAR: please turn it into a ZIP first.
              </span>
              <span className="text-xs text-white/40">Logo inside a PDF? Upload the PDF, select the page with the logo and press &quot;Make logo&quot;.</span>
            </button>
            {busy && (
              <button type="button" className="btn btn-ghost self-start text-xs" onClick={() => abort.current?.abort()}>
                Stop
              </button>
            )}
            {!busy && progress && <p className="text-xs text-emerald-300">{progress}</p>}
            {notes.length > 0 && (
              <ul className="space-y-1 text-xs text-amber-300">
                {notes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            )}

            {logo && (
              <div className="flex items-center gap-3 rounded-btn border border-line bg-white/[0.04] p-2" data-testid="logo-card">
                <span className="flex h-12 w-20 shrink-0 items-center justify-center rounded-[6px]" style={{ background: logo.tone === "light" ? "#111827" : "#ffffff" }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={logo.url} alt="Your logo" className="max-h-full max-w-full object-contain" />
                </span>
                <span className="min-w-0 flex-1 text-xs text-white/70">
                  <b className="text-white">Your logo</b>: the AI will use it in the header and the footer.
                </span>
                <button type="button" className="btn btn-ghost text-xs" onClick={removeLogo}>
                  Remove
                </button>
              </div>
            )}

            <div className="min-h-[96px] flex-1 overflow-y-auto">
              {images.length === 0 ? (
                <p className="py-6 text-center text-sm text-white/50">No pictures yet.</p>
              ) : (
                <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {images.map((im) => {
                    const on = selected.has(im.path);
                    return (
                      <li key={im.path}>
                        <button
                          type="button"
                          onClick={() => toggle(im.path)}
                          aria-pressed={on}
                          title={im.name}
                          className={`group relative block aspect-square w-full overflow-hidden rounded-btn border-2 ${on ? "border-indigo-400" : "border-transparent"}`}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={im.url} alt={im.name} loading="lazy" className="h-full w-full object-cover" />
                          <span className={`absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full text-[11px] ${on ? "bg-indigo-500 text-white" : "bg-black/60 text-white/60"}`}>
                            {on ? "✓" : ""}
                          </span>
                          {logo?.path === im.path && <span className="absolute left-1 top-1 rounded bg-indigo-500 px-1 text-[10px] text-white">Logo</span>}
                          <span className="absolute inset-x-0 bottom-0 truncate bg-black/60 px-1 py-0.5 text-left text-[10px] text-white/80">{im.name}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {images.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button type="button" className="btn btn-ghost" onClick={() => setSelected(new Set(images.map((i) => i.path)))} disabled={busy}>
                  Select all
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setSelected(new Set())} disabled={busy || selected.size === 0}>
                  Clear
                </button>
                <button type="button" className="btn btn-ghost text-red-300" onClick={() => void removeSelected()} disabled={busy || selected.size === 0}>
                  <Trash2 size={14} /> Delete selected
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={busy || chosen.length !== 1}
                  title={chosen.length === 1 ? "Cut the logo out of this picture" : "Select one picture first (for example the PDF page with your logo)"}
                  onClick={() => setLogoSource(chosen[0])}
                >
                  <Crop size={14} /> Make logo
                </button>
                <span className="ml-auto text-white/50">{chosen.length} selected</span>
              </div>
            )}

            <div className="space-y-2">
              <input
                className="input"
                value={text}
                maxLength={300}
                onChange={(e) => setText(e.target.value)}
                placeholder="Optional: what should the AI do? e.g. make a gallery with these"
                aria-label="What should the AI do with the pictures"
              />
              <div className="flex items-center justify-end gap-2">
                {chosen.length > MAX_IMAGES_FOR_AI && <span className="text-xs text-white/50">The AI gets the first {MAX_IMAGES_FOR_AI}.</span>}
                <button type="button" className="btn btn-primary" disabled={busy || (chosen.length === 0 && !logo)} onClick={() => onUse(chosen, text, logo)}>
                  <ImagePlus size={16} /> Use {chosen.length > 0 ? Math.min(chosen.length, MAX_IMAGES_FOR_AI) : ""}
                  {chosen.length > 0 ? "" : "my logo"} in my site
                </button>
              </div>
            </div>
          </>
        )}
      </div>
      {logoSource && <LogoDialog image={logoSource} onCancel={() => setLogoSource(null)} onSave={saveLogo} />}
    </div>
  );
}
