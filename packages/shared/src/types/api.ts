import { IPC_CHANNELS } from '../constants/ipc-channels';
import type { CalculateInput } from '../schemas/calculator';
import type { CloseBehaviorChoice } from '../schemas/close-behavior';
import type { AppConfig, UpdateConfigInput } from '../schemas/config';
import type { StepInput } from '../schemas/counter';
import type { LogInput, PerformActionInput } from '../schemas/diagnostics';
import type { OpenDirectoryInput, OpenFileInput, SaveFileInput } from '../schemas/dialog';
import type { OpenExternalInput, ShowItemInFolderInput } from '../schemas/shell';
import type { UpdaterCheckInput } from '../schemas/updater';
import type { CalculateResult } from './calculator';
import type { CounterResult } from './counter';
import type { ActionResult, OpenLogFolderResult } from './diagnostics';
import type { FileDialogResult, SaveFileDialogResult } from './dialog';
import type { Result } from './result';
import type { AutoLaunchStatus, PingResult, SystemInfo } from './system';
import type { IpcCallOptions } from './telemetry';
import type { UpdaterProgress, UpdaterSnapshot } from './updater';
import type { UsbDeviceItem } from './usb';

export type Unsubscribe = () => void;

declare const STICKY_EVENT_BRAND: unique symbol;
declare const EVENT_CHANNEL_BRAND: unique symbol;

/**
 * 粘性状态推送通道：常驻监听 + 微任务缓存重放，挂载即得最新状态（须由 preload createStickyChannel 创建）。
 */
export type StickyEventSubscriber<T> = ((cb: (data: T) => void) => Unsubscribe) & {
  readonly [STICKY_EVENT_BRAND]: 'sticky';
};

/**
 * 普通事件推送通道：标准发布订阅，错过即错过，订阅必须成对释放（须由 preload createEventChannel 创建）。
 * T 为 void 时表示无载荷通知（主进程 send 不传 payload，preload 透传 undefined，无参回调消费方无感）。
 */
export type EventChannelSubscriber<T = void> = ([T] extends [void]
  ? (cb: () => void) => Unsubscribe
  : (cb: (data: T) => void) => Unsubscribe) & {
  readonly [EVENT_CHANNEL_BRAND]: 'event';
};

/**
 * Window.api 跨端统一契约接口 (ElectronApi)
 *
 * 键即 IPC 通道常量（`IPC_CHANNELS.*`）：渲染层调用点写的就是通道名，
 * preload 的 `defineIpcBridge` 直接按键生成转发器——「方法名 ↔ 通道」这层手写配对
 * 在结构上不存在，日志 / span / 调试面板 / 代码里看到的是同一个字符串。
 *
 * 非通道成员（同步本地桥，不经 ipcRenderer、无 Result 包装）集中声明在接口开头，
 * 它们不参与 `IpcInvokeChannel` / `IpcStickyChannel` / `IpcEventChannel` 的成员判定。
 */
export interface ElectronApi {
  // ── 非通道成员：同步本地桥 ────────────────────────────────────────────────
  /** 平台标识（process.platform），供 CSS 平台类名避让系统标题栏 */
  getPlatform: () => string;
  // 遵循 specs-electron-fullstack / renderer/ipc-consumption.md 安全规范
  /** 拖拽/选中文件的真实系统路径（webUtils.getPathForFile） */
  getPathForFile: (file: File) => string;

  // ── 请求-响应通道（返回 Promise<Result<T>>） ───────────────────────────────
  [IPC_CHANNELS.USB_GET_DEVICE_LIST]: (
    _payload?: void,
    options?: IpcCallOptions,
  ) => Promise<Result<UsbDeviceItem[]>>;

  [IPC_CHANNELS.SYSTEM_PING]: (
    _payload?: void,
    options?: IpcCallOptions,
  ) => Promise<Result<PingResult>>;
  [IPC_CHANNELS.SYSTEM_GET_INFO]: (
    _payload?: void,
    options?: IpcCallOptions,
  ) => Promise<Result<SystemInfo>>;
  [IPC_CHANNELS.SYSTEM_GET_AUTO_LAUNCH_STATUS]: (
    _payload?: void,
    options?: IpcCallOptions,
  ) => Promise<Result<AutoLaunchStatus>>;

  [IPC_CHANNELS.COUNTER_GET]: (
    _payload?: void,
    options?: IpcCallOptions,
  ) => Promise<Result<CounterResult>>;
  [IPC_CHANNELS.COUNTER_INCREMENT]: (
    input?: StepInput,
    options?: IpcCallOptions,
  ) => Promise<Result<CounterResult>>;
  [IPC_CHANNELS.COUNTER_DECREMENT]: (
    input?: StepInput,
    options?: IpcCallOptions,
  ) => Promise<Result<CounterResult>>;
  [IPC_CHANNELS.COUNTER_RESET]: (
    _payload?: void,
    options?: IpcCallOptions,
  ) => Promise<Result<CounterResult>>;

  [IPC_CHANNELS.CALCULATOR_CALCULATE]: (
    input: CalculateInput,
    options?: IpcCallOptions,
  ) => Promise<Result<CalculateResult>>;

  [IPC_CHANNELS.CONFIG_GET]: (
    _payload?: void,
    options?: IpcCallOptions,
  ) => Promise<Result<AppConfig>>;
  [IPC_CHANNELS.CONFIG_UPDATE]: (
    input: UpdateConfigInput,
    options?: IpcCallOptions,
  ) => Promise<Result<AppConfig>>;
  [IPC_CHANNELS.CONFIG_RESET]: (
    _payload?: void,
    options?: IpcCallOptions,
  ) => Promise<Result<AppConfig>>;

