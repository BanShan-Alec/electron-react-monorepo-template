import path from 'node:path';
import { defineConfig } from '@playwright/test';

/**
 * Playwright E2E Configuration for Electron
 *
 * 配置与产物都收在 e2e/：testDir 默认即配置所在目录，产物目录用 `import.meta.dirname`
 * 锚定。`.mts` 扩展名让 Playwright 走 ESM 加载路径（`fileIsModule()` 对 .mts 直接返回
 * true，不看根 package.json 的 `type`）；若改回 `.ts`，则会被转译成 CJS，`import.meta`
 * 不可用、只能退回 `__dirname`。
 */
export default defineConfig({
  timeout: 45000,
  expect: {
    timeout: 10000,
  },
  fullyParallel: false,
  workers: 1, // Electron E2E must run sequentially to avoid display/process lock conflicts
  reporter: [
    ['list'],
    ['html', { outputFolder: path.join(import.meta.dirname, 'playwright-report'), open: 'never' }],
  ],
  outputDir: path.join(import.meta.dirname, 'test-results'),
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
