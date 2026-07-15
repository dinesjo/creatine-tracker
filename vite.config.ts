import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              // R3F's Canvas registers the complete Three namespace. Keep its
              // upstream modules as separate, cacheable lazy dependencies.
              name: 'three',
              test: /node_modules[\\/]three[\\/]/,
              maxSize: 400 * 1024,
            },
          ],
        },
      },
    },
  },
  server: {
    host: '127.0.0.1',
  },
  test: {
    environment: 'node',
  },
})
