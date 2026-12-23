// Multipart parser for the create endpoint.
// Express has no built-in multipart support, so this is a small busboy-free
// reader: it detects the multipart boundary, splits the body into parts, and
// fills req.body (text fields, repeated `genres`) plus req.pictureBuffer for the
// optional `picture` file. The size ceiling is enforced here so an oversized
// upload is rejected with `picture_too_large` before validation runs.
import { MAX_PICTURE_BYTES } from "./genres.js";

function parseBoundary(contentType) {
  const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType || "");
  if (!match) return null;
  return (match[1] || match[2]).trim();
}

function addField(target, name, value) {
  if (Object.prototype.hasOwnProperty.call(target, name)) {
    if (!Array.isArray(target[name])) target[name] = [target[name]];
    target[name].push(value);
  } else {
    target[name] = value;
  }
}

function readRawBody(req, limit = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > limit) {
        reject(new Error("request body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

export function multipartMiddleware(req, res, next) {
  const contentType = req.headers["content-type"] || "";
  if (!contentType.startsWith("multipart/form-data")) {
    return next();
  }

  req.body = req.body ?? {};

  const boundary = parseBoundary(contentType);
  if (!boundary) return next();

  readRawBody(req)
    .then((raw) => {
      const delimiter = Buffer.from(`--${boundary}`);
      const parts = [];
      let index = raw.indexOf(delimiter);
      while (index !== -1) {
        const start = index + delimiter.length;
        if (raw.slice(start, start + 2).toString() === "--") break; // closing delimiter
        const nextIndex = raw.indexOf(delimiter, start);
        const end = nextIndex === -1 ? raw.length : nextIndex;
        // Trim the CRLF that precedes the next delimiter.
        parts.push(raw.slice(start, end - 2));
        index = nextIndex;
      }

      for (const part of parts) {
        const headerEnd = part.indexOf("\r\n\r\n");
        if (headerEnd === -1) continue;
        const headerText = part.slice(0, headerEnd).toString("latin1");
        const content = part.slice(headerEnd + 4);

        const nameMatch = /name="([^"]*)"/i.exec(headerText);
        if (!nameMatch) continue;
        const name = nameMatch[1];
        const filenameMatch = /filename="([^"]*)"/i.exec(headerText);

        if (filenameMatch) {
          if (name === "picture") {
            // A file part is the picture; reject transport-level overflow here.
            if (content.length > MAX_PICTURE_BYTES) {
              req.pictureTooLarge = true;
              req.pictureBuffer = content;
            } else if (!req.pictureBuffer) {
              req.pictureBuffer = content;
            }
          }
        } else {
          addField(req.body, name, content.toString("utf8"));
        }
      }
      next();
    })
    .catch(next);
}
