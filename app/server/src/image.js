// Magic-byte sniffing — the authoritative picture type check (data-model.md §3).
// The client-declared MIME type and filename are never trusted.
import { ALLOWED_PICTURE_MIMES } from "./genres.js";

const startsWith = (buf, bytes) => buf.length >= bytes.length && bytes.every((b, i) => buf[i] === b);

// PNG: 89 50 4E 47 0D 0A 1A 0A
// JPEG: FF D8 FF
// GIF:  "GIF87a" / "GIF89a"
// WebP: "RIFF" ....  "WEBP" (the 4 bytes at offset 8 must be WEBP)
export function detectImageMime(buffer) {
  if (startsWith(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return "image/png";
  }
  if (startsWith(buffer, [0xff, 0xd8, 0xff])) {
    return "image/jpeg";
  }
  if (
    startsWith(buffer, [0x47, 0x49, 0x46, 0x38]) && // "GIF8"
    (buffer[4] === 0x37 || buffer[4] === 0x39) && // '7' or '9'
    buffer[5] === 0x61 // 'a'
  ) {
    return "image/gif";
  }
  if (
    startsWith(buffer, [0x52, 0x49, 0x46, 0x46]) && // "RIFF"
    buffer.length >= 12 &&
    startsWith(buffer.subarray(8), [0x57, 0x45, 0x42, 0x50]) // "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export function isAllowedMime(mime) {
  return ALLOWED_PICTURE_MIMES.includes(mime);
}

// Canonical extension for a detected MIME type; never taken from the client.
export const EXTENSION_BY_MIME = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};
