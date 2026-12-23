// Canonical validation messages — data-model.md §5.3. The UI renders these and
// the tests assert them verbatim, so this module is the single source.
export const MESSAGES = {
  author: "The author is required",
  titlePl: "The Polish title is required",
  titleOriginal: "The original title is required",
  yearRequired: "The year is required",
  yearInvalid: "The year must be a valid 4-digit year (1000–9999)",
  genresRequired: "At least one genre is required",
  genresNotAllowed: "Each genre must be one of the allowed options",
  pictureType: "The picture must be a JPEG, PNG, WebP, or GIF file",
  pictureTooLarge: "The picture must be at most 5 MB",
};
