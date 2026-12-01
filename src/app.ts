import express, { type ErrorRequestHandler } from "express"
import type pg from "pg"
import { z } from "zod"
import { idParam, lessonRange, newLesson, newStudent } from "./validation.ts"

// PostgreSQL error codes this API turns into friendly responses
const UNIQUE_VIOLATION = "23505"
const FOREIGN_KEY_VIOLATION = "23503"
const EXCLUSION_VIOLATION = "23P01"

/** Builds the API around a database pool, so tests can pass in their own */
export const createApp = (pool: pg.Pool) => {
  const app = express()
  app.use(express.json())

  app.get("/health", async (_req, res) => {
    await pool.query("SELECT 1")
    res.json({ ok: true })
  })

  app.post("/students", async (req, res) => {
    const { name, email } = newStudent.parse(req.body)
    const { rows } = await pool.query(
      "INSERT INTO students (name, email) VALUES ($1, $2) RETURNING id, name, email",
      [name, email],
    )
    res.status(201).json(rows[0])
  })

  app.get("/students", async (_req, res) => {
    const { rows } = await pool.query("SELECT id, name, email FROM students ORDER BY name")
    res.json(rows)
  })

  app.post("/lessons", async (req, res) => {
    const { studentId, startsAt, durationMinutes } = newLesson.parse(req.body)
    const { rows } = await pool.query(
      `INSERT INTO lessons (student_id, starts_at, ends_at)
       VALUES ($1, $2, $2::timestamptz + make_interval(mins => $3))
       RETURNING id, student_id AS "studentId", starts_at AS "startsAt", ends_at AS "endsAt"`,
      [studentId, startsAt, durationMinutes],
    )
    res.status(201).json(rows[0])
  })

  // Active lessons with the student's name, optionally between two times
  app.get("/lessons", async (req, res) => {
    const { from, to } = lessonRange.parse(req.query)
    const { rows } = await pool.query(
      `SELECT l.id, l.starts_at AS "startsAt", l.ends_at AS "endsAt",
              s.id AS "studentId", s.name AS "studentName"
       FROM lessons l
       JOIN students s ON s.id = l.student_id
       WHERE l.cancelled_at IS NULL
         AND ($1::timestamptz IS NULL OR l.ends_at > $1)
         AND ($2::timestamptz IS NULL OR l.starts_at < $2)
       ORDER BY l.starts_at`,
      [from ?? null, to ?? null],
    )
    res.json(rows)
  })

  // Cancelling keeps the row for history and frees the slot
  app.delete("/lessons/:id", async (req, res) => {
    const id = idParam.parse(req.params.id)
    const { rowCount } = await pool.query(
      "UPDATE lessons SET cancelled_at = now() WHERE id = $1 AND cancelled_at IS NULL",
      [id],
    )
    if (rowCount === 0) {
      res.status(404).json({ error: "Lesson not found" })
      return
    }
    res.status(204).end()
  })

  app.use((_req, res) => {
    res.status(404).json({ error: "Not found" })
  })

  // Express 5 sends errors from async routes here
  const handleErrors: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: "Invalid request", issues: z.flattenError(error).fieldErrors })
    } else if (error?.code === UNIQUE_VIOLATION) {
      res.status(409).json({ error: "A student with this email already exists" })
    } else if (error?.code === FOREIGN_KEY_VIOLATION) {
      res.status(404).json({ error: "Student not found" })
    } else if (error?.code === EXCLUSION_VIOLATION) {
      res.status(409).json({ error: "That time overlaps another lesson" })
    } else if (error?.type === "entity.parse.failed") {
      res.status(400).json({ error: "Body must be valid JSON" })
    } else {
      console.error(error)
      res.status(500).json({ error: "Something went wrong" })
    }
  }
  app.use(handleErrors)

  return app
}
