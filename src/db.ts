import pg from "pg"

/** A pool of reusable connections to PostgreSQL, set by DATABASE_URL */
export const createPool = (connectionString = process.env.DATABASE_URL) => {
  if (!connectionString) throw new Error("DATABASE_URL is not set")
  return new pg.Pool({ connectionString })
}
