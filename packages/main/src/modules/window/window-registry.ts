import type { WindowId } from '@app/shared/constants/windows';
import type { BrowserWindow } from 'electron';
import { getIpcRecorder, serializePayload } from '../../telemetry/ipc-recorder';
import { trackWindowLifecycle } from '../../telemetry/window-tracer';
import { getLogManager } from '../log.module';

const registry = new Map<WindowId, BrowserWindow>();
const reverseRegistry = new Map<BrowserWindow, WindowId>();
/** 窗口关闭后仍保留最后一次的 webContents.id，供调试面板归属「未送达」事件 */
const lastWebContentsId = new Map<WindowId, number>();

/** 记录一条主进程 → 窗口的 push 事件（仅调试面板启用时生效） */
function recordPush(
  id: WindowId,
  win: BrowserWindow | undefined,
  channel: string,
  payload: unknown,
  delivered: boolean,
): void {
  const recorder = getIpcRecorder();
  if (!recorder.isEnabled()) return;

  const serialized = serializePayload(payload);
  recorder.record({
    kind: 'push',
    channel,
    webContentsId: win ? win.webContents.id : (lastWebContentsId.get(id) ?? null),
    windowId: win?.id,
    windowName: id,
    startedAt: Date.now(),
    durationMs: null,
    ok: delivered,
    delivered,
    ...(delivered ? {} : { error: { message: '窗口不存在或已销毁，事件未送达' } }),
    request: null,
    response: serialized.text,
    requestTruncated: false,
    responseTruncated: serialized.truncated,
    requestBytes: 0,
    responseBytes: serialized.bytes,
  });
}

export function registerWindow(id: WindowId, win: BrowserWindow): void {
  registry.set(id, win);
  reverseRegistry.set(win, id);
  lastWebContentsId.set(id, win.webContents.id);
  trackWindowLifecycle(id, win);
  win.on('closed', () => {
    reverseRegistry.delete(win);
    // 按实例注销，防止旧引用覆盖新实例
    if (registry.get(id) === win) {
      registry.delete(id);
    }
    // 同步清理动态窗口的 logger 实例与文件流
    getLogManager().removeWindowLogger(id);
  });
}

export function forgetWindow(id: WindowId, win?: BrowserWindow): void {
  if (win) {
    reverseRegistry.delete(win);
    if (registry.get(id) === win) {
      registry.delete(id);
    }
  } else {
    const existing = registry.get(id);
    if (existing) {
      reverseRegistry.delete(existing);
    }
    registry.delete(id);
  }
}

export function getWindow(id: WindowId): BrowserWindow | undefined {
  const win = registry.get(id);
  if (win && !win.isDestroyed()) {
    return win;
  }
  return undefined;
}

export function getWindowName(win: BrowserWindow): WindowId | undefined {
  return reverseRegistry.get(win);
}

export function sendToWindow(id: WindowId, channel: string, payload?: unknown): boolean {
  const win = getWindow(id);
  if (win && !win.isDestroyed()) {
    if (payload === undefined) {
      win.webContents.send(channel);
    } else {
      win.webContents.send(channel, payload);
    }
    recordPush(id, win, channel, payload, true);
    return true;
  }
  recordPush(id, undefined, channel, payload, false);
  return false;
}

export function broadcast(channel: string, payload: unknown): void {
  for (const [id, win] of registry) {
    if (win && !win.isDestroyed()) {
      win.webContents.send(channel, payload);
      recordPush(id, win, channel, payload, true);
    } else {
      recordPush(id, undefined, channel, payload, false);
    }
  }
}
