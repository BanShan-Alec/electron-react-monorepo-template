import {
  IPC_DEVTOOLS_HISTORY_CHUNK_BYTES,
  IPC_DEVTOOLS_HISTORY_CHUNK_SIZE,
  IPC_DEVTOOLS_MAIN_TO_SW_CHANNEL,
  IPC_DEVTOOLS_POLL_INTERVAL_MS,
  IPC_DEVTOOLS_SW_TO_MAIN_CHANNEL,
} from '@app/shared/constants/ipc-devtools';
import type {
  IpcRecord,
  MainToPanelMessage,
  MainToSwMessage,
  PanelToMainMessage,
  SwOutboundPayload,
} from '@app/shared/types/ipc-devtools';
import type { ServiceWorkerMain, Session, StartTask } from 'electron';
import type { IpcRecorder } from '../../telemetry/ipc-recorder';

export interface IpcDevtoolsBridgeOptions {
  session: Session;
  extensionPath: string;
  extensionBridgePath: string;
  recorder: IpcRecorder;
  pollIntervalMs?: number;
  /** 启动 service worker 的额外重试次数（首启时注册可能晚于 loadExtension） */
  startRetries?: number;
  retryDelayMs?: number;
  log?: (message: string, ...args: unknown[]) => void;
}

/** 合并「本窗口」与「未归属」两桶历史，按全局序号升序 */
export function mergeHistory(own: IpcRecord[], unattributed: IpcRecord[]): IpcRecord[] {
  return [...own, ...unattributed].sort((a, b) => a.id - b.id);
}

