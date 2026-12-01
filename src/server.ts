import { createApp } from "./app.ts"
import { createPool } from "./db.ts"
import { migrate } from "./migrate.ts"

const pool = createPool()
const ran = await migrate(pool)
if (ran.length) console.log(`Ran migrations: ${ran.join(", ")}`)

const port = Number(process.env.PORT ?? 3000)
createApp(pool).listen(port, () => {
  console.log(`Piano booking API on http://localhost:${port}`)
})
