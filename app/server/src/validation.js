// Field validation for POST /api/novels.
// Source: spec/domains/novels/data-model.md §5.3 (canonical messages) and
// spec/features/novels/create-novel.design.md §1.1 (field rules).
//
// collectErrors returns a map keyed by API field name; it contains every invalid
// field, so several errors can be reported together.
import { GENRE_SET } from "./genres.js";
import { MESSAGES } from "./messages.js";

const YEAR_MIN = 1000;
const YEAR_MAX = 9999;
const YEAR_RE = /^\d{4}$/;

// Trims; returns null when the result is blank (absent/whitespace-only).
export function trimOrNull(value) {
  if (value === undefined || value === null) return null;
  const trimmed = String(value).trim();
  return trimmed === "" ? null : trimmed;
}

// Coerces multipart text parts into an array (a repeated field may arrive as a
// single string when sent once).
export function asArray(value) {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

// Returns { errors, values } where values are the cleaned fields to persist.
export function collectErrors(raw) {
  const errors = {};

  const author = trimOrNull(raw.author);
  if (author === null) errors.author = MESSAGES.author;

  const titlePl = trimOrNull(raw.titlePl);
  if (titlePl === null) errors.titlePl = MESSAGES.titlePl;

  const titleOriginal = trimOrNull(raw.titleOriginal);
  if (titleOriginal === null) errors.titleOriginal = MESSAGES.titleOriginal;

  const yearRaw = trimOrNull(raw.year);
  let year = null;
  if (yearRaw === null) {
    errors.year = MESSAGES.yearRequired;
  } else if (!YEAR_RE.test(yearRaw)) {
    errors.year = MESSAGES.yearInvalid;
  } else {
    year = Number(yearRaw);
    if (year < YEAR_MIN || year > YEAR_MAX) errors.year = MESSAGES.yearInvalid;
  }

  const rawGenres = asArray(raw.genres)
    .map((g) => String(g).trim())
    .filter((g) => g !== "");
  const deduped = [...new Set(rawGenres)];
  const genres = deduped.filter((g) => GENRE_SET.has(g));
  if (rawGenres.length === 0) {
    errors.genres = MESSAGES.genresRequired;
  } else if (genres.length !== deduped.length) {
    errors.genres = MESSAGES.genresNotAllowed;
  }

  const description = trimOrNull(raw.description);

  // isFavourite: "true" / "false"; anything else defaults to false (design §1.1).
  const isFavourite = String(raw.isFavourite ?? "").toLowerCase() === "true";

  return {
    errors,
    values: {
      author,
      titlePl,
      titleOriginal,
      year,
      genres,
      description,
      isFavourite,
    },
  };
}
