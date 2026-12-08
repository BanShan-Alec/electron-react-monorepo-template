import { IPC_DEVTOOLS_PANEL_PORT } from '@app/shared/constants/ipc-devtools';
import type {
  MainToPanelMessage,
  PanelToMainMessage,
  SwOutboundPayload,
} from '@app/shared/types/ipc-devtools';
import type { ExtensionPort, SwGlobals } from './chrome';

/**
 * 扩展 service worker：主进程与面板之间的中转站。
 *
 * - 主进程 → SW：`ServiceWorkerMain.send` 触发 SW preload，preload 经
 *   `contextBridge.executeInMainWorld` 调用本文件挂到主世界的 `__ipcDevtoolsDispatch`
 * - 面板 → SW：`chrome.runtime.connect` 端口，面板消息先入队，等主进程轮询取走
 *
 * 主进程无法直接向扩展 service worker 发消息（Electron 45 未提供该能力），
 * 因此反向链路走 preload 的 `ipcRenderer.send`，由主进程每 500ms 轮询一次。
 */
const ports = new Set<ExtensionPort>();
const outbound: PanelToMainMessage[] = [];
const swGlobals = globalThis as unknown as SwGlobals;

function dispatch(message: MainToPanelMessage): void {
  for (const port of ports) {
    try {
      port.postMessage(message);
    } catch {
      // 面板已关闭：顺手摘掉，避免后续广播反复失败
      ports.delete(port);
    }
  }
}

function readState(): SwOutboundPayload {
  return { panelCount: ports.size, messages: outbound.splice(0, outbound.length) };
}

swGlobals.__ipcDevtoolsDispatch = dispatch;
swGlobals.__ipcDevtoolsState = readState;

// SW 脚本执行完成前 preload 可能已收到主进程投递：补发暂存队列
for (const message of swGlobals.__ipcDevtoolsQueue?.splice(0) ?? []) {
  dispatch(message);
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== IPC_DEVTOOLS_PANEL_PORT) return;

  ports.add(port);
  port.onMessage.addListener((message) => {
    outbound.push(message as PanelToMainMessage);
  });
  port.onDisconnect.addListener(() => {
    ports.delete(port);
  });
});
