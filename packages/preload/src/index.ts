// @sentry/electron/preload 通过 vite.config.ts 的 ssr.noExternal: true 完全内联打包进 dist/index.cjs，
// 运行时零外部依赖，故作为 devDependencies 安装与管理
import '@sentry/electron/preload';
import { IPC_CHANNELS } from '@app/shared/constants/ipc-channels';
import type { CalculateInput } from '@app/shared/schemas/calculator';
import type { CloseBehaviorChoice } from '@app/shared/schemas/close-behavior';
import type { AppConfig, UpdateConfigInput } from '@app/shared/schemas/config';
import type { StepInput } from '@app/shared/schemas/counter';
import type { LogInput, PerformActionInput } from '@app/shared/schemas/diagnostics';
import type { OpenDirectoryInput, OpenFileInput, SaveFileInput } from '@app/shared/schemas/dialog';
import type { OpenExternalInput, ShowItemInFolderInput } from '@app/shared/schemas/shell';
import type { UpdaterCheckInput } from '@app/shared/schemas/updater';
import type { ElectronApi } from '@app/shared/types/api';
import type { AppRuntimeEnv } from '@app/shared/types/env';
import type { IpcCallOptions } from '@app/shared/types/telemetry';
import type { UpdaterProgress, UpdaterSnapshot } from '@app/shared/types/updater';
import { APP_ENV_ARG_PREFIX, unpackRuntimeEnv } from '@app/shared/utils/env-packer';
import { contextBridge, webUtils } from 'electron';
import { loggerBridge } from './logger';
import { createEventChannel, createStickyChannel } from './push-channels';
import { invokeTraced } from './telemetry/ipc-tracer';

// 运行时环境基座同步挂载：在页面执行任何脚本前从 argv 快速解包并深度冻结暴露
const metaArg = process.argv.find((arg) => arg.startsWith(APP_ENV_ARG_PREFIX));
let runtimeEnv: AppRuntimeEnv | null = null;
if (metaArg) {
  try {
    runtimeEnv = unpackRuntimeEnv(metaArg.slice(APP_ENV_ARG_PREFIX.length));
  } catch (err) {
    console.error('[preload] Failed to unpack runtime env from additionalArguments:', err);
  }
}
contextBridge.exposeInMainWorld('__APP_ENV__', Object.freeze(runtimeEnv ?? {}));

