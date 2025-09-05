import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
  server: {
    proxy: {
      // Proxy API calls to the flask backend
      '/api': 'http://localhost:45231',
      '/socket.io': {
        target: 'http://localhost:45231',
        ws: true,
      }
    }
  }
})
