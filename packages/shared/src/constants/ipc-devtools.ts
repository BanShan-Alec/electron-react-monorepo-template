/**
 * IPC 调试面板通道与限额常量（dev-only）
 *
 * 这些不是应用业务 IPC 通道：它们走 Electron 的 ServiceWorkerMain 通道与扩展
 * runtime.Port，与 `IPC_CHANNELS` 无关，仅供主进程调试桥与扩展面板使用。
 */

/** 主进程 → 扩展 service worker（ServiceWorkerMain.send） */
export const IPC_DEVTOOLS_MAIN_TO_SW_CHANNEL = 'ipc-devtools:main-to-sw';

/** 扩展 service worker 扩展桥 → 主进程（ServiceWorkerMain.ipc.on） */
export const IPC_DEVTOOLS_SW_TO_MAIN_CHANNEL = 'ipc-devtools:sw-to-main';

/** 扩展未打包目录中的 MV3 清单文件名 */
export const IPC_DEVTOOLS_MANIFEST_FILE = 'manifest.json';

/** 扩展桥产物文件名（CommonJS，注册到扩展 service worker 的 preload） */
export const IPC_DEVTOOLS_BRIDGE_FILE = 'extension-bridge.cjs';

/** 面板 ↔ service worker 的 runtime.Port 名 */
export const IPC_DEVTOOLS_PANEL_PORT = 'ipc-devtools-panel';

/** 主进程注入页面的窗口身份全局变量名（面板经 inspectedWindow.eval 读取） */
export const IPC_DEVTOOLS_WC_ID_GLOBAL = '__IPC_DEVTOOLS_WC_ID__';

/** 单个窗口的环形缓冲条数上限 */
export const IPC_DEVTOOLS_BUFFER_LIMIT = 1000;

/** 单个窗口的环形缓冲载荷总字节上限（超出后丢弃最旧记录） */
export const IPC_DEVTOOLS_BUFFER_BYTES_LIMIT = 16 * 1024 * 1024;

/** 单条请求 / 响应载荷的序列化字节上限（超出截断并标记） */
export const IPC_DEVTOOLS_PAYLOAD_LIMIT_BYTES = 256 * 1024;

/** 历史回放单批条数上限 */
export const IPC_DEVTOOLS_HISTORY_CHUNK_SIZE = 100;

/** 历史回放单批字节上限 */
export const IPC_DEVTOOLS_HISTORY_CHUNK_BYTES = 2 * 1024 * 1024;

/** 主进程轮询 service worker 取面板消息的间隔（毫秒） */
export const IPC_DEVTOOLS_POLL_INTERVAL_MS = 500;
