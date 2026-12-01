import { readdir, readFile } from "node:fs/promises"
import path from "node:path"
import type pg from "pg"

const migrationsDir = path.join(import.meta.dirname, "..", "migrations")

/**
 * Runs each .sql file in migrations/ once, in name order, and records it in
 * schema_migrations so it never runs twice. Each file runs in a transaction, so a
 * failing migration leaves the database as it was.
 */
export const migrate = async (pool: pg.Pool) => {
  await pool.query(
    "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, run_at timestamptz NOT NULL DEFAULT now())",
  )
  const { rows } = await pool.query<{ name: string }>("SELECT name FROM schema_migrations")
  const done = new Set(rows.map((row) => row.name))

  const files = (await readdir(migrationsDir)).filter((file) => file.endsWith(".sql")).sort()
  const ran: string[] = []

  for (const file of files.filter((file) => !done.has(file))) {
    const sql = await readFile(path.join(migrationsDir, file), "utf8")
    const client = await pool.connect()
    try {
      await client.query("BEGIN")
      await client.query(sql)
      await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file])
      await client.query("COMMIT")
      ran.push(file)
    } catch (error) {
      await client.query("ROLLBACK")
      throw error
    } finally {
      client.release()
    }
  }
  return ran
}
