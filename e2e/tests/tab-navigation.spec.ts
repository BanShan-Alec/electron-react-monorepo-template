import { expect, test } from '@playwright/test';
import { launchElectronApp } from '../helpers/electron';

declare global {
  interface Window {
    __tabViewTransitions?: Array<{
      types: string[];
      animationNames: string[];
    }>;
  }
}

test.describe('Tab 切换与托盘恢复', () => {
  test('Tab 切换触发带方向的 React ViewTransition 动画', async () => {
    const ctx = await launchElectronApp();
    try {
      await expect(ctx.page.locator('body')).toHaveClass(/app-startup-ready/, {
        timeout: 10_000,
      });
      await ctx.page.evaluate(() => {
        window.__tabViewTransitions = [];
        const original = document.startViewTransition.bind(document);
        document.startViewTransition = ((options: StartViewTransitionOptions) => {
          const transition = original(options);
          const types = Array.isArray(options) ? [] : (options.types ?? []);
          void transition.ready.then(() => {
            const forwardName = getComputedStyle(
              document.documentElement,
              '::view-transition-new(app-tab-panel)',
            ).animationName;
            window.__tabViewTransitions?.push({
              types: [...types],
              animationNames: [forwardName],
            });
          });
          return transition;
        }) as Document['startViewTransition'];
      });

      await ctx.page.getByRole('tab', { name: '调用链路' }).click();
      await expect(ctx.page).toHaveURL(/#\/architecture$/);
      await expect
        .poll(() =>
          ctx.page.evaluate(() =>
            (window.__tabViewTransitions ?? []).filter((item) =>
              item.types.includes('tab-forward'),
            ),
          ),
        )
        .toEqual([{ types: ['tab-forward'], animationNames: ['tab-panel-enter-right'] }]);

      await ctx.page.getByRole('tab', { name: '总览看板' }).click();
      await expect
        .poll(() =>
          ctx.page.evaluate(() =>
            (window.__tabViewTransitions ?? []).some((item) => item.types.includes('tab-backward')),
          ),
        )
        .toBe(true);
    } finally {
      await ctx.cleanup();
    }
  });

  test('关闭到托盘销毁重建主窗口后恢复上次停留的 Tab', async () => {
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
      await expect(ctx.page).toHaveURL(/#\/architecture$/);
      await expect(ctx.page.getByRole('tab', { name: '调用链路' })).toHaveAttribute(
        'aria-selected',
        'true',
      );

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

      // 走托盘恢复入口；若生命周期事件已先行触发重建，restoreMainWindow 只会复用现有窗口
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
