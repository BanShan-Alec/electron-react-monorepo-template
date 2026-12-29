---

title: 全栈端到端功能开发（Fullstack SOP）
description: 遵循 shared ➔ preload ➔ main ➔ renderer 单向流转闭环，类型安全与链路追踪一气呵成。
---

# 全栈端到端功能开发（Fullstack SOP）

> **TL;DR**：新增跨进程功能必须按「契约先行、单向穿透」四步推进：在 `shared` 声明 Zod Schema 与通道常量，经 `preload` 透明转发，在 `main` 校验并执行业务返回 `Result<T>`，最后由 `renderer` 的 `useIpc` / `useManualRequest` 消费展示。

## 1. 为什么需要全栈四步流水线

如果不统一跨进程开发顺序，前端和主进程各自手写类型，字段改名就会静默失效、异常变成空对象 `{}`、追踪链路在进程边界断掉。把流程固定为四步单向穿透，能同时拿到编译期防漂移、全链路自动追踪与纯业务单测三大收益：

- **契约单一事实源（Contract-First）**：Electron 主进程（Node.js）与渲染进程（Chromium）分属不同运行时，若双方各自手写类型，字段变更会静默失效。由 `@app/shared` 统一派生入参类型与通道常量，可让 `tsc -b --noEmit` 在编译期拦截跨端漂移。
- **全链路追踪无感注入**：Preload 经 `invokeTraced` 自动注入 `__trace_carrier`，Main 经 `handleTraced` 解包还原 W3C Trace Context，业务代码无需手动传递 `traceId`。
- **单向流转隔离副作用**：所有依赖单向穿透至纯业务 `Service`，避免渲染层或控制层混入原生细节，方便独立单测。

## 2. 核心机制

### 跨端四步调用时序

```mermaid
sequenceDiagram
  autonumber
  participant R as Renderer (useIpc / callIpc)
  participant P as Preload (invokeTraced)
  participant C as Main Controller (handleTraced)
  participant S as Main Service

  R->>P: callIpc(IPC_CHANNELS.COUNTER_INCREMENT, { step })
  P->>C: invoke(IPC_CHANNELS.COUNTER_INCREMENT, { __trace_carrier, data })
  C->>C: handleTraced 内置 stepInputSchema.safeParse
  alt 校验失败
    C-->>R: Result { success: false, code: VALIDATION_ERROR }
  else 校验通过
    C->>S: counterService.increment(step)
    S-->>C: CounterResult
    C-->>R: Result { success: true, data } / 捕获异常转为 Result
  end
```

以仓库内已有的 `counter` 领域为例，新增跨端功能按以下四步依次落地：

### Step 1：契约层（`@app/shared`）

在 `schemas/<domain>.ts` 用 Zod 定义入参并就近导出 `z.infer` 类型，在 `types/<domain>.ts` 定义纯返回结构，在 `constants/ipc-channels.ts` 声明通道常量，最后在 `types/api.ts` 的 `ElectronApi` 上以通道常量为键扩充成员（键即通道名，规则见 [packages/shared/AGENTS.md](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/shared/AGENTS.md)）。

- **完成判据**：未新增任何桶文件（`index.ts`），且消费方全部通过 `@app/shared/<layer>/<file>` 子路径直出导入。

→ 源码：[packages/shared/src/schemas/counter.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/shared/src/schemas/counter.ts) · [types/api.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/shared/src/types/api.ts)

```ts
// schemas/counter.ts：入参契约与类型同源派生
export const stepInputSchema = z
  .object({
    step: z.number().int().min(1).max(100).default(1),
  })
  .default({ step: 1 });
export type StepInput = z.infer<typeof stepInputSchema>;

// constants/ipc-channels.ts：COUNTER_INCREMENT: 'counter:increment'
// types/api.ts（节选）：键即通道常量，值声明统一签名 (input?, options?) => Promise<Result<T>>
export interface ElectronApi {
  [IPC_CHANNELS.COUNTER_INCREMENT]: (
    input?: StepInput,
    options?: IpcCallOptions,
  ) => Promise<Result<CounterResult>>;
}
```

### Step 2：安全桥接层（`@app/preload`）

在 [packages/preload/src/index.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/preload/src/index.ts) 的 `apiBridge` 中，把通道常量列进 `defineIpcBridge({ invoke, sticky, event })` 对应分组，由工厂按键生成 `invokeTraced(通道, payload, options)`（第 0 位固定为业务载荷，无参传 `undefined`；第 1 位固定为可选 `IpcCallOptions`）或粘性/事件订阅器，通道名不再需要手写第二遍。若需主进程主动推送，先在 `ElectronApi` 上以品牌类型 `StickyEventSubscriber` / `EventChannelSubscriber` 声明，再把通道放进 `sticky` / `event` 组。

