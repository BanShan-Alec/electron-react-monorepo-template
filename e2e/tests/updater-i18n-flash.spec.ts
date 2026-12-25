import { expect, test } from '../helpers/fixture';

/**
 * 回归：英文模式下打开更新窗口，首帧不得出现中文（Source-as-Key 源文案）。
 *
 * 观测窗口由 addInitScript 在文档生命周期起点安装 MutationObserver + 定时采样，
 * 记录任何时刻 body 中出现 CJK 文案的快照；首帧语言链路（主进程 query 预置 +
 * 挂载前加载语言包）生效后，英文模式下该记录必须为空。
 */
test('英文模式下打开更新窗口首帧即为英文，不闪中文', async ({ page, electronApp }) => {
  // 关闭可能残留的更新窗口，确保观测覆盖的是完整冷启动链路
  await electronApp.evaluate(({ BrowserWindow }) => {
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed() && win.webContents.getURL().includes('entries/updater')) {
        win.destroy();
      }
    }
  });

  await page.evaluate(async () => {
    await (window as any).api?.['config:update']?.({ language: 'en-US' });
  });
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-US');

  await electronApp.context().addInitScript(() => {
    const CJK = /[\u4e00-\u9fff]/;
    const log: { lang: string; text: string }[] = [];
    (window as any).__i18nFlashLog = log;
    const scan = () => {
      const body = document.body;
      if (!body) return;
      const text = body.innerText || '';
      if (CJK.test(text)) {
        log.push({
          lang: document.documentElement.lang,
          text: text.replace(/\s+/g, ' ').slice(0, 120),
        });
      }
    };
    const start = () => {
      new MutationObserver(scan).observe(document.documentElement, {
        childList: true,
        subtree: true,
        characterData: true,
      });
      scan();
      const timer = setInterval(scan, 5);
      window.addEventListener('beforeunload', () => clearInterval(timer));
    };
    if (document.documentElement) start();
    else document.addEventListener('DOMContentLoaded', start);
  });

  const [updaterPage] = await Promise.all([
    electronApp.waitForEvent('window'),
    page.getByRole('button', { name: /检查更新|Check for updates/ }).click(),
  ]);
  await updaterPage.waitForLoadState('domcontentloaded');

  // 稳定态界面为英文（语言属性 + 与状态无关的小节标签），且整个生命周期内未出现任何中文
  await expect(updaterPage.locator('html')).toHaveAttribute('lang', 'en-US');
  await expect(updaterPage.getByText('App updates')).toBeVisible();
  await expect(updaterPage.getByRole('button', { name: 'Close' }).first()).toBeVisible();
  await updaterPage.waitForTimeout(300);

  const flashLog = await updaterPage.evaluate(() => (window as any).__i18nFlashLog);
  expect(flashLog).toEqual([]);

  // 清理共享 app 状态，避免污染同进程后续用例
  await electronApp.evaluate(({ BrowserWindow }) => {
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed() && win.webContents.getURL().includes('entries/updater')) {
        win.destroy();
      }
    }
  });
  await page.evaluate(async () => {
    await (window as any).api?.['config:update']?.({ language: 'zh-CN' });
  });
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
});
