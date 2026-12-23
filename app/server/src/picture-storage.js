// Picture storage on the API host's upload volume (data-model.md §3).
// The database stores only the relative key plus detected mime/size.
import { randomUUID } from "node:crypto";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { EXTENSION_BY_MIME } from "./image.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Uploads root, overridable for deployments; defaults to app/server/uploads.
export const UPLOADS_ROOT = process.env.UPLOADS_DIR || path.join(__dirname, "..", "uploads");

// Builds a server-generated relative key, e.g. novels/2026/10/<uuid>.jpg.
// No client-supplied path segment is ever used (path-traversal guard).
export function buildPictureKey(mime) {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  const ext = EXTENSION_BY_MIME[mime];
  return `novels/${year}/${month}/${randomUUID()}.${ext}`;
}

// Absolute path for a stored key; only ever called with a server-generated key.
export function absolutePathFor(key) {
  return path.join(UPLOADS_ROOT, key);
}

// Writes the validated picture and returns its relative key.
export async function writePicture(buffer, mime) {
  const key = buildPictureKey(mime);
  const absolute = absolutePathFor(key);
  await mkdir(path.dirname(absolute), { recursive: true });
  await writeFile(absolute, buffer);
  return key;
}

// Removes a stored file; used to roll back after a failed transaction.
export async function unlinkPicture(key) {
  if (!key) return;
  try {
    await unlink(absolutePathFor(key));
  } catch {
    // Already gone or never written — rollback stays best-effort.
  }
}
