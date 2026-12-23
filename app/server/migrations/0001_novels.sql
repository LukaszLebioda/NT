-- 0001_novels.sql — novels domain tables (create-novel feature).
-- Source: spec/domains/novels/data-model.md §2 (tables, constraints, trigger).
-- Order per data-model.md §8: novels -> trigger -> novel_genres.

CREATE TABLE novels (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author             text NOT NULL,
  title_pl           text NOT NULL,
  title_original     text NOT NULL,
  published_year     smallint NOT NULL,
  description        text,
  picture_key        text,
  picture_mime       varchar(32),
  picture_size_bytes integer,
  is_favourite       boolean NOT NULL DEFAULT false,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT novels_author_not_blank
    CHECK (btrim(author) <> ''),
  CONSTRAINT novels_title_pl_not_blank
    CHECK (btrim(title_pl) <> ''),
  CONSTRAINT novels_title_original_not_blank
    CHECK (btrim(title_original) <> ''),
  CONSTRAINT novels_year_range
    CHECK (published_year BETWEEN 1000 AND 9999),
  CONSTRAINT novels_picture_mime_allowed
    CHECK (picture_mime IS NULL OR picture_mime IN
      ('image/jpeg', 'image/png', 'image/webp', 'image/gif')),
  CONSTRAINT novels_picture_size_range
    CHECK (picture_size_bytes IS NULL OR
           picture_size_bytes BETWEEN 1 AND 5242880),
  CONSTRAINT novels_picture_consistent
    CHECK (
      (picture_key IS NULL AND picture_mime IS NULL AND picture_size_bytes IS NULL)
      OR
      (picture_key IS NOT NULL AND picture_mime IS NOT NULL AND picture_size_bytes IS NOT NULL)
    ),
  CONSTRAINT novels_picture_key_unique UNIQUE (picture_key)
);

CREATE FUNCTION novels_touch_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER novels_touch_updated_at
BEFORE UPDATE ON novels
FOR EACH ROW EXECUTE FUNCTION novels_touch_updated_at();

CREATE TABLE novel_genres (
  novel_id uuid NOT NULL REFERENCES novels(id) ON DELETE CASCADE,
  genre    text NOT NULL,
  PRIMARY KEY (novel_id, genre),
  CONSTRAINT novel_genres_allowed CHECK (genre IN (
    'Fantasy', 'Science Fiction', 'Horror', 'Thriller', 'Mystery',
    'Crime', 'Romance', 'Historical', 'Adventure', 'Literary',
    'Drama', 'Poetry', 'Non-fiction', 'Biography', 'Other'
  ))
);