- **完成判据**：`apiBridge` 类型与 `ElectronApi` 100% 对齐，执行 `pnpm typecheck` 与 `pnpm --filter @app/preload run build` 无报错。

### Step 3：主进程服务与控制层（`@app/main`）

在 `services/<domain>.service.ts` 编写零 IPC 感知的单例业务类（如 [counter.service.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/main/src/services/counter.service.ts)），在 `controllers/<domain>.controller.ts` 通过 `handleTraced(channel, { schema }, handler)` 声明式挂载校验并委托 Service，并在 [controllers/index.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/main/src/controllers/index.ts) 的 `registerAllControllers()` 中显式登记（完整新域代码骨架见 [main-domain-sop.md](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/.agents/rules/main-domain-sop.md)）。

- **完成判据**：Controller 内不含业务逻辑，入参已通过 `handleTraced` 的 `schema` 声明，异常由 `handleTraced` 统一兜底为 `Result<T>`。

→ 源码：[packages/main/src/controllers/counter.controller.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/main/src/controllers/counter.controller.ts)（节选）

```ts
handleTraced(IPC_CHANNELS.COUNTER_INCREMENT, { schema: stepInputSchema }, (data) =>
  counterService.increment(data.step),
);
```

### Step 4：渲染展示层（`@app/renderer`）

在 `features/<domain>/hooks/` 下封装业务 Hook（单一通道优先用 `useIpc(IPC_CHANNELS.<KEY>)`，多通道编排使用 `useManualRequest` + `callIpc(IPC_CHANNELS.<KEY>, payload?)`，推送事件统一经 `subscribeIpc(IPC_CHANNELS.<KEY>, cb)` 订阅并在 cleanup 释放），在 `features/<domain>/components/<Xxx>/index.tsx` 按七段式纯展示渲染，并仅通过 `features/<domain>/index.tsx` 向外导出入口组件（规则见 [packages/renderer/AGENTS.md](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/renderer/AGENTS.md)）。

- **完成判据**：组件内不碰 `window.api`，请求均为 `manual: true` 显式触发，全仓执行 `pnpm typecheck && pnpm lint && pnpm test` 全绿。

→ 源码：[packages/renderer/src/features/counter/hooks/useCounter.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/renderer/src/features/counter/hooks/useCounter.ts)（节选）

```ts
// 单通道场景可用 useIpc(IPC_CHANNELS.COUNTER_GET)；多动作编排在 useManualRequest 内统一路由 callIpc
async function runCounterAction(action: CounterAction, step: number): Promise<CounterResult> {
  if (action === 'increment') {
    return callIpc(IPC_CHANNELS.COUNTER_INCREMENT, { step });
  }
  if (action === 'decrement') {
    return callIpc(IPC_CHANNELS.COUNTER_DECREMENT, { step });
  }
  return callIpc(IPC_CHANNELS.COUNTER_RESET);
}
```

## 3. 桌面端避坑注意事项

| 避坑要点                       | 事故表现与原因                                                                                 | 本仓库对齐方案                                                                                |
| :----------------------------- | :--------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------- |
| **Controller 遗漏集中登记**    | 主进程写了 Controller 却未在 `controllers/index.ts` 中注册，调用抛出 `No handler registered`。 | 必须在 `registerAllControllers()` 中显式挂载，严禁裸写分散监听。                              |
| **IPC 返回裸 Error 对象**      | 未捕获 Promise rejection 跨进程传递，渲染端收到空对象 `{}` 导致调试困难与白屏崩溃。            | 统一经 `handleTraced` 注册，自动将 `AppError` 或未知异常收敛为带 `ErrorCode` 的 `Result<T>`。 |
| **渲染层异步未走 manual-only** | 使用第三方库默认轮询或自动防抖，桌面端后台常驻时疯狂空转消耗 CPU 与电量。                      | 统一采用 `useManualRequest` 或 `useIpc`，显式由用户交互或特定 Hook 触发。                     |

## 延伸阅读

- 想看通道即键、三类通道选型（`invoke` / `sticky` / `event`）与渲染层调用原语 → 见 [IPC 通信与通道治理（IPC Channels）](/architecture/ipc-channels)
- 想看主进程控制层与纯业务服务层的职责拆解与单测方式 → 见 [分层架构](/architecture/controller-service)
- 想看跨进程通信如何用校验模型与安全桥接防止越权注入 → 见 [类型安全的 IPC 契约](/security/ipc-contract)
- 想看提交信息的 Conventional Commits 类型与简体中文校验规范 → 见 [提交信息规范](/engineering/commitlint)
