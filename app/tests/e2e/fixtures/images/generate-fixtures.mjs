// Test fixture generator for the create-novel feature.
//
// Produces the image fixtures required by create-novel.design.md §4.3:
//   cover.jpg / cover.png / cover.webp / cover.gif  — small valid images
//   witcher-cover.jpg                              — small valid JPEG (scenario C4)
//   cover.pdf                                      — a real PDF, rejected by magic bytes (C5)
//   huge-cover.png                                 — valid PNG, 5,242,881 bytes (C6)
//   exactly-5mb.png                                — valid PNG, exactly 5,242,880 bytes (C18)
//
// The size-sensitive PNGs are genuine, structurally valid PNGs: a small base
// image plus one legally-framed ancillary chunk (correct length + CRC) padded to
// the exact target byte count. Magic-byte sniffing therefore still reports
// image/png, so only the size rule can reject them — exactly what the design
// requires (data-model.md §3, design §1.1 `picture`).
//
// Run: node app/tests/e2e/fixtures/images/generate-fixtures.mjs
// It is idempotent and is wired into the app/tests pretest:* scripts.

import { deflateSync } from 'node:zlib';
import { randomBytes } from 'node:crypto';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const MB = 1024 * 1024;
const FIVE_MB = 5 * MB; // 5,242,880 — the exact ceiling from the design.

// ---------------------------------------------------------------------------
// CRC32 (PNG chunk checksums) — zlib.crc32 is not available on Node 20.
// ---------------------------------------------------------------------------
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

// ---------------------------------------------------------------------------
// PNG building blocks
// ---------------------------------------------------------------------------
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'latin1');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([length, typeBuf, data, crcBuf]);
}

// A truecolor (RGB), non-interlaced PNG of a single flat colour.
function buildPng(width, height, [r, g, b]) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: truecolour RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const rowLength = 1 + width * 3; // filter byte + RGB pixels
  const raw = Buffer.alloc(rowLength * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * rowLength;
    raw[rowStart] = 0; // filter type 0 (None)
    for (let x = 0; x < width; x += 1) {
      const p = rowStart + 1 + x * 3;
      raw[p] = r;
      raw[p + 1] = g;
      raw[p + 2] = b;
    }
  }

  const iend = pngChunk('IEND', Buffer.alloc(0));
  const body = Buffer.concat([
    PNG_SIGNATURE,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    // IEND is appended by the caller (padding PNGs insert a chunk before it).
  ]);
  return { body, iend };
}

// Small valid PNG.
function validPng(width = 8, height = 8, colour = [0x33, 0x66, 0x99]) {
  const { body, iend } = buildPng(width, height, colour);
  return Buffer.concat([body, iend]);
}

// A valid PNG padded to an exact size with one ancillary chunk before IEND.
function pngWithExactSize(targetSize, colour = [0x66, 0x33, 0x99]) {
  const { body } = buildPng(8, 8, colour);
  const iendSize = 12; // length + type + crc
  const chunkOverhead = 12;
  const padLength = targetSize - body.length - chunkOverhead - iendSize;
  if (padLength < 0) {
    throw new Error(`targetSize ${targetSize} is smaller than the base PNG`);
  }
  // Ancillary (lowercase first letter => non-critical), random filler.
  const padChunk = pngChunk('npAD', randomBytes(padLength));
  const iend = pngChunk('IEND', Buffer.alloc(0));
  const out = Buffer.concat([body, padChunk, iend]);
  if (out.length !== targetSize) {
    throw new Error(`padding math off: ${out.length} !== ${targetSize}`);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Other formats
// ---------------------------------------------------------------------------
// Minimal 1x1 GIF89a (a real, decodable GIF).
const GIF_1X1 = Buffer.from(
  '47494638396101000100800000' + '000000ffffff' + '2c000000000100010000' + '0202440100' + '3b',
  'hex'
);

// Minimal valid JPEG / WebP. Base64 blobs are standard 1x1 samples; the
// generator verifies their magic bytes below and the pretest step keeps them.
const JPEG_1X1 = Buffer.from(
  '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0a' +
    'HBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAA' +
    'AAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==',
  'base64'
);
const WEBP_1X1 = Buffer.from(
  'UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=',
  'base64'
);

// A real, tiny PDF (rejected because it is not an image by content).
const PDF_MINIMAL = Buffer.from(
  '%PDF-1.4\n' +
    '1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n' +
    '2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n' +
    '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 10 10]>>endobj\n' +
    'trailer<</Root 1 0 R>>\n' +
    '%%EOF\n',
  'latin1'
);

// ---------------------------------------------------------------------------
// Write fixtures
// ---------------------------------------------------------------------------
function assertMagic(name, buf, bytes) {
  const ok = bytes.every((b, i) => buf[i] === b);
  if (!ok) {
    throw new Error(
      `${name} does not start with expected magic bytes ${bytes
        .map((b) => b.toString(16))
        .join(' ')}`
    );
  }
}

mkdirSync(__dirname, { recursive: true });

function write(name, buf) {
  const target = path.join(__dirname, name);
  writeFileSync(target, buf);
  process.stdout.write(`${String(buf.length).padStart(9)}  ${name}\n`);
}

const png = validPng();
write('cover.png', png);

const jpg = JPEG_1X1;
assertMagic('cover.jpg', jpg, [0xff, 0xd8, 0xff]);
write('cover.jpg', jpg);

const webp = WEBP_1X1;
assertMagic('cover.webp', webp, [0x52, 0x49, 0x46, 0x46]); // "RIFF"
write('cover.webp', webp);

assertMagic('cover.gif', GIF_1X1, [0x47, 0x49, 0x46]); // "GIF"
write('cover.gif', GIF_1X1);

assertMagic('cover.pdf', PDF_MINIMAL, [0x25, 0x50, 0x44, 0x46]); // "%PDF"
write('cover.pdf', PDF_MINIMAL);

// Scenario C4 names this file explicitly.
write('witcher-cover.jpg', jpg);

// Scenario C6: just over 5 MB, still a valid PNG.
write('huge-cover.png', pngWithExactSize(FIVE_MB + 1, [0x99, 0x33, 0x33]));

// Scenario C18: exactly 5 MB, still a valid PNG.
write('exactly-5mb.png', pngWithExactSize(FIVE_MB, [0x33, 0x99, 0x33]));

process.stdout.write('\nFixtures written to ' + __dirname + '\n');
