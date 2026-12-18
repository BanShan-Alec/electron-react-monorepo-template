import path from 'node:path';
import { defineConfig } from 'vite';
import { IPC_DEVTOOLS_BRIDGE_FILE } from '../shared/src/constants/ipc-devtools.ts';

const currentDir = import.meta.dirname;

/**
 * 扩展桥产物：dist/extension-bridge.cjs（注册为扩展 service worker 的 Electron preload）
 *
 * 必须是 CommonJS（Electron `registerPreloadScript` 按 CJS 加载），且 `electron` 保持外部依赖。
 * 与页面产物共用 dist 目录，因此不能清空输出。
 */
export default defineConfig({
  root: currentDir,
  publicDir: false,
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    sourcemap: true,
    lib: {
      entry: path.resolve(currentDir, 'src/extension-bridge.ts'),
      formats: ['cjs'],
      fileName: () => IPC_DEVTOOLS_BRIDGE_FILE,
    },
    rollupOptions: {
      external: ['electron'],
    },
  },
});
