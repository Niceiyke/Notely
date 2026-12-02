import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    watch: {
      // Rust creates and locks executables under this directory during Tauri builds.
      // Vite should never watch the native build output.
      ignored: ['**/src-tauri/**'],
    },
  },
  build: {
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      output: {
        // Keep the lazily-loaded Prettier formatter (dynamic import in
        // src/editor/formatter.ts) in its own chunk so the initial bundle
        // stays lean; static imports never pull prettier into main.
        manualChunks: {
          prettier: ['prettier/standalone'],
        },
      },
    },
  },
})
