/** The logo the user chose for a project: kept in this browser only (it is a pointer to a picture that is already in the library). */
import type { Tone } from "./imageEdit";

export type LogoInfo = {
  path: string;
  url: string;
  name: string;
  width: number;
  height: number;
  tone: Tone;
  /** The background is see-through (so it fits on any colour). */
  transparent: boolean;
};

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const key = (projectId: string) => `nexa-logo:${projectId}`;

function valid(v: unknown): v is LogoInfo {
  const o = v as Partial<LogoInfo> | null;
  return (
    !!o &&
    typeof o.path === "string" &&
    typeof o.url === "string" &&
    /^https:\/\//.test(o.url) &&
    typeof o.name === "string" &&
    typeof o.width === "number" &&
    typeof o.height === "number" &&
    (o.tone === "dark" || o.tone === "light" || o.tone === "mixed") &&
    typeof o.transparent === "boolean"
  );
}

export function getLogo(store: Store | null, projectId: string): LogoInfo | null {
  try {
    const raw = store?.getItem(key(projectId));
    if (!raw) return null;
    const v = JSON.parse(raw);
    return valid(v) ? v : null;
  } catch {
    return null;
  }
}

export function setLogo(store: Store | null, projectId: string, logo: LogoInfo | null): void {
  try {
    if (!store) return;
    if (logo) store.setItem(key(projectId), JSON.stringify(logo));
    else store.removeItem(key(projectId));
  } catch {
    /* storage can be blocked; the logo then only lasts until the panel closes */
  }
}
