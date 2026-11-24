/**
 * Runs one upload: picks the pictures out of the chosen files, shrinks them and stores them,
 * keeping to the space limit. The browser and storage parts are passed in (deps), so the rules
 * (limits, names, order, stopping when the space is full) can be tested without a browser.
 */
import type { RawImage, Shrunk } from "./archive";
import { MAX_IMAGES_PER_UPLOAD, UserImage, checkFileAllowed, formatBytes, kindOf, safeFileName, withDims } from "./imageLib";

export type ImportDeps = {
  /** `name` (file or path) tells an SVG from other pictures when the Blob has no type. */
  shrink: (b: Blob, name?: string) => Promise<Shrunk | null>;
  zipImages: (f: File, note: (m: string) => void) => AsyncGenerator<RawImage>;
  pdfPages: (f: File, note: (m: string) => void) => AsyncGenerator<{ path: string; shrunk: Shrunk }>;
  /** Stores one picture. Throws an Error whose message contains "quota" when the space or the right to upload is gone. */
  upload: (path: string, blob: Blob, contentType: string) => Promise<void>;
  publicUrl: (path: string) => string;
};

export type ImportContext = {
  userId: string;
  projectId: string;
  /** Names already in the library (without sizes), so new ones never replace old ones. */
  taken: Set<string>;
  usedBytes: number;
  limitBytes: number;
};

export type ImportResult = { added: UserImage[]; notes: string[] };
export type ProgressInfo = { added: number; message: string };

const PARALLEL_UPLOADS = 3;

export async function importFiles(
  files: File[],
  ctx: ImportContext,
  deps: ImportDeps,
  onProgress: (p: ProgressInfo) => void = () => {},
  signal?: AbortSignal
): Promise<ImportResult> {
  const added: UserImage[] = [];
  const notes: string[] = [];
  const note = (m: string) => {
    if (!notes.includes(m)) notes.push(m);
  };
  const inflight = new Set<Promise<void>>();
  let reserved = ctx.usedBytes;
  let stop = false;
  let unreadable = 0;

  const full = () => added.length + inflight.size >= MAX_IMAGES_PER_UPLOAD;

  async function save(stem: string, s: Shrunk) {
    if (stop || signal?.aborted) return;
    if (full()) {
      stop = true;
      note(`Only ${MAX_IMAGES_PER_UPLOAD} pictures are taken per upload. Upload the rest again.`);
      return;
    }
    if (reserved + s.blob.size > ctx.limitBytes) {
      stop = true;
      note(`Your image space is full (${formatBytes(ctx.limitBytes)}). Delete pictures you do not need, then upload again.`);
      return;
    }
    reserved += s.blob.size;
    const label = safeFileName(stem, ctx.taken, s.ext);
    const fileName = withDims(label, s.width, s.height);
    const path = `${ctx.userId}/${ctx.projectId}/${fileName}`;
    const task = (async () => {
      try {
        await deps.upload(path, s.blob, s.blob.type || (s.ext === "webp" ? "image/webp" : "image/jpeg"));
        added.push({ name: label, url: deps.publicUrl(path), path, width: s.width, height: s.height, bytes: s.blob.size });
        onProgress({ added: added.length, message: `Uploaded ${added.length} picture(s)...` });
      } catch (e) {
        reserved -= s.blob.size;
        if (/quota|row-level security|exceeded|policy/i.test(e instanceof Error ? e.message : "")) {
          stop = true;
          note("Upload was refused: your image space is full, or uploads are switched off for this account.");
        } else {
          note(`Could not upload ${label}. ${e instanceof Error ? e.message : ""}`.trim());
        }
      }
    })();
    const p: Promise<void> = task.finally(() => inflight.delete(p));
    inflight.add(p);
    if (inflight.size >= PARALLEL_UPLOADS) await Promise.race(inflight);
  }

  for (const file of files) {
    if (stop || signal?.aborted) break;
    const problem = checkFileAllowed(file);
    if (problem) {
      note(problem);
      continue;
    }
    const kind = kindOf(file.name, file.type);
    onProgress({ added: added.length, message: `Reading ${file.name}...` });
    try {
      if (kind === "image") {
        const s = await deps.shrink(file, file.name);
        if (s) await save(file.name, s);
        else unreadable++;
      } else if (kind === "zip") {
        for await (const raw of deps.zipImages(file, note)) {
          if (stop || signal?.aborted) break;
          const s = await deps.shrink(raw.blob, raw.path);
          if (s) await save(raw.path, s);
          else unreadable++;
        }
      } else if (kind === "pdf") {
        for await (const page of deps.pdfPages(file, note)) {
          if (stop || signal?.aborted) break;
          await save(page.path, page.shrunk);
        }
      }
    } catch (e) {
      note(e instanceof Error ? e.message : `Could not read ${file.name}.`);
    }
  }
  await Promise.all(inflight);
  if (unreadable > 0) note(`${unreadable} file(s) were skipped because they are not valid pictures.`);
  if (signal?.aborted) note("Stopped. The pictures uploaded so far are kept.");
  return { added, notes };
}
