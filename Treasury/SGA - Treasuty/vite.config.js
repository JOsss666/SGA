import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'

// https://vite.dev/config/

// 

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@appGuides': resolve(__dirname, '../../GeneralDocmentation/userGuides/appGuides')
    },
    dedupe: ['react', 'react-dom']
  },
  server: {
    fs: {
      allow: [
        resolve(__dirname),
        resolve(__dirname, '../../GeneralDocmentation/userGuides/appGuides')
      ]
    }
  },
})