  [IPC_CHANNELS.DIAGNOSTICS_LOG]: (
    input: LogInput,
    options?: IpcCallOptions,
  ) => Promise<Result<{ success: boolean }>>;
  [IPC_CHANNELS.DIAGNOSTICS_OPEN_LOG_FOLDER]: (
    _payload?: void,
    options?: IpcCallOptions,
  ) => Promise<Result<OpenLogFolderResult>>;
  [IPC_CHANNELS.DIAGNOSTICS_PERFORM_ACTION]: (
    input: PerformActionInput,
    options?: IpcCallOptions,
  ) => Promise<Result<ActionResult>>;

  [IPC_CHANNELS.DIALOG_OPEN_FILE]: (
    input?: OpenFileInput,
    options?: IpcCallOptions,
  ) => Promise<Result<FileDialogResult>>;
  [IPC_CHANNELS.DIALOG_OPEN_DIRECTORY]: (
    input?: OpenDirectoryInput,
    options?: IpcCallOptions,
  ) => Promise<Result<FileDialogResult>>;
  [IPC_CHANNELS.DIALOG_SAVE_FILE]: (
    input?: SaveFileInput,
    options?: IpcCallOptions,
  ) => Promise<Result<SaveFileDialogResult>>;

  [IPC_CHANNELS.SHELL_SHOW_ITEM_IN_FOLDER]: (
    input: ShowItemInFolderInput,
    options?: IpcCallOptions,
  ) => Promise<Result<{ success: boolean }>>;
  [IPC_CHANNELS.SHELL_OPEN_EXTERNAL]: (
    url: OpenExternalInput,
    options?: IpcCallOptions,
  ) => Promise<Result<{ success: boolean }>>;

  [IPC_CHANNELS.UPDATER_GET_STATE]: (
    _payload?: void,
    options?: IpcCallOptions,
  ) => Promise<Result<UpdaterSnapshot>>;
  [IPC_CHANNELS.UPDATER_CHECK]: (
    input: UpdaterCheckInput,
    options?: IpcCallOptions,
  ) => Promise<Result<UpdaterSnapshot>>;
  [IPC_CHANNELS.UPDATER_DOWNLOAD]: (
    _payload?: void,
    options?: IpcCallOptions,
  ) => Promise<Result<UpdaterSnapshot>>;
  [IPC_CHANNELS.UPDATER_CANCEL]: (
    _payload?: void,
    options?: IpcCallOptions,
  ) => Promise<Result<UpdaterSnapshot>>;
  [IPC_CHANNELS.UPDATER_INSTALL]: (
    _payload?: void,
    options?: IpcCallOptions,
  ) => Promise<Result<{ success: boolean }>>;
  [IPC_CHANNELS.UPDATER_OPEN_WINDOW]: (
    _payload?: void,
    options?: IpcCallOptions,
  ) => Promise<Result<{ success: boolean }>>;
  [IPC_CHANNELS.UPDATER_CLOSE_WINDOW]: (
    _payload?: void,
    options?: IpcCallOptions,
  ) => Promise<Result<{ success: boolean }>>;

  [IPC_CHANNELS.WINDOW_CLOSE_READY]: (
    _payload?: void,
    options?: IpcCallOptions,
  ) => Promise<Result<{ success: boolean }>>;
  [IPC_CHANNELS.WINDOW_CLOSE_RESPOND]: (
    choice: CloseBehaviorChoice,
    options?: IpcCallOptions,
  ) => Promise<Result<{ success: boolean }>>;

  // ── 推送通道（主进程 → 渲染层） ─────────────────────────────────────────────
  [IPC_CHANNELS.CONFIG_EVENT_CHANGED]: StickyEventSubscriber<AppConfig>;
  [IPC_CHANNELS.UPDATER_EVENT_STATE]: StickyEventSubscriber<UpdaterSnapshot>;
  [IPC_CHANNELS.UPDATER_EVENT_PROGRESS]: EventChannelSubscriber<UpdaterProgress>;
  [IPC_CHANNELS.WINDOW_CLOSE_REQUESTED]: EventChannelSubscriber;
}

/** 契约里「请求-响应」形态的通道键（preload 桥接表与渲染层 callIpc 共用） */
export type IpcInvokeChannel = {
  [C in keyof ElectronApi & string]: ElectronApi[C] extends (
    ...args: never[]
  ) => Promise<Result<unknown>>
    ? C
    : never;
}[keyof ElectronApi & string];

/** 契约里「粘性推送」形态的通道键 */
export type IpcStickyChannel = {
  [C in keyof ElectronApi & string]: ElectronApi[C] extends StickyEventSubscriber<unknown>
    ? C
    : never;
}[keyof ElectronApi & string];

/** 契约里「普通事件推送」形态的通道键 */
export type IpcEventChannel = {
  [C in keyof ElectronApi & string]: ElectronApi[C] extends
    | EventChannelSubscriber<unknown>
    | EventChannelSubscriber<void>
    ? C
    : never;
}[keyof ElectronApi & string];

/** 全部推送通道键（粘性 + 普通事件），供渲染层 subscribeIpc 使用 */
export type IpcPushChannel = IpcStickyChannel | IpcEventChannel;
