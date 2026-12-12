import { readFile } from "node:fs/promises";
import { uploadPath, PHOTO_TYPES } from "@/lib/shop-photos";

/** Serves a menu photo the outlet uploaded from the dashboard. */
export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const file = uploadPath("buco", name);
  if (!file) return new Response("Not found", { status: 404 });
  try {
    const bytes = await readFile(file.path);
    return new Response(new Uint8Array(bytes), { headers: { "Content-Type": PHOTO_TYPES[file.ext]!, "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff" } });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
