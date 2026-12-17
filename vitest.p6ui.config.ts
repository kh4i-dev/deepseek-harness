import { defineConfig } from 'vitest/config'

// P6 UI lane: drives the REAL product entry (scripts/start-axioren.mjs) in a
// throwaway --home, keyless (no goal send, no model call). Separate from the
// DSH web snapshot lane on purpose — the P6 SPA is not a DSH client composition.
export default defineConfig({
  test: {
    include: ['apps/axioren-ui/tests/**/*.e2e.ts'],
    testTimeout: 240_000,
    hookTimeout: 240_000,
    fileParallelism: false,
  },
})