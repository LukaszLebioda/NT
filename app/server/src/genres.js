// Canonical genre list — the single source of truth for the allowed values.
// Source: spec/domains/novels/data-model.md §2.4 (canonical list + display order).
// Consumed by validation and by GET /api/genres so the client does not hard-code
// a second copy.
export const GENRES = [
  "Fantasy",
  "Science Fiction",
  "Horror",
  "Thriller",
  "Mystery",
  "Crime",
  "Romance",
  "Historical",
  "Adventure",
  "Literary",
  "Drama",
  "Poetry",
  "Non-fiction",
  "Biography",
  "Other",
];

export const GENRE_SET = new Set(GENRES);

// Allowed picture MIME types (data-model.md §3), in canonical order.
export const ALLOWED_PICTURE_MIMES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

// 5 MB ceiling; exactly this many bytes is valid (data-model.md §3).
export const MAX_PICTURE_BYTES = 5 * 1024 * 1024; // 5,242,880
