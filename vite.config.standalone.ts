import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import path from 'path'
import { viteSingleFile } from 'vite-plugin-singlefile'

// 单独构建"看板配置管理"页面的独立 HTML：
//   npx vite build -c vite.config.standalone.ts
// 输出 dist-standalone/dashboard-config.entry.html，所有资源内联，可直接离线打开。
export default defineConfig({
  plugins: [vue(), viteSingleFile()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src')
    }
  },
  build: {
    outDir: 'dist-standalone',
    assetsInlineLimit: 100000000,
    cssCodeSplit: false,
    rollupOptions: {
      input: path.resolve(__dirname, 'dashboard-config.entry.html'),
      output: {
        inlineDynamicImports: true
      }
    }
  }
})
