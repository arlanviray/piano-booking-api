import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    // the tests share one database, so run the files one after another
    fileParallelism: false,
  },
})
