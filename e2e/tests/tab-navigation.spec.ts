import { expect, test } from '@playwright/test';
import { launchElectronApp } from '../helpers/electron';

test.describe('Tab 进场动画与托盘恢复', () => {
  test('Tab 点击同步选中并播放进场动画，文档站每次切入均重播且不重建 iframe', async () => {
    const ctx = await launchElectronApp();
    try {
      await expect(ctx.page.locator('body')).toHaveClass(/app-startup-ready/, {
        timeout: 10_000,
      });

      // 给看板 DOM 打节点标记，并监听 CSS 进场动画启动次数（验证看板不重挂、切回动画重播）
      await ctx.page.evaluate(() => {
        const w = window as unknown as {
          __animStarts?: number;
          __dashNode?: Element;
          __waapiDurations?: number[];
        };
        w.__animStarts = 0;
        w.__waapiDurations = [];
        const originalAnimate = Element.prototype.animate;
        Element.prototype.animate = function (
          this: Element,
          keyframes: Keyframe[] | PropertyIndexedKeyframes | null,
          options?: number | KeyframeAnimationOptions,
        ) {
          if (JSON.stringify(keyframes).includes('translateX(24px)')) {
            const duration = typeof options === 'number' ? options : Number(options?.duration ?? 0);
            w.__waapiDurations?.push(duration);
          }
          return originalAnimate.call(this, keyframes, options);
        };
        document.addEventListener('animationstart', (event) => {
          if ((event as AnimationEvent).animationName === 'tab-panel-enter') {
            w.__animStarts = (w.__animStarts ?? 0) + 1;
          }
        });
        const dashPanel = document.querySelector('main .ant-card')?.closest('.tab-panel-enter');
        if (dashPanel) w.__dashNode = dashPanel;
      });

      await ctx.page.getByRole('tab', { name: '调用链路' }).click();
      await expect(ctx.page).toHaveURL(/#\/architecture$/);
      await expect(ctx.page.getByRole('tab', { name: '调用链路' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      const animation = await ctx.page.locator('.tab-panel-enter:visible').evaluate((el) => {
        const style = getComputedStyle(el);
        return { name: style.animationName, duration: style.animationDuration };
      });
      expect(animation).toEqual({ name: 'tab-panel-enter', duration: '0.2s' });

      // 切回看板后仍是同一棵看板 DOM，且进场动画重新播放
      await ctx.page.getByRole('tab', { name: '总览看板' }).click();
      await expect
        .poll(() =>
          ctx.page.evaluate(() => {
            const w = window as unknown as { __animStarts?: number; __dashNode?: Element | null };
            const dashPanel = document.querySelector('main .ant-card')?.closest('.tab-panel-enter');
            return {
              sameDom: Boolean(dashPanel && dashPanel === w.__dashNode),
              animCount: w.__animStarts ?? 0,
            };
          }),
        )
        .toEqual({ sameDom: true, animCount: 2 });

      // 首次切入文档站即播放 WAAPI 进场动画
      await ctx.page.getByRole('tab', { name: '文档站' }).click();
      await expect(ctx.page).toHaveURL(/#\/docs$/);
      await expect(ctx.page.getByRole('tab', { name: '文档站' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      await expect
        .poll(() =>
          ctx.page.evaluate(
            () => (window as unknown as { __waapiDurations?: number[] }).__waapiDurations ?? [],
          ),
        )
        .toEqual([200]);

      // 标记 iframe 节点，切走再切回：iframe 不重建，且 visibility 重显时再次播放动画
      await ctx.page.evaluate(() => {
        const iframe = document.querySelector('iframe');
        if (iframe) (iframe as Element & { __keepAliveMarker?: boolean }).__keepAliveMarker = true;
      });
      await ctx.page.getByRole('tab', { name: '总览看板' }).click();
      await expect(ctx.page.locator('iframe[title]')).toHaveCount(1);
      await ctx.page.getByRole('tab', { name: '文档站' }).click();
      await expect
        .poll(() =>
          ctx.page.evaluate(() => {
            const iframe = document.querySelector('iframe') as
              | (Element & { __keepAliveMarker?: boolean })
              | null;
            return {
              sameIframe: Boolean(iframe?.__keepAliveMarker),
              waapiDurations:
                (window as unknown as { __waapiDurations?: number[] }).__waapiDurations ?? [],
            };
          }),
        )
        .toEqual({ sameIframe: true, waapiDurations: [200, 200] });

      // 回到看板：快速连点也不被吞
      await ctx.page.getByRole('tab', { name: '调用链路' }).click();
      await ctx.page.getByRole('tab', { name: '总览看板' }).click();
      await expect(ctx.page).toHaveURL(/#\/dashboard$/);
      await expect(ctx.page.getByRole('tab', { name: '总览看板' })).toHaveAttribute(
        'aria-selected',
        'true',
      );

      // 未知 hash 必须经 <Redirect replace> 收口到 /dashboard（防 isKnownRoute 恒真回归）
      await ctx.page.evaluate(() => {
        window.location.hash = '/unknown-tab';
      });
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
