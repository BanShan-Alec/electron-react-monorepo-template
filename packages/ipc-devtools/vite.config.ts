import path from 'node:path';
import { defineConfig } from 'vite';

const currentDir = import.meta.dirname;

/**
 * DevTools 扩展产物（dist/ 直接作为未打包扩展目录加载）
 *
 * - devtools.html / panel.html：扩展页面（React 面板）
 * - background.js：MV3 service worker（manifest 声明 `"type": "module"`）
 * - manifest.json：来自 public/，原样拷贝
 *
 * extension-bridge.cjs 由 vite.extension-bridge.config.ts 单独构建（CommonJS，不能与页面产物共用配置）。
 */
export default defineConfig({
  root: currentDir,
  // 扩展页面按相对路径引用产物，扩展目录可整体移动
  base: './',
  publicDir: 'public',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: true,
    // 扩展页面跑在 Chromium，不需要 modulepreload polyfill；
    // 关掉后也不会再解析 `vite/modulepreload-polyfill`（经 Vite API 以非 CLI 方式构建时该子路径在 development 条件下未导出）
    modulePreload: false,
    rollupOptions: {
      input: {
        devtools: path.resolve(currentDir, 'devtools.html'),
        panel: path.resolve(currentDir, 'panel.html'),
        background: path.resolve(currentDir, 'src/background.ts'),
      },
      output: {
        // manifest 与 html 写死了入口文件名：全部落在 dist 根目录
        entryFileNames: '[name].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
});
