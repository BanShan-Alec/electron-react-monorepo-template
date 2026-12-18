# @app/main AGENTS.md — 主进程架构与执行规则

> 全局红线与全仓任务路由见 [根 AGENTS.md](../../AGENTS.md)。本文件为该包架构与日常开发规则的单一事实源；新增业务领域代码骨架见[专用 SOP](../../.agents/rules/main-domain-sop.md)。

## 1. 分层架构与隐形陷阱

主进程严格遵循 Controller / Service / Module 三层单向流动架构：

| 目录/切片               | 核心职责                                                                                                                     | 依赖方向与约束                                             | 隐形陷阱 / 机器门禁                                                                                                                                        |
| :---------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `controllers/`          | 统一监听 IPC、声明式挂载 Schema 与转发 Service                                                                               | 依赖 `services/`、`telemetry/`、`@app/shared`              | 必须集中在 `controllers/index.ts` 显式挂载，严禁裸写 `ipcMain.handle`                                                                                      |
| `services/`             | 纯业务逻辑与 Node.js / Electron 原生 API 调用                                                                                | 纯数据输入/输出，**严禁**感知 IPC 协议细节                 | 单例对象导出（`export const xxxService = new XxxService()`），保持无状态                                                                                   |
| `modules/`              | 实现 `AppModule` 接口的横切系统切片（窗口、托盘、CSP、单实例）                                                               | 由 `ModuleRunner` 在 `index.ts` 中统一按序装配             | 依赖生命周期时序，末窗口行为由 `runtime/app-lifecycle.ts` 裁决                                                                                             |
| `modules/ipc-devtools/` | 默认启用：装配 IPC 记录器并加载 DevTools 扩展（`session.extensions.loadExtension` + 扩展桥 `registerPreloadScript`）         | 只依赖 `telemetry/`、`@app/shared`；由 `ModuleRunner` 装配 | 扩展产物缺失或加载失败时静默降级为不记录；dev / 打包态默认启用、`IPC_DEVTOOLS=0` 关闭、测试环境默认关闭，启用判定只在 `modules/ipc-devtools/activation.ts` |
| `telemetry/`            | 基于 AsyncLocalStorage 的 W3C Trace 全链路追踪 + 事件循环滞后采样                                                            | 提供 `handleTraced` IPC 注册原语                           | 统一承载封包解包、Zod 校验、W3C span 追踪与 `Result<T>` 异常兜底                                                                                           |
| `runtime/`              | 模块微内核装配原语与退出裁决：`app-module.ts` / `module-context.ts` / `module-runner.ts` / `app-lifecycle.ts`                | 不依赖 `controllers/`、`services/`                         | 非三层业务目录；根级 `index.ts` 是唯一装配入口，禁止再往 `src/` 根级新增文件                                                                               |
| `env/`                  | 进程环境与本地化基座：`runtime-env.ts`（环境判定与快照）/ `globals.d.ts`（编译期全局声明）/ `i18n.ts` / `app-init-config.ts` | 仅依赖 `@app/shared` 与 `electron`                         | 非三层业务目录；`globals.d.ts` 被 `modules/sentry.module.ts` 以 `/// <reference>` 引入，改路径需同步                                                       |

**文件命名约定**：非 React 组件的 `.ts` 一律 kebab-case（`app-module.ts`、`runtime-env.ts`、`*.controller.ts` / `*.service.ts` / `*.module.ts`）；React 组件 `.tsx` 用 PascalCase（见 `packages/renderer`）。

**辅助目录**：`errors/`（`AppError` 体系）与 `constants/`（主进程内部常量）不在上表约束内。

## 2. 核心架构铁律

