import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  // Set VITE_BASE_PATH=/<repo>/ when serving from a sub-path (GitHub Pages).
  base: process.env.VITE_BASE_PATH ?? '/',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          const vendor = [
            'node_modules/react/',
            'node_modules/react-dom/',
            'node_modules/scheduler/',
            'node_modules/@radix-ui/',
            'node_modules/jotai/',
          ]
          if (vendor.some((v) => id.includes(v))) return 'vendor'
        },
      },
    },
  },
})
