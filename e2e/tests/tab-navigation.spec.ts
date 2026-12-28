import { expect, test } from '@playwright/test';
import { launchElectronApp } from '../helpers/electron';

test.describe('Tab CSS 进场与托盘恢复', () => {
  test('Tab 点击同步选中并播放 CSS 进场动画', async () => {
    const ctx = await launchElectronApp();
    try {
      await expect(ctx.page.locator('body')).toHaveClass(/app-startup-ready/, {
        timeout: 10_000,
      });

      await ctx.page.getByRole('tab', { name: '调用链路' }).click();
      await expect(ctx.page).toHaveURL(/#\/architecture$/);
      await expect(ctx.page.getByRole('tab', { name: '调用链路' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      const animation = await ctx.page.locator('.tab-panel-enter').evaluate((el) => {
        const style = getComputedStyle(el);
        return { name: style.animationName, duration: style.animationDuration };
      });
      expect(animation).toEqual({ name: 'tab-panel-enter', duration: '0.2s' });

      // 快速连点回切也不被吞
      await ctx.page.getByRole('tab', { name: '总览看板' }).click();
      await ctx.page.getByRole('tab', { name: '调用链路' }).click();
      await ctx.page.getByRole('tab', { name: '总览看板' }).click();
      await expect(ctx.page).toHaveURL(/#\/dashboard$/);
      await expect(ctx.page.getByRole('tab', { name: '总览看板' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
    } finally {
      await ctx.cleanup();
    }
  });

  test('点完 Tab 立即关闭到托盘，重建后仍恢复刚点的 Tab', async () => {
    const ctx = await launchElectronApp();
    try {
      await expect(ctx.page.locator('body')).toHaveClass(/app-startup-ready/, {
        timeout: 10_000,
      });
      await ctx.page.evaluate(async () => {
        await (
          window as unknown as {
            api: {
              'config:update': (input: {
                language: 'zh-CN';
                minimizeToTray: boolean;
                closeBehaviorConfirmed: boolean;
              }) => Promise<unknown>;
            };
          }
        ).api['config:update']({
          language: 'zh-CN',
          minimizeToTray: true,
          closeBehaviorConfirmed: true,
        });
      });
      await expect(ctx.page.locator('html')).toHaveAttribute('lang', 'zh-CN');

      await ctx.page.getByRole('tab', { name: '调用链路' }).click();
      // 刻意不等待任何 effect 或动画收尾，直接销毁主窗口
      await ctx.electronApp.evaluate(({ BrowserWindow }) => {
        const homeWindow = BrowserWindow.getAllWindows().find(
          (win) => !win.isDestroyed() && !win.webContents.getURL().includes('entries/updater'),
        );
        homeWindow?.close();
      });
      await expect
        .poll(() =>
          ctx.electronApp.evaluate(({ BrowserWindow }) =>
            BrowserWindow.getAllWindows().some(
              (win) => !win.isDestroyed() && !win.webContents.getURL().includes('entries/updater'),
            ),
          ),
        )
        .toBe(false);

      await ctx.electronApp.evaluate(() => {
        (
          globalThis as unknown as {
            __trayManager: { restoreMainWindow: () => void };
          }
        ).__trayManager.restoreMainWindow();
      });
      await expect
        .poll(
          () =>
            ctx.electronApp.windows().filter((page) => !page.url().includes('entries/updater'))
              .length,
        )
        .toBe(1);
      const restoredPage = ctx.electronApp
        .windows()
        .find((page) => !page.url().includes('entries/updater'))!;
      await restoredPage.waitForLoadState('domcontentloaded');

      await expect(restoredPage).toHaveURL(/#\/architecture$/, { timeout: 10_000 });
      await expect(restoredPage.getByRole('tab', { name: '调用链路' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
    } finally {
      await ctx.cleanup();
    }
  });
});