1. **单向调用禁止逆流**：依赖链路严格遵循 `IPC 事件 ➔ Controller ➔ Service`，Service 严禁引入 `ipcMain`、`IpcMainInvokeEvent` 或向渲染端回推消息。
2. **入参必须通过 Zod 校验**：Controller 通过 `handleTraced(channel, { schema }, handler)` 声明 `@app/shared/schemas` 校验模型，非法入参由 `handleTraced` 统一以 `ErrorCode.VALIDATION_ERROR` 拦截。
3. **IPC 返回值由 `handleTraced` 统一包装为 `Result<T>`**：Controller 处理器直接返回纯业务数据 `R` 或抛出 `AppError`；`handleTraced` 自动包装为 `Result<R>` 并注入 `traceId`，严禁向前端泄露未捕获异常。
4. **统一经 handleTraced 显式注册**：所有通信入口命名为 `register<Domain>Controllers()` 并在 `controllers/index.ts` 挂载。
   - **架构唯一豁免**：`IPC_CHANNELS.DIAGNOSTICS_LOG` 作为日志落盘底层管道，通过 `handleTraced(IPC_CHANNELS.DIAGNOSTICS_LOG, { schema: logInputSchema, trace: false }, ...)` 豁免 span 与 IPC 调试日志，避免递归自噪，同时仍统一解包 `TracedIpcPayload`、校验入参并包装 `Result`。

5. **IPC 调试面板只旁路观测、不改行为**：记录收敛在 `telemetry/ipc-recorder.ts`（`IpcRecorder`，按 `webContentsId` 分桶的环形缓冲，条数与字节双上限），埋点位于 `handleTraced` 与事件推送出口（`emit` / `send`）。硬约束：
   - 记录器关闭时不得分配序号或保留任何引用（`IPC_DEVTOOLS=0` 路径仍为零成本）；`setEnabled(true)` 只能在面板实际启用时调用（dev / 打包态默认启用，测试环境默认关闭），不得在模块装配阶段无视开关直接开启。
   - 载荷只驻留内存，**严禁**落盘、严禁写入日志或遥测；序列化统一走 `serializePayload`（循环引用 → `[Circular]`、Error / bigint / 函数 / 二进制形状化降级、超限截断并保留原字节数）。
   - `DIAGNOSTICS_LOG` 记录默认在面板隐藏（开关控制），避免日志管道自噪；`recordSuccess: false` 的通道仍记录成功响应，由面板过滤。
   - 记录失败不得影响业务：序列化或订阅监听器抛错一律吞掉并计入告警。

## 3. Anti-Patterns（避坑清单）

- **Controller 越界实现业务** — 在 Controller 中写复杂计算、文件读写或数据库操作；业务必须下沉到 Service。
- **绕过 `handleTraced` 裸注册或返回裸 Error** — 所有通道必须经 `handleTraced` 注册，由其统一将业务异常（`AppError`）与未知异常收敛为带 `ErrorCode` 的 `Result<never>`，杜绝向渲染端抛出未捕获 Promise rejection。
- **反向依赖 Renderer 源码** — 主进程代码仅消费 `@app/shared`，严禁 import 渲染层源码（唯一例外：`index.ts` 装配时经 `require.resolve` 动态定位编译产物 HTML 物理路径）。
- **为单测生硬抽离微型纯函数** — 严禁为了所谓的“测试方便”破坏面向对象/深模块封装，将类的私有分类、状态映射或策略逻辑生硬剥离成外部微型文件（如原 `updater-classify.ts`、`csp-policy.ts`）；应当通过构造函数可选注入底层依赖测试接缝（Dependency Injection），由公开 API（如 `service.check()`）驱动端到端单元测试。
- **窗口模块间越权操纵** — 窗口模块（如 `HomeWindowModule`、`UpdaterWindowModule`）自治管理自身生命周期，严禁在一个窗口关闭时跨模块显式销毁其他窗口；所有原生窗口的创建与销毁收敛至 `window-registry` 集中感知与清理。
- **漏配 external 导致打包污染** — 主进程生产依赖必须 100% 在 `packages/main/vite.config.ts` 的 `rolldownOptions.external` 中排除（门禁：CI `pnpm verify:prebuild` 拦截；`@sentry/electron` 经 `ssr.noExternal` 主动内联除外）。

## 4. 新增业务领域流程路由

仅在新增主进程业务领域时，按[新增业务领域 SOP](../../.agents/rules/main-domain-sop.md) 编写 Service、Controller 并集中挂载；日常修复和维护继续遵循本文件 §1–3。

## 5. 提交前门禁

- 通用验证门禁与命令见根 [AGENTS.md](../../AGENTS.md) §5。
- 修改主进程生产依赖或 Vite 配置时，按根 AGENTS.md §5 的预构建检查项执行。