/** 按条数与载荷字节双上限切分历史批次（至少 1 条一批） */
export function chunkRecords(
  records: IpcRecord[],
  maxCount: number = IPC_DEVTOOLS_HISTORY_CHUNK_SIZE,
  maxBytes: number = IPC_DEVTOOLS_HISTORY_CHUNK_BYTES,
): IpcRecord[][] {
  const chunks: IpcRecord[][] = [];
  let current: IpcRecord[] = [];
  let bytes = 0;

  for (const record of records) {
    const size = (record.request?.length ?? 0) + (record.response?.length ?? 0);
    if (current.length > 0 && (current.length >= maxCount || bytes + size > maxBytes)) {
      chunks.push(current);
      current = [];
      bytes = 0;
    }
    current.push(record);
    bytes += size;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * 主进程 ↔ DevTools 扩展面板的数据桥（dev-only）
 *
 * 链路：主进程 --ServiceWorkerMain.send--> 扩展 service worker --runtime.Port--> 面板
 * 反向：面板 --runtime.Port--> service worker --轮询应答--> 主进程
 *
 * 面板与主进程之间不新增任何业务 IPC 通道，也不改 preload。
 */
export class IpcDevtoolsBridge {
  private sw: ServiceWorkerMain | null = null;
  private task: StartTask | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private panelCount = 0;
  private unsubscribeRecorder: (() => void) | null = null;

  public constructor(private readonly options: IpcDevtoolsBridgeOptions) {}

  /** 加载扩展并接上 service worker；成功返回 true */
  public async start(): Promise<boolean> {
    const { session: ses, extensionPath, extensionBridgePath, recorder } = this.options;

    ses.registerPreloadScript({
      type: 'service-worker',
      id: 'ipc-devtools-extension-bridge',
      filePath: extensionBridgePath,
    });

    const extension = await ses.extensions.loadExtension(extensionPath, { allowFileAccess: true });
    this.log(`extension loaded: ${extension.name} (${extension.url})`);

    const sw = (await this.startServiceWorker(extension.url)) ?? this.sw;
    if (!sw) {
      this.log('service worker 未能在重试窗口内启动，面板暂不可用');
      return false;
    }

    this.attach(sw);
    recorder.setEnabled(true);
    this.unsubscribeRecorder = recorder.subscribe((record) => {
      // 没有面板连着时不推送：主进程仍照常写缓冲，面板打开后回放即可
      if (this.panelCount === 0) return;
      this.pushToPanel({ type: 'record', record });
    });
    return true;
  }

  public stop(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.unsubscribeRecorder?.();
    this.unsubscribeRecorder = null;
    this.options.recorder.setEnabled(false);
    this.task?.end();
    this.task = null;
    this.sw = null;
  }

  private log(message: string, ...args: unknown[]): void {
    this.options.log?.(`[ipc-devtools] ${message}`, ...args);
  }

  private async startServiceWorker(scope: string): Promise<ServiceWorkerMain | null> {
    const workers = this.options.session.serviceWorkers;

    // 扩展注册可能晚于 loadExtension：注册完成后再补一次启动
    workers.on('registration-completed', () => {
      void this.tryStart(scope).then((sw) => {
        if (sw) this.attach(sw);
      });
    });

    for (let attempt = 0; attempt <= (this.options.startRetries ?? 6); attempt++) {
      // registration-completed 回调可能已经把 worker 接上了：直接复用，不再重复探测
      if (this.sw) return this.sw;

      const sw = await this.tryStart(scope);
      if (sw) return sw;

      await delay(this.options.retryDelayMs ?? 700);
      if (this.sw) return this.sw;

      const attached = this.findRunningWorker(scope);
      if (attached) return attached;
    }
    return null;
  }

  /** 从已运行的 service worker 里按 scope 找 worker；Electron 版本差异导致取不到时返回 null */
  private findRunningWorker(scope: string): ServiceWorkerMain | null {
    try {
      const workers = this.options.session.serviceWorkers;
      const running = Object.values(workers.getAllRunning());
      const match = running.find((info) => info.scope.startsWith(scope));
      if (!match?.versionId) return null;
      return workers.getWorkerFromVersionID(match.versionId) ?? null;
    } catch (err) {
      this.log('getWorkerFromVersionID failed', err);
      return null;
    }
  }

  private async tryStart(scope: string): Promise<ServiceWorkerMain | null> {
    try {
      return (await this.options.session.serviceWorkers.startWorkerForScope(scope)) ?? null;
    } catch (err) {
      this.log('startWorkerForScope failed', err);
      return null;
    }
  }

  private attach(sw: ServiceWorkerMain): void {
    if (this.sw) return;
    this.sw = sw;
    // startTask 让 service worker 在应用存活期间保持运行（MV3 默认会被回收）
    this.task = sw.startTask();
    sw.ipc.on(IPC_DEVTOOLS_SW_TO_MAIN_CHANNEL, (_event, payload: SwOutboundPayload) => {
      this.handleSwOutbound(payload);
    });
    this.startPolling();
    this.log(`service worker attached: ${sw.scope}`);
  }

  private startPolling(): void {
    if (this.pollTimer) return;
    this.pollTimer = setInterval(() => {
      this.sendToSw({ kind: 'poll' });
    }, this.options.pollIntervalMs ?? IPC_DEVTOOLS_POLL_INTERVAL_MS);
    this.pollTimer.unref?.();
  }

  private sendToSw(message: MainToSwMessage): void {
    if (!this.sw) return;
    try {
      this.sw.send(IPC_DEVTOOLS_MAIN_TO_SW_CHANNEL, message);
    } catch (err) {
      this.log('send to service worker failed', err);
    }
  }

  private pushToPanel(message: MainToPanelMessage): void {
    this.sendToSw({ kind: 'to-panel', message });
  }

  private handleSwOutbound(payload: SwOutboundPayload): void {
    if (!payload || typeof payload !== 'object') return;
    this.panelCount = Number(payload.panelCount) || 0;
    if (payload.error) this.log(`service worker 报告错误: ${payload.error}`);

    for (const message of payload.messages ?? []) {
      this.handlePanelMessage(message);
    }
  }

  private handlePanelMessage(message: PanelToMainMessage): void {
    if (!message || typeof message !== 'object') return;

    if (message.type === 'hello') {
      this.sendHistory(message.webContentsId);
      return;
    }

    if (message.type === 'clear') {
      const { recorder } = this.options;
      recorder.clear(message.webContentsId);
      // 未归属桶不属任何窗口，清空时一并清掉，避免面板里残留「别人的」行
      recorder.clear(null);
      this.pushToPanel({ type: 'cleared', webContentsId: message.webContentsId });
    }
  }

  private sendHistory(webContentsId: number | null): void {
    const { recorder } = this.options;
    const records = mergeHistory(recorder.getHistory(webContentsId), recorder.getHistory(null));

    this.pushToPanel({ type: 'history-begin', webContentsId, total: records.length });
    for (const chunk of chunkRecords(records)) {
      this.pushToPanel({ type: 'history-chunk', webContentsId, records: chunk });
    }
    this.pushToPanel({ type: 'history-end', webContentsId });
  }
}
