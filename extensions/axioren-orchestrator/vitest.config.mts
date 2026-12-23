import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  resolve: {
    alias: {
      // Browser bundle external; trong test node/jsdom map về source của package.
      '@deepseek-ai/dsh-client-store': fileURLToPath(new URL('../../packages/client/store/src/index.ts', import.meta.url)),
    },
  },
  test: {
    include: ['tests/**/*.spec.js'],
    environment: 'node',
    testTimeout: 30_000,
  },
})
