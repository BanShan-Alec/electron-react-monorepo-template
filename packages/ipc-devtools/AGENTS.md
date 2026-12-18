# @app/ipc-devtools AGENTS.md — IPC 调试面板（默认启用的 DevTools 扩展）

> 全局红线与全仓任务路由见 [根 AGENTS.md](../../AGENTS.md)。本文件为该包规则单一事实源。
> 本包**默认启用**：dev 与打包态（`app.isPackaged === true`）都会由 `packages/main` 加载扩展并装配记录器；
> 打包产物经 `extraResources` 把 `dist/` 拷到 `resources/ipc-devtools`（**不进 asar**，扩展桥 `extension-bridge.cjs` 需要真实路径）。
> 只有 `IPC_DEVTOOLS=0` 关闭；自动化测试环境（E2E / Vitest）默认关闭，见 §4.2。

## 1. 它是什么

一个类 Network 面板的 DevTools 扩展：列出当前窗口的每一条 IPC 调用（`invoke` 请求-响应 与 `push` 事件推送），可看入参、出参、失败原因与耗时，用于事后排查。

**非目标**：不是可观测性看板——不做 span 树、不做调用重放、不落盘、不做跨窗口聚合、不改任何业务代码。

## 2. 目录与职责

| 文件                                | 职责                                                                                                                                                              |
| :---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `public/manifest.json`              | MV3 清单：`devtools_page` + `background.service_worker`（`type: module`）                                                                                         |
| `devtools.html` / `src/devtools.ts` | DevTools 入口，创建 `IPC` 面板并把 `inspectedWindow` 的 `tabId` 交给 background                                                                                   |
| `src/background.ts`                 | service worker：与主进程扩展桥收发消息，向 panel 转发记录与历史回放                                                                                               |
| `src/extension-bridge.ts`           | 扩展桥：注册到扩展 service worker 的 Electron preload（`registerPreloadScript`），是主进程 ↔ 扩展的唯一桥                                                         |
| `src/panel/`                        | React 面板：`App.tsx`（过滤/选中/键盘/布局）+ `Toolbar` / `RecordTable` / `DetailPane` / `JsonBlock`                                                              |
| `src/panel/utils/`                  | 纯函数层：`format` / `json-highlight` / `search`（含反向筛选）/ `search-history`（搜索历史 ↑/↓ 游标）/ `sort`（时间与耗时排序）/ `persist` / `clipboard`          |
| `src/panel/hooks/`                  | `useIpcRecords`（数据源与暂停回放）+ `useDevtoolsTheme`（跟随 DevTools 亮/暗主题）+ `useStrictModeEnabled`（读被检查页面运行模式，判定是否显示 Strict Mode 标签） |
| `src/chrome.d.ts`                   | 扩展 API 的最小本地类型声明（不引入 `@types/chrome`）                                                                                                             |
| `tests/unit/`                       | 纯函数单测（`json-highlight` / `search` / `search-history` / `sort`）；根 `pnpm test` 直接收编                                                                    |
| `vite.config.ts`                    | 页面产物构建（devtools / background / panel），`base: './'`，输出 `dist/`                                                                                         |
| `vite.extension-bridge.config.ts`   | `extension-bridge.cjs` 构建（`emptyOutDir: false`，必须**在页面构建之后**执行）                                                                                   |

## 3. 数据链路（唯一支持路径）

```
handleTraced / emit / send ──► IpcRecorder（主进程内存环形缓冲）
        │                              │  subscribe（live）
        └─► IpcDevtoolsBridge ─────────┴─► session.registerPreloadScript(extension-bridge.cjs)
                                             └─► ServiceWorkerMain.send → 扩展 SW
                                                     └─► chrome.runtime port ──► panel（React）
```

- 主进程侧：`packages/main/src/modules/ipc-devtools/`（`bridge.ts` 负责 preload 注册、SW 启动、历史分批下发；`extension-path.ts` 负责定位 `dist/` 与 `resources/ipc-devtools`；`activation.ts` 决定是否启用）。
- 记录器：`packages/main/src/telemetry/ipc-recorder.ts`，按 `webContentsId` 分桶，条数与字节双上限（常量见 `@app/shared/constants/ipc-devtools`）。
- 契约：`@app/shared/types/ipc-devtools`（`IpcRecord` 等）与 `@app/shared/constants/ipc-devtools`，**不进 `ElectronApi`、不经 preload、不加 Zod**。

## 4. 硬约束

1. **载荷只驻留内存**：不落盘、不写日志、不上报遥测；导出 JSON 只能由用户在详情页显式点击并二次确认。
2. **面板默认隐藏 `DIAGNOSTICS_LOG` 记录**（工具栏开关），避免日志管道自噪。
3. **隐藏载荷开关**默认关闭；开启后隐藏列表中的「载荷」列，详情需逐条「临时显示」。
4. **无 Node 依赖**：扩展运行在 Chromium 页面/Worker 上下文，禁止 `node:*`、`__dirname`、`process`。
5. **产物顺序**：修改 `extension-bridge.ts` 后必须重跑完整 `pnpm --filter @app/ipc-devtools run build`（页面构建会清空 `dist/`）。
6. **不新增运行时依赖**：React / Vite / TypeScript 均走 catalog；不得引入 `@types/chrome`、JSON 高亮库或打包器插件——着色用 `utils/json-highlight.ts` 自带的 ~90 行 tokenizer。
7. **空载荷显示占位而不是 `undefined`**：`serializePayload` 对 `undefined` 返回 `text: null`，面板据此渲染「无入参 / 无出参」；不得把 `null` 或字面量 `undefined` 当成真实数据展示。
8. **偏好只存开关与几何**：`localStorage`（`ipc-devtools:` 前缀）只允许布尔 / 数字 / 短字符串（排除通道、隐藏载荷、详情宽度等）；**任何载荷内容都不得写入**。
9. **主题不靠继承**：扩展面板拿不到 DevTools 的主题 CSS，必须走 `useDevtoolsTheme`（`chrome.devtools.panels.themeName` + `setThemeChangeHandler`）写 `<html data-theme>`，配色只从 `styles.css` 的 token 取。
10. **打包分发不得绕过启用策略**：扩展产物经 `build/electron-builder.ts` 的 `extraResources` 落到 `resources/ipc-devtools`（**位于 asar 外**，`registerPreloadScript` 需要真实文件路径），filter 必须同时排除 `**/*.map`；启用判定只走 `modules/ipc-devtools/activation.ts`（默认启用、`IPC_DEVTOOLS=0` 关闭），不得另开一套隐式开关。
11. **载荷暴露面随默认启用扩大**：打包态终端用户现在可以直接打开面板，因此载荷仍只驻留内存、不落盘、不上报（同上第 1 条）；任何「自动导出 / 顺手上报」逻辑均为破坏性变更。

