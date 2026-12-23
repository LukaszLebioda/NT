// NovelForm — create mode.
// Contract: create-novel.design.md §3 (route /novels/new, controls) and the UI
// contract asserted by app/tests/e2e/novels/create-novel.spec.js:
//   labelled "Author", "Polish title", "Original title", "Year", "Description"
//   a "Genre" button opening a checkbox list of canonical genres
//   an <input type="file"> for the picture
//   a control labelled /favourite/i
//   a button named /save/i
//   a success confirmation in a role="status" region
//   inline canonical error messages (data-model.md §5.3)
import { useEffect, useRef, useState } from "react";

const EMPTY = {
  author: "",
  titlePl: "",
  titleOriginal: "",
  year: "",
  genres: [],
  description: "",
  isFavourite: false,
};

const FIVE_MB = 5 * 1024 * 1024;

export default function NovelForm() {
  const [genres, setGenres] = useState([]);
  const [values, setValues] = useState(EMPTY);
  const [pictureFile, setPictureFile] = useState(null);
  const [picturePreviewUrl, setPicturePreviewUrl] = useState(null);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [success, setSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const pickerRef = useRef(null);

  useEffect(() => {
    fetch("/api/genres")
      .then((res) => res.json())
      .then((data) => setGenres(data.items ?? []))
      .catch(() => setGenres([]));
  }, []);

  const update = (name, value) => setValues((prev) => ({ ...prev, [name]: value }));

  const toggleGenre = (genre) => {
    setValues((prev) => ({
      ...prev,
      genres: prev.genres.includes(genre) ? prev.genres.filter((g) => g !== genre) : [...prev.genres, genre],
    }));
  };

  // Client-side pre-check for immediate feedback; the server is authoritative.
  const onPictureChange = (event) => {
    const file = event.target.files[0] ?? null;
    if (picturePreviewUrl) URL.revokeObjectURL(picturePreviewUrl);
    setPictureFile(file);
    setPicturePreviewUrl(file ? URL.createObjectURL(file) : null);
    setSubmitError(null);
    if (file && file.size > FIVE_MB) {
      setSubmitError("The picture must be at most 5 MB");
    }
  };

  const clearPicture = () => {
    if (picturePreviewUrl) URL.revokeObjectURL(picturePreviewUrl);
    setPictureFile(null);
    setPicturePreviewUrl(null);
  };

  const onSubmit = async (event) => {
    event.preventDefault();
    setErrors({});
    setSubmitError(null);
    setSuccess(false);
    setIsSubmitting(true);

    const form = new FormData();
    form.append("author", values.author);
    form.append("titlePl", values.titlePl);
    form.append("titleOriginal", values.titleOriginal);
    form.append("year", values.year);
    for (const genre of values.genres) form.append("genres", genre);
    form.append("description", values.description);
    form.append("isFavourite", values.isFavourite ? "true" : "false");
    if (pictureFile) form.append("picture", pictureFile);

    try {
      const res = await fetch("/api/novels", { method: "POST", body: form });
      if (res.status === 201) {
        setSuccess(true);
        setValues(EMPTY);
        clearPicture();
        if (pickerRef.current) pickerRef.current.value = "";
        return;
      }
      const payload = await res.json().catch(() => null);
      const error = payload?.error;
      if (error?.fields && Object.keys(error.fields).length > 0) {
        setErrors(error.fields);
      } else if (error?.message) {
        setSubmitError(error.message);
      } else {
        setSubmitError("The novel could not be created");
      }
    } catch {
      setSubmitError("The novel could not be created");
    } finally {
      setIsSubmitting(false);
    }
  };

  const onCancel = () => {
    setValues(EMPTY);
    clearPicture();
    setErrors({});
    setSubmitError(null);
    setSuccess(false);
    if (pickerRef.current) pickerRef.current.value = "";
  };

  // REQ-011 / REQ-009: the form always shows the no-description default and the
  // default book icon when no picture is chosen.
  const hasDescription = values.description.trim() !== "";
  const previewImage = picturePreviewUrl;

  return (
    <form onSubmit={onSubmit} noValidate aria-label="Create a novel">
      {success && <p role="status">Novel created successfully</p>}
      {submitError && <p role="alert">{submitError}</p>}

      <div>
        <label htmlFor="author">Author</label>
        <input id="author" name="author" value={values.author} onChange={(e) => update("author", e.target.value)} />
        {errors.author && <p role="alert">{errors.author}</p>}
      </div>

      <div>
        <label htmlFor="titlePl">Polish title</label>
        <input id="titlePl" name="titlePl" value={values.titlePl} onChange={(e) => update("titlePl", e.target.value)} />
        {errors.titlePl && <p role="alert">{errors.titlePl}</p>}
      </div>

      <div>
        <label htmlFor="titleOriginal">Original title</label>
        <input
          id="titleOriginal"
          name="titleOriginal"
          value={values.titleOriginal}
          onChange={(e) => update("titleOriginal", e.target.value)}
        />
        {errors.titleOriginal && <p role="alert">{errors.titleOriginal}</p>}
      </div>

      <div>
        <label htmlFor="year">Year</label>
        <input
          id="year"
          name="year"
          inputMode="numeric"
          value={values.year}
          onChange={(e) => update("year", e.target.value)}
        />
        {errors.year && <p role="alert">{errors.year}</p>}
      </div>

      <div>
        <button
          type="button"
          aria-haspopup="true"
          onClick={() => {
            const el = document.getElementById("genre-list");
            if (el) el.hidden = !el.hidden;
          }}
        >
          Genre
        </button>
        <ul id="genre-list" hidden>
          {genres.map((genre) => (
            <li key={genre}>
              <label>
                <input type="checkbox" checked={values.genres.includes(genre)} onChange={() => toggleGenre(genre)} />
                {genre}
              </label>
            </li>
          ))}
        </ul>
        {errors.genres && <p role="alert">{errors.genres}</p>}
      </div>

      <div>
        <label htmlFor="picture">Picture</label>
        <input
          id="picture"
          name="picture"
          type="file"
          accept=".jpg,.jpeg,.png,.webp,.gif"
          ref={pickerRef}
          onChange={onPictureChange}
        />
        {errors.picture && <p role="alert">{errors.picture}</p>}
        {previewImage ? (
          <img src={previewImage} alt="Selected picture preview" width="120" />
        ) : (
          <img src="/default-book.svg" alt="Default book icon" width="120" />
        )}
      </div>

      <div>
        <label htmlFor="description">Description</label>
        <textarea
          id="description"
          name="description"
          value={values.description}
          onChange={(e) => update("description", e.target.value)}
        />
        {!hasDescription && <p>no description yet</p>}
      </div>

      <div>
        <label htmlFor="isFavourite">
          <input
            id="isFavourite"
            name="isFavourite"
            type="checkbox"
            checked={values.isFavourite}
            onChange={(e) => update("isFavourite", e.target.checked)}
          />
          Mark as favourite (asterisk)
        </label>
      </div>

      <div>
        <button type="submit" disabled={isSubmitting}>
          Save
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
