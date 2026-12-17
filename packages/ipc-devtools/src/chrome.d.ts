import type { MainToPanelMessage, SwOutboundPayload } from '@app/shared/types/ipc-devtools';

/** 扩展 runtime.Port 的最小面：只为调试面板声明用得到的部分，不引 @types/chrome */
export interface ExtensionPort {
  name: string;
  postMessage(message: unknown): void;
  disconnect(): void;
  onMessage: { addListener(listener: (message: unknown) => void): void };
  onDisconnect: { addListener(listener: () => void): void };
}

export interface ExtensionEvalExceptionInfo {
  isError?: boolean;
  isException?: boolean;
  description?: string;
  value?: unknown;
}

export interface ExtensionPanel {
  onShown: { addListener(listener: () => void): void };
}

/**
 * service worker 主世界挂载的三个全局。
 *
 * background.ts 写入，extension-bridge.ts 经 `executeInMainWorld` 读取；
 * 两侧都用 `globalThis as unknown as SwGlobals` 收口，不污染全局类型空间。
 */
export interface SwGlobals {
  /** 把主进程投递的消息广播给所有面板 */
  __ipcDevtoolsDispatch?: (message: MainToPanelMessage) => void;
  /** 供 preload 轮询读取面板数量与待上送消息 */
  __ipcDevtoolsState?: () => SwOutboundPayload;
  /** service worker 脚本尚未执行完时，preload 先把投递暂存在这里 */
  __ipcDevtoolsQueue?: MainToPanelMessage[];
}

declare global {
  const chrome: {
    runtime: {
      connect(info: { name: string }): ExtensionPort;
      onConnect: { addListener(listener: (port: ExtensionPort) => void): void };
      lastError?: { message?: string };
    };
    devtools: {
      inspectedWindow: {
        eval(
          expression: string,
          callback?: (result: unknown, exceptionInfo: ExtensionEvalExceptionInfo) => void,
        ): void;
      };
      network: {
        onNavigated: {
          addListener(listener: (url: string) => void): void;
          removeListener(listener: (url: string) => void): void;
        };
      };
      panels: {
        /** 当前 DevTools 主题：'default'（亮）或 'dark' */
        themeName?: string;
        /** 主题切换回调；传 null 取消订阅 */
        setThemeChangeHandler?: (callback: ((themeName: string) => void) | null) => void;
        create(
          title: string,
          iconPath: string,
          pagePath: string,
          callback?: (panel: ExtensionPanel) => void,
        ): void;
      };
    };
  };
}