## 4.2 启用矩阵

| 形态                                        | 默认 | `IPC_DEVTOOLS=0` | `IPC_DEVTOOLS=1` |
| :------------------------------------------ | :--- | :--------------- | :--------------- |
| dev（`pnpm dev`）                           | 启用 | 关闭             | 启用             |
| 打包（`.exe` / `.app` / AppImage）          | 启用 | 关闭             | 启用             |
| `pnpm preview`（`MODE=production`，未打包） | 启用 | 关闭             | 启用             |
| 自动化测试（`MODE=test` / Vitest）          | 关闭 | 关闭             | 启用             |

- 扩展目录定位顺序：`IPC_DEVTOOLS_EXT` 覆盖 > `resources/ipc-devtools`（仅打包态传入 `process.resourcesPath`）> 仓库内 `packages/ipc-devtools/dist` 三种推导形态。
- 未启用时主进程只留一行 info 日志，不装配记录器、不注入窗口身份；自动化测试环境默认关闭，避免扩展加载拖慢并干扰用例。

## 4.1 面板交互契约

- 工具栏（两行）：第一行放录制红点（暂停/继续）、清空 `⊘`、漏斗（折叠/展开过滤条）与四个全局开关（`隐藏载荷`/`显示日志通道`/`显示未归属`/`隐藏未记录成功响应`）；连接状态「已连接」右侧仅在开发模式（被检查页面 `__APP_ENV__.mode === 'development'`）显示 `React Strict Mode` 标签，hover/focus 弹出自定义说明卡片（含双调用现象与排查建议）；第二行放圆角过滤框、`反转` 复选框、多选通道下拉、类型与状态胶囊、已屏蔽通道标签。
- 过滤与排序：搜索框空格分词、`-term` 为排除项，`反转` 复选框反转整个过滤框匹配；过滤框支持 ↑/↓ 浏览搜索历史（回车或失焦提交非空词，去重、最新在前、上限 20 条，到顶/到底停住，`↓` 回到最新后恢复草稿）；通道下拉支持多选聚焦（未选则显示全部），表格行右键菜单可一键「屏蔽通道」或「仅看通道」；表头「时间」与「耗时」支持升/降序切换（无耗时的 `push` 记录在耗时排序下沉底）。
- 行内徽标：通道单元格内 `⊘` 表示成功响应未记录（`recordSuccess: false`）、`T` 表示调用方主动传入 traceId（`callerTraceId`）、`∅` 表示该通道未创建 span；详情页头部同样显示 `T`，错误页签 traceId 行标注「（调用方主动传入）」。
- 键盘：`↑`/`↓` 切行、`/` 聚焦搜索、`Esc` 关闭详情并取消选中；焦点在输入控件内时不抢键。
- 布局：未选中行时表格占满 100% 宽度，点行从右侧展开详情（左上角 `×` 与页签同行），支持左缘拖拽调宽、双击恢复默认（420px）；耗时列附带按当前最大耗时归一化的 mini 瀑布条；计数与字节统计放底部状态栏。
- 持久化：`selectedChannels` / `blockedChannels` / `invertSearch` / `filterOpen` / `hidePayloads` / `showLogs` / `showUnattributed` / `hideUnrecordedSuccess` / `searchHistory` / `detailWidth` 跨会话保留；搜索文本、状态/类型筛选与排序不保留。

## 5. 开发与验证

- `pnpm dev` 会先一次性构建本包（`scripts/dev.ts` 的 `buildIpcDevtoolsExtension`），再启动 Electron；改了本包代码需重启 `pnpm dev` 或手动执行 `pnpm --filter @app/ipc-devtools run build` 后在 DevTools 里重载面板。
- 面板出现在 **DevTools → IPC**；主进程日志会打印 `IPC 调试面板就绪（DevTools → IPC）`。
- 环境变量 `IPC_DEVTOOLS=0` 关闭记录与扩展加载（任何形态）；自动化测试环境默认关闭，`IPC_DEVTOOLS=1` 可在测试里强制开启；`IPC_DEVTOOLS_EXT` 可覆盖扩展产物目录。
- 打包态自查：`pnpm build:unpack` 后确认 `dist/win-unpacked/resources/ipc-devtools/manifest.json` 存在（`scripts/verify-postbuild.ts` 已硬校验），直接启动二进制打开 DevTools → IPC 即应可用。
- 门禁（根目录）：`pnpm typecheck && pnpm lint && pnpm test`。
- 端到端自查（可选）：`pnpm dev` 后按 F12 打开 DevTools，IPC 面板应实时跟随；验证反向筛选、JSON 着色、折叠/拖拽与亮暗主题切换。
