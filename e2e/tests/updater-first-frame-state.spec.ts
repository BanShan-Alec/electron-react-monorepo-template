import { expect, test } from '../helpers/fixture';

/**
 * 回归：主进程已处于「发现新版本」状态时打开更新窗口，初始快照到达前只能渲染 loading 占位，
 * 不得先显示 idle 的「保持最新」（英文 Stay up to date）再切到「发现新版本」。
 */
test('已检查到更新时打开更新窗口，不闪保持最新（loading 后直达发现新版本）', async ({
  page,
  electronApp,
}) => {
  try {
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
      const frames: { t: number; lang: string; text: string }[] = [];
      (window as any).__firstFrameLog = frames;
      let last = '';
      const scan = () => {
        const body = document.body;
        if (!body) return;
        const text = (body.innerText || '').replace(/\s+/g, ' ').trim();
        if (text && text !== last) {
          last = text;
          frames.push({
            t: Math.round(performance.now()),
            lang: document.documentElement.lang,
            text,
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

    // 主进程已检查到更新（窗口当时未打开，mockEmit 会自动弹出更新窗口）
    await electronApp.evaluate(() => {
      (globalThis as any).__updaterMock?.emit({ type: 'available', version: '2.0.0' });
    });

    const updaterPage = await electronApp.waitForEvent('window');
    await expect(updaterPage.getByRole('button', { name: 'Close' }).first()).toBeVisible();
    await expect(updaterPage.getByText('Version v2.0.0 is available')).toBeVisible();
    await updaterPage.waitForTimeout(300);

    const frames = await updaterPage.evaluate(() => (window as any).__firstFrameLog);
    const idleFlash = frames.filter((f: { text: string }) =>
      /Stay up to date|保持最新/.test(f.text),
    );
    expect(idleFlash).toEqual([]);
  } finally {
    // 清理共享 app 状态，避免污染同进程后续用例：恢复 idle、关闭更新窗口、还原中文
    await electronApp.evaluate(({ BrowserWindow }) => {
      (globalThis as any).__updaterMock?.emit({ type: 'idle' });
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
  }
});
