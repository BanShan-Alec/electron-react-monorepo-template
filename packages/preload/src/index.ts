// @sentry/electron/preload 通过 vite.config.ts 的 ssr.noExternal: true 完全内联打包进 dist/index.cjs，
// 运行时零外部依赖，故作为 devDependencies 安装与管理
import '@sentry/electron/preload';
import { IPC_CHANNELS } from '@app/shared/constants/ipc-channels';
import type { ElectronApi } from '@app/shared/types/api';
import type { AppRuntimeEnv } from '@app/shared/types/env';
import { APP_ENV_ARG_PREFIX, unpackRuntimeEnv } from '@app/shared/utils/env-packer';
import { contextBridge, webUtils } from 'electron';
import { defineIpcBridge } from './ipc-bridge';
import { loggerBridge } from './logger';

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

/**
 * 安全桥接表：三组通道各自列一次，实现（转发 / 粘性缓存 / 事件订阅）由工厂按键生成。
 * 通道名在 preload 里只出现这一处——不存在「方法名 ↔ 通道」可写错的第二句话。
 */
export const apiBridge: ElectronApi = {
  ...defineIpcBridge({
    invoke: [
      IPC_CHANNELS.USB_GET_DEVICE_LIST,
      IPC_CHANNELS.SYSTEM_PING,
      IPC_CHANNELS.SYSTEM_GET_INFO,
      IPC_CHANNELS.SYSTEM_GET_AUTO_LAUNCH_STATUS,
      IPC_CHANNELS.COUNTER_GET,
      IPC_CHANNELS.COUNTER_INCREMENT,
      IPC_CHANNELS.COUNTER_DECREMENT,
      IPC_CHANNELS.COUNTER_RESET,
      IPC_CHANNELS.CALCULATOR_CALCULATE,
      IPC_CHANNELS.CONFIG_GET,
      IPC_CHANNELS.CONFIG_UPDATE,
      IPC_CHANNELS.CONFIG_RESET,
      IPC_CHANNELS.DIAGNOSTICS_LOG,
      IPC_CHANNELS.DIAGNOSTICS_OPEN_LOG_FOLDER,
      IPC_CHANNELS.DIAGNOSTICS_PERFORM_ACTION,
      IPC_CHANNELS.DIALOG_OPEN_FILE,
      IPC_CHANNELS.DIALOG_OPEN_DIRECTORY,
      IPC_CHANNELS.DIALOG_SAVE_FILE,
      IPC_CHANNELS.SHELL_SHOW_ITEM_IN_FOLDER,
      IPC_CHANNELS.SHELL_OPEN_EXTERNAL,
      IPC_CHANNELS.UPDATER_GET_STATE,
      IPC_CHANNELS.UPDATER_CHECK,
      IPC_CHANNELS.UPDATER_DOWNLOAD,
      IPC_CHANNELS.UPDATER_CANCEL,
      IPC_CHANNELS.UPDATER_INSTALL,
      IPC_CHANNELS.UPDATER_OPEN_WINDOW,
      IPC_CHANNELS.UPDATER_CLOSE_WINDOW,
      IPC_CHANNELS.WINDOW_CLOSE_READY,
      IPC_CHANNELS.WINDOW_CLOSE_RESPOND,
    ],
    sticky: [IPC_CHANNELS.CONFIG_EVENT_CHANGED, IPC_CHANNELS.UPDATER_EVENT_STATE],
    event: [IPC_CHANNELS.WINDOW_CLOSE_REQUESTED, IPC_CHANNELS.UPDATER_EVENT_PROGRESS],
  }),
  // 非通道成员：本地同步桥，不经 ipcRenderer
  getPlatform: () => process.platform,
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
};

contextBridge.exposeInMainWorld('api', apiBridge);
contextBridge.exposeInMainWorld('logger', loggerBridge);
