---

title: IPC 调试面板（IPC DevTools）
description: 免配置内置 DevTools IPC 面板，开发态与打包态默认启用，实时查看 invoke 与 push 的入参、出参、耗时瀑布与 traceId。
---

# IPC 调试面板（IPC DevTools）

> **TL;DR**：`@app/ipc-devtools` 为每个窗口的 DevTools 内置独立 **IPC** 面板（类 Network 视图），在 `pnpm dev` 与打包态均默认启用，零业务侵入即可查看 `invoke` 与 `push` 的入参、出参、耗时瀑布与 `traceId`；载荷仅驻留内存，不落盘、不上报。

## 1. 为什么内置零配置 IPC 调试面板

在 Electron 中排查跨进程通信时，浏览器原生 Network 面板看不到任何 IPC 流量，开发者只能陷入两类低效循环：

1. **双端日志来回拼图**：一次调用的入参在渲染进程、业务错误在主进程 `main.log`、耗时在 `traces.ndjson`，想确认一次点击到底发了什么载荷、花了多少毫秒，得同时翻三个窗口。
2. **业务代码被迫埋临时日志**：为了抓某次 `push` 事件或排查 React Strict Mode 双调用，往往在 Preload 或 Controller 里临时加 `console.log`，事后还容易误提交。

本仓库将调试能力收口为独立的 MV3 DevTools 扩展 `@app/ipc-devtools`：主进程记录器在 `handleTraced` 与推送出口旁路采样，无需改动任何业务通道即可在 **DevTools → IPC** 像看 HTTP 请求一样实时检视每条 IPC 记录。

![IPC 调试面板界面](/electron-react-monorepo-template/images/ipc-devtools-panel.webp)

## 2. 核心机制

```mermaid
flowchart LR
  SRC["handleTraced / push 出口"] --> REC["IpcRecorder<br/>主进程按 webContentsId 内存环形缓冲"]
  REC -->|"subscribe（实时）& 历史分批"| BRIDGE["IpcDevtoolsBridge"]
  BRIDGE -->|"registerPreloadScript"| SWBRIDGE["extension-bridge.cjs<br/>扩展 SW 隔离世界桥"]
  SWBRIDGE -->|"ServiceWorkerMain.send"| SW["扩展 Service Worker"]
  SW -->|"chrome.runtime.Port"| PANEL["DevTools → IPC 面板<br/>（React）"]
```

### 零侵入内存链路与按窗口隔离

主进程在 `IpcDevtoolsModule` 中装配 `IpcRecorder`（按 `webContentsId` 分桶，受条数与载荷字节双上限约束）与 `IpcDevtoolsBridge`：数据经 `session.registerPreloadScript` 注入到扩展 Service Worker 的 `extension-bridge.cjs` 单向转发给面板，**不进 `ElectronApi`、不改 `@app/preload`、不新增业务 Zod 通道**。没有面板连接时主进程只写内存缓冲不推送，打开面板后按批次自动回放历史。

→ 源码：[packages/main/src/modules/ipc-devtools.module.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/main/src/modules/ipc-devtools.module.ts) · [packages/main/src/modules/ipc-devtools/bridge.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/main/src/modules/ipc-devtools/bridge.ts)

### 全形态启用矩阵与环境变量开关

启用判定由 [activation.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/main/src/modules/ipc-devtools/activation.ts) 的 `resolveIpcDevtoolsActivation` 统一裁决，扩展目录由 [extension-path.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/main/src/modules/ipc-devtools/extension-path.ts) 按 `IPC_DEVTOOLS_EXT` > `resources/ipc-devtools`（打包态）> `packages/ipc-devtools/dist` 优先级定位：

| 运行形态                                 | 默认 | `IPC_DEVTOOLS=0` | `IPC_DEVTOOLS=1` |
| :--------------------------------------- | :--- | :--------------- | :--------------- |
| dev（`pnpm dev`）                        | 启用 | 关闭             | 启用             |
| 打包应用（`.exe` / `.app` / AppImage）   | 启用 | 关闭             | 启用             |
| 预览态（`pnpm preview`，未打包生产）     | 启用 | 关闭             | 启用             |
| 自动化测试（`MODE=test` / Vitest / E2E） | 关闭 | 关闭             | 启用             |

### 高频排查能力速览

- **多维过滤与搜索历史**：过滤框支持空格分词、`-term` 排除项与「反转」勾选，支持 `↑`/`↓` 翻阅最近 20 条搜索历史；可按 `invoke` / `push` / `仅失败` 及多选通道聚焦，表格行右键支持一键「屏蔽通道」或「仅看通道」。
- **行内诊断徽标与双调用提示**：通道列内 `⊘` 表示该调用显式关闭了成功日志（`recordSuccess: false`），`T` 表示调用方主动传入了 `traceId`，`∅` 表示通道豁免了 Span 创建；开发态工具栏右侧额外展示 `React Strict Mode` 提示卡片，避免将开发期双调用误判为重复请求 Bug。
- **快捷键与详情面板**：`↑`/`↓` 切行、`/` 聚焦过滤框、`Esc` 收起右侧详情；耗时列附带归一化 mini 瀑布条，详情页支持 JSON 着色、Timing、错误栈及二次确认后的单条导出。

## 3. 桌面端避坑注意事项

| 避坑要点                         | 事故表现与原因                                                                           | 本仓库对齐方案                                                                                                                |
| :------------------------------- | :--------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------- |
| **打包态载荷暴露与隐私边界**     | 打包态默认启用后终端用户也能打开面板，若顺手落盘或上报会把本地路径等敏感入参外泄。       | 载荷严格只驻留内存，不落盘、不写日志、不上报遥测；导出 JSON 仅由用户在详情页显式点击并二次确认。                              |
| **扩展产物必须位于 `asar` 之外** | `session.registerPreloadScript` 需要真实文件系统路径，把扩展打进 `app.asar` 会加载失败。 | `build/electron-builder.ts` 通过 `extraResources` 将产物拷至 `resources/ipc-devtools` 并剔除 `.map`。                         |
| **防止日志管道造成面板刷屏自噪** | 渲染端写日志本身走 `diagnostics:log` 通道，全部展示会淹没真实业务调用。                  | 面板工具栏默认隐藏 `DIAGNOSTICS_LOG` 记录，排查日志链路时可手动勾选「显示日志通道」。                                         |
| **修改扩展源码后未按顺序重建**   | 页面构建会清空 `dist/`，只编页面不编桥接脚本会丢失 `extension-bridge.cjs`。              | 修改 `@app/ipc-devtools` 后运行 `pnpm --filter @app/ipc-devtools run build`（自动先后构建两套产物），并在 DevTools 重载面板。 |

## 延伸阅读

- 想看 IPC 通道的 Channel-as-Key 架构、三类通道选型与渲染层调用原语 → 见 [IPC 通信与通道治理（IPC Channels）](/architecture/ipc-architecture)
- 想结合落盘日志与 `traces.ndjson` 还原跨进程完整证据链 → 见 [日志与链路排查（Log Troubleshooting）](/dx/log-troubleshooting)
- 想了解跨进程 `traceId` 如何生成、透传并串联 Span 耗时 → 见 [全链路追踪（W3C Trace）](/main/tracing)
- 想配置渲染层 CDP 端口或主进程 Node 断点端口 → 见 [远程调试端口（CDP）](/dx/debug-port)
