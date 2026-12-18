import { IPC_DEVTOOLS_WC_ID_GLOBAL } from '@app/shared/constants/ipc-devtools';
import { app, BrowserWindow, session, type WebContents } from 'electron';
import { isPackaged, isTest } from '../env/runtime-env';
import type { AppModule } from '../runtime/app-module';
import type { ModuleContext } from '../runtime/module-context';
import { getIpcRecorder } from '../telemetry/ipc-recorder';
import { resolveIpcDevtoolsActivation } from './ipc-devtools/activation';
import { IpcDevtoolsBridge } from './ipc-devtools/bridge';
import { resolveExtensionPaths } from './ipc-devtools/extension-path';
import { getLogManager } from './log.module';

/**
 * 让 DevTools 前端在被遮挡 / 隐藏时也保持渲染。
 *
 * Electron PR #55858：DevTools 只在 `requestAnimationFrame` 回调里插入扩展的
 * `devtools_page` / 面板 iframe，而 rAF 在前端被判定为隐藏或遮挡时不跑，
 * 结果是 `panels.create` 回调成功但「IPC」标签永远不出现。
 */
function keepDevToolsRendering(webContents: WebContents): void {
  const apply = (): void => {
    try {
      webContents.devToolsWebContents?.setBackgroundThrottling(false);
    } catch {
      /* DevTools 正在关闭或版本不支持：面板标签可能落在 » 溢出区，不影响功能 */
    }
  };

  webContents.on('devtools-opened', apply);
  if (webContents.isDevToolsOpened()) apply();
}

/** 把窗口身份注入被检查页面，供面板经 inspectedWindow.eval 读取 */
function injectWindowIdentity(window: BrowserWindow): void {
  const webContents = window.webContents;
  keepDevToolsRendering(webContents);
  const inject = (): void => {
    if (webContents.isDestroyed()) return;
    // 走 executeJavaScript 而非 preload：不改动 @app/preload 的对外契约
    void webContents
      .executeJavaScript(`window.${IPC_DEVTOOLS_WC_ID_GLOBAL} = ${webContents.id};`)
      .catch(() => {
        /* 页面 CSP 拒绝或窗口正在销毁：面板会退化为只显示未归属记录 */
      });
  };

  webContents.on('did-finish-load', inject);
  inject();
}

/**
 * IPC 调试面板模块（默认启用）
 *
 * dev 与打包态默认装配记录器并加载扩展；扩展产物随包分发在 `resources/ipc-devtools`，
 * `IPC_DEVTOOLS=0` 可关闭（自动化测试环境默认关闭）。
 * 启用后每个窗口的 DevTools 会出现「IPC」面板，行为对齐 Network 面板。
 */
export class IpcDevtoolsModule implements AppModule {
  private readonly logger = getLogManager().scoped(this);

  public enable(_context: ModuleContext): void {
    const activation = resolveIpcDevtoolsActivation({ isTest, env: process.env });
    if (!activation.enabled) {
      this.logger.info(
        activation.reason === 'env-off'
          ? 'IPC 面板已通过环境变量关闭'
          : 'IPC 面板未启用（自动化测试环境默认关闭，IPC_DEVTOOLS=1 可开启）',
      );
      return;
    }

    app.on('browser-window-created', (_event, window) => injectWindowIdentity(window));
    for (const window of BrowserWindow.getAllWindows()) injectWindowIdentity(window);

    void app.whenReady().then(() => this.startBridge());
  }

  private async startBridge(): Promise<void> {
    // 打包态扩展落在 resources/ipc-devtools（app.getAppPath() 指向 app.asar，推导不出来）
    const paths = resolveExtensionPaths(
      app.getAppPath(),
      process.env,
      isPackaged ? process.resourcesPath : undefined,
    );
    if (!paths) {
      this.logger.warn(
        '未找到 DevTools 扩展产物，IPC 面板不可用（先执行 pnpm --filter @app/ipc-devtools build）',
      );
      return;
    }

    const bridge = new IpcDevtoolsBridge({
      session: session.defaultSession,
      extensionPath: paths.extensionPath,
      extensionBridgePath: paths.extensionBridgePath,
      recorder: getIpcRecorder(),
      log: (message, ...args) => this.logger.info(message, ...args),
    });

    try {
      const started = await bridge.start();
      if (started) this.logger.info('IPC 调试面板就绪（DevTools → IPC）');
    } catch (err) {
      this.logger.warn('IPC 调试面板启动失败，已降级为不记录', err);
      bridge.stop();
    }
  }
}

export function createIpcDevtoolsModule(): AppModule {
  return new IpcDevtoolsModule();
}
