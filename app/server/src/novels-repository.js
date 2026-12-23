// Novels persistence. Inserts the novel and its genres in one transaction
// (data-model.md §6: all-or-nothing; nothing is committed without its file).
import { pool } from "./db.js";
import { GENRES } from "./genres.js";

// Sorts genres into the canonical display order (data-model.md §2.4).
export function sortGenres(genres) {
  return [...genres].sort((a, b) => GENRES.indexOf(a) - GENRES.indexOf(b));
}

// values: { author, titlePl, titleOriginal, year, genres, description, isFavourite }
// picture: null | { key, mime, size }
export async function insertNovel(values, picture) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const { rows } = await client.query(
      `INSERT INTO novels
         (author, title_pl, title_original, published_year, description,
          picture_key, picture_mime, picture_size_bytes, is_favourite)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id, created_at, updated_at`,
      [
        values.author,
        values.titlePl,
        values.titleOriginal,
        values.year,
        values.description,
        picture ? picture.key : null,
        picture ? picture.mime : null,
        picture ? picture.size : null,
        values.isFavourite,
      ]
    );

    const { id, created_at, updated_at } = rows[0];

    for (const genre of values.genres) {
      await client.query("INSERT INTO novel_genres (novel_id, genre) VALUES ($1, $2)", [id, genre]);
    }

    await client.query("COMMIT");

    return {
      id,
      author: values.author,
      titlePl: values.titlePl,
      titleOriginal: values.titleOriginal,
      year: values.year,
      genres: sortGenres(values.genres),
      description: values.description,
      picture: picture
        ? {
            url: `/api/novels/${id}/picture?v=${new Date(updated_at).getTime()}`,
            mimeType: picture.mime,
          }
        : null,
      isFavourite: values.isFavourite,
      createdAt: new Date(created_at).toISOString(),
      updatedAt: new Date(updated_at).toISOString(),
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

// Loads the stored picture reference for GET /api/novels/:id/picture.
export async function findPictureById(id) {
  const { rows } = await pool.query(
    `SELECT picture_key, picture_mime, picture_size_bytes
       FROM novels
      WHERE id = $1`,
    [id]
  );
  return rows[0] ?? null;
}
