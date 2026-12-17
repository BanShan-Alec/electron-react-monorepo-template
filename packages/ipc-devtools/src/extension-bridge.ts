import {
  IPC_DEVTOOLS_MAIN_TO_SW_CHANNEL,
  IPC_DEVTOOLS_SW_TO_MAIN_CHANNEL,
} from '@app/shared/constants/ipc-devtools';
import type {
  MainToPanelMessage,
  MainToSwMessage,
  SwOutboundPayload,
} from '@app/shared/types/ipc-devtools';
import { contextBridge, ipcRenderer } from 'electron';
import type { SwGlobals } from './chrome';

/**
 * 扩展桥（构建为 dist/extension-bridge.cjs）
 *
 * 注册为扩展 service worker 的 Electron preload，运行在该 service worker 的隔离世界，
 * 是主进程唯一能触达的扩展进程内代码：
 * `ServiceWorkerMain.send` → 这里的 `ipcRenderer.on` → `executeInMainWorld` →
 * service worker 主世界（src/background.ts 挂的全局函数）。
 *
 * 注意：`func` 会被序列化后跳世界执行，不能引用外层作用域的任何变量。
 */
function report(payload: SwOutboundPayload): void {
  ipcRenderer.send(IPC_DEVTOOLS_SW_TO_MAIN_CHANNEL, payload);
}

ipcRenderer.on(IPC_DEVTOOLS_MAIN_TO_SW_CHANNEL, (_event, message: MainToSwMessage) => {
  if (!message || typeof message !== 'object') return;

  if (message.kind === 'poll') {
    void Promise.resolve(
      contextBridge.executeInMainWorld({
        func: (): SwOutboundPayload => {
          const read = (globalThis as unknown as SwGlobals).__ipcDevtoolsState;
          if (typeof read !== 'function') {
            return { panelCount: 0, messages: [], error: 'sw-not-ready' };
          }
          return read();
        },
      }),
    )
      .then(report)
      .catch((err: unknown) => {
        report({ panelCount: 0, messages: [], error: String(err) });
      });
    return;
  }

  void Promise.resolve(
    contextBridge.executeInMainWorld({
      func: (payload: MainToPanelMessage): void => {
        const globals = globalThis as unknown as SwGlobals;
        const dispatch = globals.__ipcDevtoolsDispatch;
        if (typeof dispatch === 'function') {
          dispatch(payload);
          return;
        }
        // service worker 脚本还没跑起来：暂存，等 background.ts 启动后补发
        globals.__ipcDevtoolsQueue ??= [];
        globals.__ipcDevtoolsQueue.push(payload);
      },
      args: [message.message],
    }),
  ).catch(() => {
    /* 面板已关闭或 service worker 正在重启：丢弃即可 */
  });
});
