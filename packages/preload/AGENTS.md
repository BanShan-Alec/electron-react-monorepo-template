# @app/preload AGENTS.md — 安全桥接层规则

> 全局红线与全仓任务路由见 [根 AGENTS.md](../../AGENTS.md)。本文件为该包规则唯一真源。

## 1. 架构职责与分层

Preload 运行在拥有部分 Node 能力但启用了沙箱与上下文隔离的桥接环境中，`src/` 职责划分如下：

| 文件/模块                 | 核心职责                                                         | 依赖与可见性约束                                                                                 |
| :------------------------ | :--------------------------------------------------------------- | :----------------------------------------------------------------------------------------------- |
| `index.ts`                | 聚合实现并暴露 `apiBridge`（`contextBridge.exposeInMainWorld`）  | 必须显式声明类型为 `ElectronApi`，严禁泄露 Node 原生模块                                         |
| `ipc-bridge.ts`           | 通道即键桥接工厂（`defineIpcBridge`）                            | 只接受 `IPC_CHANNELS.*` 常量组成的 invoke / sticky / event 三组列表，实现按键生成                |
| `env.ts`                  | 从启动参数解包运行环境（`resolveIsDev`）                         | 供 `logger.ts` 等非 `index` 入口复用；解包失败按非开发构建处理                                   |
| `logger.ts`               | 渲染进程全局 logger 桥接                                         | 静默直调 `ipcRenderer.invoke(DIAGNOSTICS_LOG)` 落盘，避免日志递归生成 span                       |
| `push-channels.ts`        | 推送事件通道原语（`createStickyChannel` / `createEventChannel`） | 粘性通道常驻缓存重放消灭时序竞态；事件通道成对释放，编译期品牌类型互斥                           |
| `telemetry/ipc-tracer.ts` | 跨进程全链路追踪桥接                                             | 生成或复用（`IpcCallOptions.traceId`）W3C traceparent，挂载 `__trace_carrier` 实现跨进程追踪透传 |

> **构建与挂载约定**：Vite 以 lib 模式输出 CJS 产物 `dist/index.cjs`（Electron 外置，`@sentry/electron` 经 `ssr.noExternal` 主动内联），主进程在创建窗口时以绝对物理路径挂载。

## 2. 核心架构铁律

1. **通道即键**：`ElectronApi` 的成员键就是 `IPC_CHANNELS` 常量本身（`[IPC_CHANNELS.X]: ...`），`apiBridge` 经 `defineIpcBridge({ invoke, sticky, event })` 按键生成实现，通道名在 preload 只出现一次。严禁手写「方法名 ↔ 通道」配对（旧写法 `getState: (_p, o) => invokeTraced(IPC_CHANNELS.YYY, ...)` 写错哪边编译器无从得知）。
2. **类型强绑定**：`apiBridge` 必须显式标注为 `@app/shared/types/api` 的 `ElectronApi`，确保编译期类型与渲染端 `window.api` 绝对对齐。
3. **强制全链路追踪 (`invokeTraced`) 与 Result 契约**：请求-响应通道由 `defineIpcBridge` 统一包上 `telemetry/ipc-tracer.ts` 的 `invokeTraced` 以携带 traceparent，严禁直接调用原生的 `ipcRenderer.invoke`；业务调用统一返回 `Promise<Result<T>>`，严禁向渲染端透传未封装的裸响应。
4. **通道常量单一真源**：桥接表只能列 `@app/shared/constants/ipc-channels` 的 `IPC_CHANNELS.*`，严禁手写硬编码字符串。
5. **零业务逻辑与禁止求值期缓存**：Preload 仅作“透明请求转发器”，严禁在 Preload 内部做数据持久化、复杂运算或状态缓存；严禁在模块顶层求值期通过单次 Promise 缓存主进程状态（如已废弃的 `startupSnapshotPromise`），状态查询一律动态经由 IPC 请求主进程拉取最新快照。
6. **绝对沙箱隔离 (Zero Node Leak)**：在 `contextIsolation: true` 与 `sandbox: true` 约束下，严禁向渲染端暴露任何 Node.js 原生模块（如 `fs`、`child_process`）或 `electron` 原始对象。

## 3. 新增 Bridge API 开发范式 (代码骨架模板)

新增业务领域 API 桥接时，在 `src/index.ts` 中遵循以下骨架对齐实现（请求-响应通道进 `invoke`，粘性推送进 `sticky`，普通事件进 `event`；非通道的同步本地桥写在工厂外侧）：

```typescript
import { IPC_CHANNELS } from '@app/shared/constants/ipc-channels';
import type { ElectronApi } from '@app/shared/types/api';
import { defineIpcBridge } from './ipc-bridge';

export const apiBridge: ElectronApi = {
  ...defineIpcBridge({
    // ... 已有通道
    invoke: [IPC_CHANNELS.NOTES_CREATE, IPC_CHANNELS.NOTES_LIST],
    sticky: [IPC_CHANNELS.NOTES_EVENT_UPDATED],
    event: [],
  }),
  // 非通道成员：本地同步桥（不经 ipcRenderer）
  getPlatform: () => process.platform,
};

// 挂载至渲染进程 window.api
contextBridge.exposeInMainWorld('api', apiBridge);
```

**新增推送通道必须先声明类别**（粘性 / 事件）：在 `@app/shared/types/api.ts` 以通道常量为键标注为 `[IPC_CHANNELS.X]: StickyEventSubscriber<T>` 或 `[IPC_CHANNELS.X]: EventChannelSubscriber<T>`（品牌类型编译期互斥），再把通道放进桥接表的 `sticky` 或 `event` 组——`createStickyChannel` / `createEventChannel` 由工厂按键生成，无需手写。无载荷通知直接 send 不传 payload，底层原样透传 `undefined`，无参回调消费方无感，无需任何额外参数。严禁将裸 `invokeTraced` 暴露到 `window.api`。消费侧契约详见 [renderer/AGENTS.md](../renderer/AGENTS.md) §4。

## 4. 提交前门禁

- 根目录执行：`pnpm typecheck`（重点校验 `apiBridge` 与 `@app/shared` 契约是否 100% 对齐）。
- 构建产物校验：`pnpm --filter @app/preload run build`。
