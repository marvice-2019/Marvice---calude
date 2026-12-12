import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { databasePath } from "./db";

export const PHOTO_TYPES: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
const MAX_BYTES = 3 * 1024 * 1024;
const MAX_FILES = 40;
/** The dashboard is open in the demo, so the folder as a whole is capped too. */
const MAX_STORED = 80;

/** Uploaded menu photos sit beside the database, so they survive a redeploy. */
const uploadDir = (shop: string) => path.join(path.dirname(databasePath()), "uploads", shop);

/** A safe file name, or null. Only plain image names are accepted, so a name can never point outside the folder. */
export function safePhotoName(name: string): { name: string; ext: string } | null {
  const clean = name.trim().toLowerCase();
  const match = /^[a-z0-9][a-z0-9._-]{0,80}\.(jpg|jpeg|png|webp)$/.exec(clean);
  return match && !clean.includes("..") ? { name: clean, ext: match[1]! } : null;
}

export function uploadPath(shop: string, name: string): { path: string; ext: string } | null {
  const safe = safePhotoName(name);
  return safe ? { path: path.join(uploadDir(shop), safe.name), ext: safe.ext } : null;
}

/** Saves the photos that pass the checks and returns their names. Others are skipped. */
export async function savePhotos(shop: string, files: File[]): Promise<{ saved: Set<string>; skipped: number }> {
  const saved = new Set<string>();
  let skipped = 0;
  await mkdir(uploadDir(shop), { recursive: true });
  const stored = new Set(await readdir(uploadDir(shop)));
  for (const file of files.slice(0, MAX_FILES)) {
    const target = uploadPath(shop, file.name);
    const isNew = target && !stored.has(path.basename(target.path));
    if (!target || file.size === 0 || file.size > MAX_BYTES || (isNew && stored.size >= MAX_STORED)) { skipped++; continue; }
    stored.add(path.basename(target.path));
    await writeFile(target.path, Buffer.from(await file.arrayBuffer()));
    saved.add(path.basename(target.path));
  }
  return { saved, skipped: skipped + Math.max(0, files.length - MAX_FILES) };
}

/** Removes every uploaded photo of a shop. Only files with a safe image name are touched. */
export async function clearPhotos(shop: string): Promise<void> {
  const dir = uploadDir(shop);
  const names = await readdir(dir).catch(() => [] as string[]);
  for (const name of names) if (safePhotoName(name)) await rm(path.join(dir, name), { force: true });
}
