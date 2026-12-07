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
 */
export interface ElectronApi {
  usb: {
    getDeviceList: (_payload?: void, options?: IpcCallOptions) => Promise<Result<UsbDeviceItem[]>>;
  };
  system: {
    ping: (_payload?: void, options?: IpcCallOptions) => Promise<Result<PingResult>>;
    getSystemInfo: (_payload?: void, options?: IpcCallOptions) => Promise<Result<SystemInfo>>;
    getAutoLaunchStatus: (
      _payload?: void,
      options?: IpcCallOptions,
    ) => Promise<Result<AutoLaunchStatus>>;
    getPlatform: () => string;
  };
  counter: {
    get: (_payload?: void, options?: IpcCallOptions) => Promise<Result<CounterResult>>;
    increment: (input?: StepInput, options?: IpcCallOptions) => Promise<Result<CounterResult>>;
    decrement: (input?: StepInput, options?: IpcCallOptions) => Promise<Result<CounterResult>>;
    reset: (_payload?: void, options?: IpcCallOptions) => Promise<Result<CounterResult>>;
  };
  calculator: {
    calculate: (
      input: CalculateInput,
      options?: IpcCallOptions,
    ) => Promise<Result<CalculateResult>>;
  };
  window: {
    onCloseRequested: EventChannelSubscriber;
    closeReady: (
      _payload?: void,
      options?: IpcCallOptions,
    ) => Promise<Result<{ success: boolean }>>;
    closeRespond: (
      choice: CloseBehaviorChoice,
      options?: IpcCallOptions,
    ) => Promise<Result<{ success: boolean }>>;
  };
  config: {
    get: (_payload?: void, options?: IpcCallOptions) => Promise<Result<AppConfig>>;
    update: (input: UpdateConfigInput, options?: IpcCallOptions) => Promise<Result<AppConfig>>;
    reset: (_payload?: void, options?: IpcCallOptions) => Promise<Result<AppConfig>>;
    onChanged: StickyEventSubscriber<AppConfig>;
  };
  diagnostics: {
    log: (input: LogInput, options?: IpcCallOptions) => Promise<Result<{ success: boolean }>>;
    openLogFolder: (
      _payload?: void,
      options?: IpcCallOptions,
    ) => Promise<Result<OpenLogFolderResult>>;
    performAction: (
      input: PerformActionInput,
      options?: IpcCallOptions,
    ) => Promise<Result<ActionResult>>;
  };
  dialog: {
    openFile: (
      input?: OpenFileInput,
      options?: IpcCallOptions,
    ) => Promise<Result<FileDialogResult>>;
    openDirectory: (
      input?: OpenDirectoryInput,
      options?: IpcCallOptions,
    ) => Promise<Result<FileDialogResult>>;
    saveFile: (
      input?: SaveFileInput,
      options?: IpcCallOptions,
    ) => Promise<Result<SaveFileDialogResult>>;
  };
  shell: {
    showItemInFolder: (
      input: ShowItemInFolderInput,
      options?: IpcCallOptions,
    ) => Promise<Result<{ success: boolean }>>;
    openExternal: (
      url: OpenExternalInput,
      options?: IpcCallOptions,
    ) => Promise<Result<{ success: boolean }>>;
  };
  updater: {
    getState: (_payload?: void, options?: IpcCallOptions) => Promise<Result<UpdaterSnapshot>>;
    check: (input: UpdaterCheckInput, options?: IpcCallOptions) => Promise<Result<UpdaterSnapshot>>;
    download: (_payload?: void, options?: IpcCallOptions) => Promise<Result<UpdaterSnapshot>>;
    cancel: (_payload?: void, options?: IpcCallOptions) => Promise<Result<UpdaterSnapshot>>;
    install: (_payload?: void, options?: IpcCallOptions) => Promise<Result<{ success: boolean }>>;
    openWindow: (
      _payload?: void,
      options?: IpcCallOptions,
    ) => Promise<Result<{ success: boolean }>>;
    closeWindow: (
      _payload?: void,
      options?: IpcCallOptions,
    ) => Promise<Result<{ success: boolean }>>;
    onStateChanged: StickyEventSubscriber<UpdaterSnapshot>;
    onProgressChanged: EventChannelSubscriber<UpdaterProgress>;
  };
  // 遵循 specs-electron-fullstack / renderer/ipc-consumption.md 安全规范
  getPathForFile: (file: File) => string;
}
