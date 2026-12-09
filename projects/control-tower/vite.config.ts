import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import path from 'path'

// 控制塔独立版：与 06exam 主应用同栈（Vue3 + Vite + TS + Element Plus + Pinia + ECharts）
export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src')
    }
  },
  server: {
    port: 5275
  },
  build: {
    outDir: 'dist'
  }
})