export const apiBridge: ElectronApi = {
  usb: {
    getDeviceList: (_payload, options) =>
      invokeTraced(IPC_CHANNELS.USB_GET_DEVICE_LIST, undefined, options),
  },
  system: {
    ping: (_payload, options) => invokeTraced(IPC_CHANNELS.SYSTEM_PING, undefined, options),
    getSystemInfo: (_payload, options) =>
      invokeTraced(IPC_CHANNELS.SYSTEM_GET_INFO, undefined, options),
    getAutoLaunchStatus: (_payload, options) =>
      invokeTraced(IPC_CHANNELS.SYSTEM_GET_AUTO_LAUNCH_STATUS, undefined, options),
    getPlatform: () => process.platform,
  },
  counter: {
    get: (_payload, options) => invokeTraced(IPC_CHANNELS.COUNTER_GET, undefined, options),
    increment: (input: StepInput | undefined, options?: IpcCallOptions) =>
      invokeTraced(IPC_CHANNELS.COUNTER_INCREMENT, input, options),
    decrement: (input: StepInput | undefined, options?: IpcCallOptions) =>
      invokeTraced(IPC_CHANNELS.COUNTER_DECREMENT, input, options),
    reset: (_payload, options) => invokeTraced(IPC_CHANNELS.COUNTER_RESET, undefined, options),
  },
  calculator: {
    calculate: (input: CalculateInput, options) =>
      invokeTraced(IPC_CHANNELS.CALCULATOR_CALCULATE, input, options),
  },
  window: {
    onCloseRequested: createEventChannel(IPC_CHANNELS.WINDOW_CLOSE_REQUESTED),
    closeReady: (_payload, options) =>
      invokeTraced(IPC_CHANNELS.WINDOW_CLOSE_READY, undefined, options),
    closeRespond: (choice: CloseBehaviorChoice, options) =>
      invokeTraced(IPC_CHANNELS.WINDOW_CLOSE_RESPOND, choice, options),
  },
  config: {
    get: (_payload, options) => invokeTraced(IPC_CHANNELS.CONFIG_GET, undefined, options),
    update: (input: UpdateConfigInput, options) =>
      invokeTraced(IPC_CHANNELS.CONFIG_UPDATE, input, options),
    reset: (_payload, options) => invokeTraced(IPC_CHANNELS.CONFIG_RESET, undefined, options),
    onChanged: createStickyChannel<AppConfig>(IPC_CHANNELS.CONFIG_EVENT_CHANGED),
  },
  diagnostics: {
    log: (input: LogInput, options) => invokeTraced(IPC_CHANNELS.DIAGNOSTICS_LOG, input, options),
    openLogFolder: (_payload, options) =>
      invokeTraced(IPC_CHANNELS.DIAGNOSTICS_OPEN_LOG_FOLDER, undefined, options),
    performAction: (input: PerformActionInput, options) =>
      invokeTraced(IPC_CHANNELS.DIAGNOSTICS_PERFORM_ACTION, input, options),
  },
  dialog: {
    openFile: (input?: OpenFileInput, options?: IpcCallOptions) =>
      invokeTraced(IPC_CHANNELS.DIALOG_OPEN_FILE, input, options),
    openDirectory: (input?: OpenDirectoryInput, options?: IpcCallOptions) =>
      invokeTraced(IPC_CHANNELS.DIALOG_OPEN_DIRECTORY, input, options),
    saveFile: (input?: SaveFileInput, options?: IpcCallOptions) =>
      invokeTraced(IPC_CHANNELS.DIALOG_SAVE_FILE, input, options),
  },
  shell: {
    showItemInFolder: (input: ShowItemInFolderInput, options) =>
      invokeTraced(IPC_CHANNELS.SHELL_SHOW_ITEM_IN_FOLDER, input, options),
    openExternal: (url: OpenExternalInput, options) =>
      invokeTraced(IPC_CHANNELS.SHELL_OPEN_EXTERNAL, url, options),
  },
  updater: {
    getState: (_payload, options) =>
      invokeTraced(IPC_CHANNELS.UPDATER_GET_STATE, undefined, options),
    check: (input: UpdaterCheckInput, options) =>
      invokeTraced(IPC_CHANNELS.UPDATER_CHECK, input, options),
    download: (_payload, options) =>
      invokeTraced(IPC_CHANNELS.UPDATER_DOWNLOAD, undefined, options),
    cancel: (_payload, options) => invokeTraced(IPC_CHANNELS.UPDATER_CANCEL, undefined, options),
    install: (_payload, options) => invokeTraced(IPC_CHANNELS.UPDATER_INSTALL, undefined, options),
    openWindow: (_payload, options) =>
      invokeTraced(IPC_CHANNELS.UPDATER_OPEN_WINDOW, undefined, options),
    closeWindow: (_payload, options) =>
      invokeTraced(IPC_CHANNELS.UPDATER_CLOSE_WINDOW, undefined, options),
    onStateChanged: createStickyChannel<UpdaterSnapshot>(IPC_CHANNELS.UPDATER_EVENT_STATE),
    onProgressChanged: createEventChannel<UpdaterProgress>(IPC_CHANNELS.UPDATER_EVENT_PROGRESS),
  },
  // 遵循 specs-electron-fullstack / renderer/ipc-consumption.md 安全规范
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
};

contextBridge.exposeInMainWorld('api', apiBridge);
contextBridge.exposeInMainWorld('logger', loggerBridge);
