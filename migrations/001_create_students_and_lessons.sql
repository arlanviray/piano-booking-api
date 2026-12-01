-- Students who can book lessons.
CREATE TABLE students (
  id         serial PRIMARY KEY,
  name       text NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
  email      text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Lets the exclusion constraint below combine "=" and "&&" (overlaps) in one index.
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Booked lessons. There's one teacher, so two active lessons may never overlap in time.
CREATE TABLE lessons (
  id           serial PRIMARY KEY,
  student_id   integer NOT NULL REFERENCES students (id),
  starts_at    timestamptz NOT NULL,
  ends_at      timestamptz NOT NULL,
  cancelled_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),

  -- The database itself refuses a booking that overlaps another active one, even if two
  -- requests arrive at exactly the same moment. Cancelled lessons don't count.
  CONSTRAINT lessons_no_overlap
    EXCLUDE USING gist (tstzrange(starts_at, ends_at) WITH &&)
    WHERE (cancelled_at IS NULL)
);

CREATE INDEX lessons_starts_at ON lessons (starts_at);
