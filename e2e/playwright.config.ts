import path from 'node:path';
import { defineConfig } from '@playwright/test';

/**
 * Playwright E2E Configuration for Electron
 *
 * 配置与产物都收在 e2e/：testDir 默认即配置所在目录，产物目录用 __dirname 锚定
 * （根 package.json 无 `type: module`，Playwright 会把 TS 配置转译成 CJS，
 * 此处不能用 `import.meta.dirname`）。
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
    ['html', { outputFolder: path.join(__dirname, 'playwright-report'), open: 'never' }],
  ],
  outputDir: path.join(__dirname, 'test-results'),
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
