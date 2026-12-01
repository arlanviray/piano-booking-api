import { createPool } from "./db.ts"
import { migrate } from "./migrate.ts"

const pool = createPool()
const ran = await migrate(pool)
console.log(ran.length ? `Ran migrations: ${ran.join(", ")}` : "Database is up to date")
await pool.end()
