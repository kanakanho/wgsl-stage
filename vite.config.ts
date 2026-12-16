import { resolve } from 'node:path'
import process from 'node:process'
import { defineConfig } from 'vite'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [],
  base: process.env.GITHUB_PAGES ? 'wgsl-stage' : './',
  build: {
    rollupOptions: {
      // ステージ (/) と、画面いっぱいの光の線 (/lines/) の 2 ページ
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        lines: resolve(import.meta.dirname, 'lines/index.html'),
      },
    },
  },
})
