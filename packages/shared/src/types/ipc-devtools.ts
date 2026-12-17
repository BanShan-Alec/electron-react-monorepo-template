/**
 * IPC 调试面板契约（dev-only）
 *
 * 主进程记录器（packages/main/src/telemetry/ipc-recorder.ts）与 DevTools 扩展面板
 * （packages/ipc-devtools）之间传递的数据形状。面板只存在于开发态，不进生产包；
 * 载荷仅驻留内存，不落盘。
 *
 * 链路：主进程 --ServiceWorkerMain.send--> 扩展 service worker --runtime.Port--> 面板
 * 反向：面板 --runtime.Port--> service worker --轮询应答--> 主进程
 */

/** 记录类型：invoke 为主进程收到的请求，push 为主进程主动推给窗口的事件 */
export type IpcRecordKind = 'invoke' | 'push';

export interface IpcRecordError {
  message: string;
  code?: string;
}

/** 主进程内部分段耗时（毫秒）。不含 renderer → 主进程的传输时间 */
export interface IpcRecordTimings {
  /** 收到消息 → 入参校验完成 */
  validateMs: number;
  /** 校验完成 → handler 返回（含 handler 内部异步等待） */
  handlerMs: number;
  /** 收到消息 → 结果包装完成（主进程内总耗时） */
  totalMs: number;
}

export interface IpcRecord {
  /** 全局自增序号，面板据此排序与去重 */
  id: number;
  kind: IpcRecordKind;
  channel: string;
  /** invoke：发送方 webContents.id；push：目标 webContents.id；无法归属时为 null */
  webContentsId: number | null;
  /** BrowserWindow.id */
  windowId?: number;
  /** 窗口注册名（home / updater 等） */
  windowName?: string;
  /** Unix epoch 毫秒 */
  startedAt: number;
  /** 主进程内耗时；push 为 null */
  durationMs: number | null;
  ok: boolean;
  /** push 专用：窗口不存在或已销毁时为 false */
  delivered?: boolean;
  error?: IpcRecordError;
  /** 已序列化的请求载荷（invoke 入参）；push 为 null */
  request: string | null;
  /** 已序列化的响应载荷（invoke 的 Result / push 的 payload） */
  response: string | null;
  /** 载荷是否因超出上限被截断 */
  requestTruncated: boolean;
  responseTruncated: boolean;
  /** 截断前的原始字节数 */
  requestBytes: number;
  responseBytes: number;
  /** invoke 专用：调用方是否要求记录成功（recordSuccess） */
  recordSuccess?: boolean;
  /** invoke 专用：通道是否参与 span 追踪（trace: false 的通道为 false） */
  traced?: boolean;
  /** invoke 专用：调用方经 callOptions.traceId 主动预生成了本次 traceId（且该记录最终带 traceId） */
  callerTraceId?: boolean;
  traceId?: string;
  timings?: IpcRecordTimings;
}

/** 面板 → 主进程（经 service worker 轮询上送） */
export type PanelToMainMessage =
  /** webContentsId 为 null：面板没能从被检查页面读到身份，只回放未归属记录 */
  { type: 'hello'; webContentsId: number | null } | { type: 'clear'; webContentsId: number | null };

/** 主进程 → 面板（经 service worker 广播，面板按自身 webContentsId 过滤） */
export type MainToPanelMessage =
  | { type: 'record'; record: IpcRecord }
  | { type: 'history-begin'; webContentsId: number | null; total: number }
  | {
      type: 'history-chunk';
      webContentsId: number | null;
      records: IpcRecord[];
    }
  | { type: 'history-end'; webContentsId: number | null }
  | { type: 'cleared'; webContentsId: number | null };

/** 主进程 → service worker 的两种投递 */
export type MainToSwMessage = { kind: 'poll' } | { kind: 'to-panel'; message: MainToPanelMessage };

/** service worker → 主进程的轮询应答 */
export interface SwOutboundPayload {
  /** 当前连着的面板数量（主进程据此判断是否需要推送实时记录） */
  panelCount: number;
  /** 面板发来的、尚未上送的消息 */
  messages: PanelToMainMessage[];
  error?: string;
}
