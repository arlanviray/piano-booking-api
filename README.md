# Piano booking API

[![CI](https://github.com/arlanviray/piano-booking-api/actions/workflows/ci.yml/badge.svg)](https://github.com/arlanviray/piano-booking-api/actions/workflows/ci.yml)

A small REST API for booking piano lessons with one teacher, built with Node.js, TypeScript, Express and PostgreSQL. Students book 30, 45 or 60 minute lessons, and two lessons can never overlap.

## How it works

**Node.js is the server and PostgreSQL is the database.** A request such as "book Mei for 45 minutes on Tuesday at 4pm" arrives at the Express server, which checks it and saves it in PostgreSQL. The database stores the students and lessons, and enforces the rules that keep the data correct.

A booking goes through these steps:

1. `POST /lessons` arrives with `{ "studentId": 1, "startsAt": "2027-01-12T16:00:00Z", "durationMinutes": 45 }`.
2. **Validation** (`src/validation.ts`): Zod checks the shape of the body. The student id must be a positive number, the time must include a time zone, and the length must be 30, 45 or 60. Anything else gets a `400` with the fields that were wrong.
3. **Insert** (`src/app.ts`): one SQL `INSERT` saves the lesson. PostgreSQL works out the end time (`starts_at + 45 minutes`). Values are passed as parameters (`$1`, `$2`), never pasted into the SQL, which prevents SQL injection.
4. **The database checks the rules** (`migrations/001_…sql`):
   - The student must exist (a foreign key), or the API returns `404`.
   - The lesson must not overlap another active lesson (an exclusion constraint), or the API returns `409`.
5. The new lesson comes back with `201 Created`.

### Why the overlap rule is in the database

The obvious approach is for the server to look for a clashing lesson and only then insert. But if two students press "book" at the same moment, both checks can pass before either insert happens, and the teacher ends up double-booked.

Instead, the `lessons` table has an **exclusion constraint**. It treats each lesson as a time range (`tstzrange(starts_at, ends_at)`) and refuses any new range that overlaps (`&&`) an existing one. PostgreSQL enforces this even for simultaneous requests. One test sends two clashing bookings at once and checks that exactly one succeeds.

Cancelled lessons are excluded from the rule (`WHERE cancelled_at IS NULL`), so cancelling frees the slot but keeps the lesson in the history.

### Migrations

The database tables are created by SQL files in `migrations/`. `src/migrate.ts` runs each file once, in order, inside a transaction, and records it in a `schema_migrations` table. A change to the database later means adding a new file, such as `002_add_teachers.sql`, never editing an old one.

## Endpoints

| Method   | Path                 | What it does                                                     |
| -------- | -------------------- | ---------------------------------------------------------------- |
| `GET`    | `/health`            | Checks the API can reach the database                            |
| `POST`   | `/students`          | Adds a student: `{ "name", "email" }`                            |
| `GET`    | `/students`          | Lists students by name                                           |
| `POST`   | `/lessons`           | Books a lesson: `{ "studentId", "startsAt", "durationMinutes" }` |
| `GET`    | `/lessons?from=&to=` | Lists active lessons in time order, with the student's name      |
| `DELETE` | `/lessons/:id`       | Cancels a lesson and frees the slot                              |

Errors come back as JSON with a matching status: `400` invalid request, `404` not found, `409` duplicate email or overlapping lesson.

## Run it

You need Node.js 22.18 or later and PostgreSQL installed (`brew install postgresql`). Node runs the TypeScript directly, so there's no build step.

```bash
npm install
cp .env.example .env
npm run db:start   # a private PostgreSQL in .pgdata/ on port 5433
npm run migrate    # creates the tables
npm run dev        # http://localhost:3000
```

Try it:

```bash
curl -X POST localhost:3000/students -H 'content-type: application/json' \
  -d '{"name":"Mei","email":"mei@example.com"}'

curl -X POST localhost:3000/lessons -H 'content-type: application/json' \
  -d '{"studentId":1,"startsAt":"2027-01-12T16:00:00Z","durationMinutes":45}'

curl localhost:3000/lessons
```

`npm run db:stop` stops the database.

## Scripts

| Script              | What it does                                       |
| ------------------- | -------------------------------------------------- |
| `npm run dev`       | Starts the API and restarts it when a file changes |
| `npm start`         | Starts the API                                     |
| `npm run migrate`   | Runs any new migrations                            |
| `npm test`          | Runs the tests against the test database           |
| `npm run lint`      | Checks the code with ESLint                        |
| `npm run typecheck` | Checks the types with TypeScript                   |
| `npm run format`    | Formats the code with Prettier                     |

## Tests

The tests (`test/api.test.ts`) send real HTTP requests to the app with Supertest, against a real PostgreSQL database rather than a mock, so the database rules are tested too. The tables are emptied before each test. In GitHub Actions, CI starts a fresh PostgreSQL for every run, then runs the lint, type checks, formatting check and tests.

## Project layout

```
migrations/   SQL files that create and change the tables
src/
  app.ts      the routes, and how database errors become responses
  db.ts       the connection pool
  migrate.ts  runs the migrations
  server.ts   starts the API
  validation.ts  request checks with Zod
test/         API tests against a real database
scripts/db.sh starts and stops the private development database
```
