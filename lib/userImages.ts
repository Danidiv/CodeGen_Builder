import type { SupabaseClient } from "@supabase/supabase-js";
import { readPdfPages, readZipImages, shrinkImage } from "./archive";
import type { ImportDeps } from "./importImages";
import { UserImage, parseDims } from "./imageLib";

export const BUCKET = "user-images";

const NOT_SET_UP = "Image upload is not set up yet. Run supabase/images.sql in the Supabase SQL Editor, then run: notify pgrst, 'reload schema';";

/** Used space and the limit of the signed-in user, in bytes. Throws a clear message when images.sql was not run. */
export async function getSpace(sb: SupabaseClient): Promise<{ used: number; limit: number }> {
  const [u, l] = await Promise.all([sb.rpc("my_image_usage"), sb.rpc("image_limit_bytes")]);
  if (u.error || l.error) {
    const m = (u.error ?? l.error)!.message;
    if (/could not find the function|schema cache|does not exist/i.test(m)) throw new Error(NOT_SET_UP);
    throw new Error(m);
  }
  return { used: Number(u.data) || 0, limit: Number(l.data) || 0 };
}

/** The pictures of one project, newest first. */
export async function listImages(sb: SupabaseClient, userId: string, projectId: string): Promise<UserImage[]> {
  const prefix = `${userId}/${projectId}`;
  const { data, error } = await sb.storage.from(BUCKET).list(prefix, { limit: 1000, sortBy: { column: "created_at", order: "desc" } });
  if (error) {
    if (/bucket not found/i.test(error.message)) throw new Error(NOT_SET_UP);
    throw new Error(error.message);
  }
  const out: UserImage[] = [];
  for (const f of data ?? []) {
    if (!f.id) continue; // a folder
    const d = parseDims(f.name);
    const path = `${prefix}/${f.name}`;
    const size = Number((f.metadata as { size?: number } | null)?.size) || 0;
    out.push({ name: d.label, url: sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl, path, width: d.width, height: d.height, bytes: size });
  }
  return out;
}

export async function deleteImages(sb: SupabaseClient, paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const { error } = await sb.storage.from(BUCKET).remove(paths);
  if (error) throw new Error(error.message);
}

/** The real browser and storage parts for importFiles(). */
export function makeImportDeps(sb: SupabaseClient): ImportDeps {
  return {
    shrink: shrinkImage,
    zipImages: readZipImages,
    pdfPages: readPdfPages,
    upload: async (path, blob, contentType) => {
      const { error } = await sb.storage.from(BUCKET).upload(path, blob, { contentType, cacheControl: "31536000", upsert: false });
      if (error) throw new Error(error.message);
    },
    publicUrl: (path) => sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl,
  };
}
