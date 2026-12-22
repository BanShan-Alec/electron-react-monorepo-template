---

title: 类型安全的 IPC 契约（Zod + ContextBridge）
description: 通道、入参与返回值在 @app/shared 统一定义，Zod 边界强校验，Preload 白名单暴露。
---

# 类型安全的 IPC 契约（Zod + ContextBridge）

> **TL;DR**：通信通道、入参校验与统一响应结构全部收敛在 `@app/shared`；Zod Schema 在主进程 Controller 边界执行 `safeParse`，Preload 只通过 `contextBridge` 暴露白名单 `apiBridge` 与只写日志的 `loggerBridge`，绝不向渲染端泄露原生 `ipcRenderer`。

想知道通道如何按 `invoke` / `sticky` / `event` 分类命名，以及渲染层如何用 `useIpc` / `callIpc` / `subscribeIpc` 写业务？直接看 [IPC 通信与通道治理（Channel-as-Key）](/architecture/ipc-architecture)。

## 1. 为什么默认 IPC 需要强契约与边界校验

Electron 默认的 IPC 通信缺少端到端约束：

1. **字符串硬编码**：通道名手拼字符串，改动一处容易漏改且无编译报错。
2. **脏数据直插业务**：渲染层传来的未校验数据直接进入后端 Service，容易触发运行时异常。
3. **安全边界失守**：若 Preload 直接挂载原生 `ipcRenderer`，前端脚本可任意探测并调用内部通道。

工程通过「`@app/shared` 单一事实源 + Preload 白名单转发 + Controller Zod 校验 + `Result<T>` 互斥响应」实现编译期与运行期双保险。

