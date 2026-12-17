import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const root = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig({
  test: {
    root,
    include: ['tests/**/*.spec.js'],
    environment: 'node',
    testTimeout: 30_000,
  },
})
