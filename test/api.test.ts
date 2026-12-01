import type pg from "pg"
import request from "supertest"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { createApp } from "../src/app.ts"
import { createPool } from "../src/db.ts"
import { migrate } from "../src/migrate.ts"

// The tests run against a real PostgreSQL database, so the overlap rule is tested
// where it actually lives: in the database.
let pool: pg.Pool
let app: ReturnType<typeof createApp>

beforeAll(async () => {
  pool = createPool(process.env.TEST_DATABASE_URL)
  await migrate(pool)
  app = createApp(pool)
})

beforeEach(async () => {
  await pool.query("TRUNCATE lessons, students RESTART IDENTITY")
})

afterAll(async () => {
  await pool.end()
})

const addStudent = async (name = "Mei", email = "mei@example.com") =>
  (await request(app).post("/students").send({ name, email })).body.id as number

const book = (studentId: number, startsAt: string, durationMinutes = 30) =>
  request(app).post("/lessons").send({ studentId, startsAt, durationMinutes })

describe("students", () => {
  it("adds a student and lists them", async () => {
    const res = await request(app)
      .post("/students")
      .send({ name: "  Mei  ", email: "MEI@example.com" })
    expect(res.status).toBe(201)
    expect(res.body).toEqual({ id: 1, name: "Mei", email: "mei@example.com" })

    const list = await request(app).get("/students")
    expect(list.body).toEqual([res.body])
  })

  it("rejects a duplicate email", async () => {
    await addStudent()
    const res = await request(app)
      .post("/students")
      .send({ name: "Mei 2", email: "mei@example.com" })
    expect(res.status).toBe(409)
  })

  it("rejects an invalid email", async () => {
    const res = await request(app).post("/students").send({ name: "Mei", email: "not-an-email" })
    expect(res.status).toBe(400)
    expect(res.body.issues.email).toBeDefined()
  })
})

describe("booking lessons", () => {
  it("books a lesson and works out when it ends", async () => {
    const studentId = await addStudent()
    const res = await book(studentId, "2027-01-12T16:00:00Z", 45)
    expect(res.status).toBe(201)
    expect(new Date(res.body.endsAt).toISOString()).toBe("2027-01-12T16:45:00.000Z")
  })

  it("refuses a lesson that overlaps another one", async () => {
    const mei = await addStudent()
    const tom = await addStudent("Tom", "tom@example.com")
    await book(mei, "2027-01-12T16:00:00Z", 60)

    const res = await book(tom, "2027-01-12T16:30:00Z", 30)
    expect(res.status).toBe(409)
    expect(res.body.error).toMatch(/overlaps/)
  })

  it("allows back-to-back lessons", async () => {
    const studentId = await addStudent()
    await book(studentId, "2027-01-12T16:00:00Z", 30)
    const res = await book(studentId, "2027-01-12T16:30:00Z", 30)
    expect(res.status).toBe(201)
  })

  it("refuses two overlapping bookings sent at the same moment", async () => {
    const mei = await addStudent()
    const tom = await addStudent("Tom", "tom@example.com")
    const results = await Promise.all([
      book(mei, "2027-01-12T16:00:00Z"),
      book(tom, "2027-01-12T16:00:00Z"),
    ])
    expect(results.map((res) => res.status).sort()).toEqual([201, 409])
  })

  it("only allows 30, 45 or 60 minute lessons", async () => {
    const studentId = await addStudent()
    const res = await book(studentId, "2027-01-12T16:00:00Z", 20)
    expect(res.status).toBe(400)
  })

  it("returns 404 for a student who doesn't exist", async () => {
    const res = await book(999, "2027-01-12T16:00:00Z")
    expect(res.status).toBe(404)
  })
})

describe("listing and cancelling", () => {
  it("lists lessons in order with the student's name, filtered by time", async () => {
    const studentId = await addStudent()
    await book(studentId, "2027-01-13T10:00:00Z")
    await book(studentId, "2027-01-12T16:00:00Z")

    const all = await request(app).get("/lessons")
    expect(all.body.map((lesson: { studentName: string }) => lesson.studentName)).toEqual([
      "Mei",
      "Mei",
    ])
    expect(new Date(all.body[0].startsAt).toISOString()).toBe("2027-01-12T16:00:00.000Z")

    const tuesday = await request(app)
      .get("/lessons")
      .query({ from: "2027-01-12T00:00:00Z", to: "2027-01-13T00:00:00Z" })
    expect(tuesday.body).toHaveLength(1)
  })

  it("cancelling frees the slot for someone else", async () => {
    const mei = await addStudent()
    const tom = await addStudent("Tom", "tom@example.com")
    const lesson = (await book(mei, "2027-01-12T16:00:00Z")).body

    expect((await request(app).delete(`/lessons/${lesson.id}`)).status).toBe(204)
    expect((await request(app).get("/lessons")).body).toEqual([])
    expect((await book(tom, "2027-01-12T16:00:00Z")).status).toBe(201)
  })

  it("returns 404 when cancelling a lesson twice", async () => {
    const studentId = await addStudent()
    const lesson = (await book(studentId, "2027-01-12T16:00:00Z")).body
    await request(app).delete(`/lessons/${lesson.id}`)
    expect((await request(app).delete(`/lessons/${lesson.id}`)).status).toBe(404)
  })
})