→ 官方文档：[Electron contextBridge](https://www.electronjs.org/docs/latest/api/context-bridge)（读它能了解隔离上下文通信原理、结构化克隆边界与只读代理限制；入参校验由仓库 `zod` Schema 配合 `z.infer` 完成）。

## 2. 核心机制

一次 `counter:increment` 调用穿过三层信任边界：Renderer 只持有 `window.api` 的 `ElectronApi` 契约（键即通道常量）；Preload 用 `apiBridge` 收窄可调用面，并由 `invokeTraced` 注入 `traceparent`；Main 在 `handleTraced` 包装的 Controller 入口用 Zod 校验，通过后才进入 Service，最终以 `Result<T>` 互斥返回。

```mermaid
flowchart LR
  subgraph renderer["渲染进程（Renderer，不可信）"]
    UI["useCounter<br/>React Hook"]
    API["window.api<br/>ElectronApi 契约"]
  end
  subgraph preload["Preload（隔离桥）"]
    BRIDGE["apiBridge<br/>白名单通道集合"]
    TRACE["invokeTraced<br/>注入 W3C traceparent"]
  end
  subgraph main["主进程（Main，可信）"]
    HANDLE["handleTraced<br/>解包 · 追踪 · 异常兜底"]
    ZOD["stepInputSchema.safeParse<br/>内置 Zod 校验"]
    SVC["counterService.increment"]
    RESULT["Result&lt;CounterResult&gt;"]
  end
  UI -->|"callIpc"| API
  API -->|"contextBridge"| BRIDGE
  BRIDGE --> TRACE
  TRACE -->|"ipcRenderer.invoke"| HANDLE
  HANDLE --> ZOD
  ZOD -->|"校验通过"| SVC
  SVC -->|"包装 success / error"| RESULT
  ZOD -->|"VALIDATION_ERROR"| RESULT
```

### 契约集中收拢（单一事实源）

通道常量统一收拢在 [ipc-channels.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/shared/src/constants/ipc-channels.ts) 的 `IPC_CHANNELS`，`window.api` 接口定义在 [api.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/shared/src/types/api.ts) 的 `ElectronApi`；所有请求-响应通道统一返回 `Result<T>` 互斥联合：

→ 源码：[packages/shared/src/types/result.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/shared/src/types/result.ts)

```ts
export type Result<T> =
  | { success: true; data: T; traceId?: string }
  | { success: false; error: string; code?: string; traceId?: string };
```

### Controller 边界 Zod 校验

主进程 Controller 通过 `handleTraced(channel, { schema }, handler)` 声明入参 Schema，由 `handleTraced` 统一完成封包解包、Zod 校验与 `Result<T>` 异常兜底，通过后才将类型安全的入参交给纯业务 Service：

→ 源码：[packages/main/src/controllers/counter.controller.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/main/src/controllers/counter.controller.ts)

```ts
// 节选：registerCounterControllers 中 COUNTER_INCREMENT 的声明式校验与委托
handleTraced(IPC_CHANNELS.COUNTER_INCREMENT, { schema: stepInputSchema }, (data) =>
  counterService.increment(data.step),
);
```

### Preload 白名单隔离代理

Preload 只通过 `contextBridge` 把白名单收窄后的 `apiBridge` 与只写日志桥 `loggerBridge` 挂载到 `window`，渲染进程无法接触底层 `ipcRenderer`，也无法向未声明通道发起任意调用：

→ 源码：[packages/preload/src/index.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/preload/src/index.ts)

```ts
// 节选：仅将声明在白名单内的通道与只写日志桥暴露给渲染层，隔离原生 ipcRenderer
const apiBridge: ElectronApi = {
  getPlatform: () => process.platform,
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
  ...defineIpcBridge({
    invoke: [IPC_CHANNELS.COUNTER_GET, IPC_CHANNELS.COUNTER_INCREMENT /* ... */],
    sticky: [IPC_CHANNELS.CONFIG_EVENT_CHANGED, IPC_CHANNELS.UPDATER_EVENT_STATE],
    event: [IPC_CHANNELS.WINDOW_CLOSE_REQUESTED, IPC_CHANNELS.UPDATER_EVENT_PROGRESS],
  }),
};
contextBridge.exposeInMainWorld('api', apiBridge);
contextBridge.exposeInMainWorld('logger', loggerBridge);
```

## 3. 桌面端避坑注意事项

- **入参类型由 `z.infer` 自动推导**：
  - TypeScript 类型直接从 Zod Schema 派生（如 `StepInput`），不在 `types/` 中手工抄写第二份接口，防止编译类型与运行时校验漂移。
- **校验必须发生在 Controller 边界**：
  - Service 只接收通过校验的数据，保持无 Electron/IPC 耦合，便于 Node 环境下直接做纯单元测试（详见 [分层架构](/architecture/layering)）。
- **严禁暴露原始 `ipcRenderer` / `invokeTraced` 或绕过 `Result<T>`**：
  - 禁止 `exposeInMainWorld('ipcRenderer', ipcRenderer)`，也不向 `window.api` 暴露裸 `invokeTraced`；所有请求-响应通道统一经 `invokeTraced` 与 `handleTraced` 返回 `Promise<Result<T>>`（`DIAGNOSTICS_LOG` 通过 `handleTraced(..., { schema: logInputSchema, trace: false })` 豁免 span 追踪但同样统一解包校验并返回 `Result<T>`，详见 [本地日志](/main/logging) 与 [全链路追踪](/main/tracing)）。

## 延伸阅读

- 想看通道即键、三类通道选型与渲染层 `useIpc` / `callIpc` / `subscribeIpc` 治理规范 → 见 [IPC 通信与通道治理（Channel-as-Key）](/architecture/ipc-architecture)
- 想看一次跨进程调用如何传递链路上下文并串联起日志记录 → 见 [全链路追踪](/main/tracing)
- 想看窗口的沙箱四件套隔离策略以及 Preload 脚本的权限边界 → 见 [渲染进程沙箱](/security/sandbox)
- 想看新增一个跨端业务功能时四层代码该按什么顺序一步步落地 → 见 [全栈端到端功能开发](/ai/fullstack-sop)
