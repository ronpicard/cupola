import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // Relative asset paths work on both username.github.io and /repository/ Pages sites.
  base: './',
  worker: { format: 'es' },
  build: {
    // three.js and the face tracker are large by nature and each load as their own file.
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: { manualChunks: (id) => (id.includes('/node_modules/three/') ? 'three' : undefined) },
    },
  },
})
