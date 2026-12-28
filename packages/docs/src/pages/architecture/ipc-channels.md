---

title: IPC 通信与通道治理（IPC Channels）
description: 通道即键收拢跨进程契约，按 invoke / sticky / event 三类通道分类治理，统一用 useIpc、callIpc 与 subscribeIpc 消费。
---

# IPC 通信与通道治理（IPC Channels）

> **TL;DR**：以「通道即键（Channel-as-Key）」打通 `@app/shared`、`@app/preload` 与 `@app/renderer`——通道常量直接作为 `ElectronApi` 属性键，按 `invoke` / `sticky` / `event` 三类语义分层桥接，渲染层统一经 `useIpc`、`callIpc` 与 `subscribeIpc` 消费，代码、日志、Trace 与调试面板共享同一个字符串。

想看沙箱边界下如何通过 Zod 校验、`contextBridge` 白名单与 `Result<T>` 兜底防越权注入？直接看 [类型安全的 IPC 契约（IPC Contract）](/security/ipc-contract)。想按步骤从零新增一个跨端业务域（含四层检查判据）？直接看 [全栈端到端功能开发（Fullstack SOP）](/ai/fullstack-sop)。

## 1. 为什么用 Channel-as-Key 统一治理 IPC

传统 Electron 项目通常在 Preload 手写 `window.api.incrementCounter = (p) => ipcRenderer.invoke('counter:increment', p)`，业务增长后会迅速暴露三类治理失控：

1. **「方法名 ↔ 通道名」双份维护易漂移**：Preload 方法名与底层通道字符串毫无编译期绑定，写错通道名仍能通过类型检查，且排查日志时必须人工把前端方法名翻译回主进程通道名。
2. **推拉语义混用引发竞态与泄漏**：把状态快照放进普通 `ipcRenderer.on`，React 挂载稍晚就丢首帧状态；反过来把一次性脉冲做成缓存推送，又会造成重放误触发。
3. **业务层散落手写 `window.api.*` 解包**：每个组件各写一套 `if (!res.success)`、耗时统计与失败落盘，一旦要加链路追踪或统一错误码分支，全仓改动无从收口。

因此本仓库用 `IPC_CHANNELS` 常量直接充当 `ElectronApi` 键名，并把通道按语义拆成 `invoke`、`sticky`、`event` 三组，由 Preload 工厂批量生成转发器、由渲染层三个原语统一收口调用与订阅。

## 2. 核心机制

```mermaid
flowchart LR
  subgraph shared["@app/shared（唯一契约真源）"]
    CH["IPC_CHANNELS<br/>domain:action / domain:event:*"]
    API["ElectronApi<br/>键即通道常量 + 品牌类型区分"]
  end
  subgraph preload["@app/preload（声明式桥接）"]
    BRIDGE["defineIpcBridge<br/>invoke / sticky / event"]
  end
  subgraph renderer["@app/renderer（统一消费原语）"]
    HOOK["useIpc（单通道）"]
    CALL["callIpc（编排 / 自定义 traceId）"]
    SUB["subscribeIpc（推送订阅）"]
  end
  subgraph main["@app/main（集中处理）"]
    CTRL["handleTraced / webContents.send"]
  end
  CH --> API --> BRIDGE
  HOOK --> CALL --> BRIDGE --> CTRL
  CTRL -->|"sticky / event"| BRIDGE --> SUB
```

### 通道即键与命名规范

所有通道常量集中在 [ipc-channels.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/shared/src/constants/ipc-channels.ts)，按两类形态命名：请求-响应使用 `domain:action`（如 `counter:increment`），主进程推送使用 `domain:event:<name>`（如 `config:event:changed`）。

[api.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/shared/src/types/api.ts) 中的 `ElectronApi` 直接以 `[IPC_CHANNELS.*]` 为键声明成员，并通过条件类型自动派生成员子集 `IpcInvokeChannel`、`IpcStickyChannel`、`IpcEventChannel`（供 Preload 桥接表与渲染层原语共享）。不走 IPC 的同步本地桥（如 `getPlatform`、`getPathForFile`）集中声明在接口顶部，不参与三类通道键推导。

### 三类通道选型与 `defineIpcBridge` 声明式桥接

| 通道类别     | 契约类型与返回形态          | Preload 实现          | 适用场景与生命周期                                                      |
| :----------- | :-------------------------- | :-------------------- | :---------------------------------------------------------------------- |
| **`invoke`** | `Promise<Result<T>>`        | `invokeTraced`        | 请求-响应；自动注入 W3C `traceparent`，主进程 `handleTraced` 校验并兜底 |
| **`sticky`** | `StickyEventSubscriber<T>`  | `createStickyChannel` | 状态快照推送（如配置变更、更新状态）；常驻缓存最新值，新订阅微任务重放  |
| **`event`**  | `EventChannelSubscriber<T>` | `createEventChannel`  | 一次性脉冲通知（如关闭询问、下载进度）；错过即错过，订阅与取消成对释放  |

Preload 的 `defineIpcBridge` 只列三组通道清单、不手写逐条转发函数，使「方法名 ↔ 通道名」的手写配对在结构上消失：

→ 源码：[packages/preload/src/ipc-bridge.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/preload/src/ipc-bridge.ts) · [packages/preload/src/index.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/preload/src/index.ts)

```ts
// 节选：defineIpcBridge 只接收三组通道键，成员类型自动锚定 ElectronApi[channel]
export interface IpcBridgeTable {
  readonly invoke: readonly IpcInvokeChannel[];
  readonly sticky: readonly IpcStickyChannel[];
  readonly event: readonly IpcEventChannel[];
}
```

### 渲染层三个消费原语

业务 `features/` 严禁直调 `window.api[...]`，统一按场景从以下三个原语选型：

- **单一请求通道 → `useIpc(channel, options?)`**：组合 `useManualRequest + callIpc`，传 `IPC_CHANNELS.*` 即自动推导入参与解包返回类型，保持 manual-only 显式触发。
- **多通道编排 / 需自定义 `traceId` → `useManualRequest + callIpc(channel, payload?, options?)`**：`callIpc` 负责按通道键寻址、自动解包 `Result<T>`（失败抛带 `code` 与 `traceId` 的 `IpcError`）、耗时统计、失败落盘与 `traceId` 断链告警。
- **主进程推送消费 → `subscribeIpc(channel, listener)`**：统一覆盖 `sticky` 与 `event` 通道，返回 `Unsubscribe` 并在 `useEffect` cleanup 中成对释放。

→ 源码：[packages/renderer/src/hooks/useIpc.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/renderer/src/hooks/useIpc.ts) · [packages/renderer/src/lib/ipc.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/renderer/src/lib/ipc.ts)

```ts
// 节选：useIpc 仅透传 recordSuccess，将 traceId 留给单次 callIpc 现造
export function useIpc<P extends IpcInvokeChannel>(
  channel: P,
  options?: UseManualRequestOptions<IpcApiData<P>, IpcApiParams<P>> & IpcHookCallOptions,
): UseManualRequestResult<IpcApiData<P>, IpcApiParams<P>> {
  const { recordSuccess, ...requestOptions } = options ?? {};
  return useManualRequest<IpcApiData<P>, IpcApiParams<P>>(
    (...args: IpcApiParams<P>) =>
      callIpc(channel, args[0] as IpcApiPayload<P> | undefined, { recordSuccess }),
    requestOptions,
  );
}
```

## 3. 桌面端避坑注意事项

| 避坑要点                        | 事故表现与原因                                                                        | 本仓库对齐方案                                                                                                                                                                             |
| :------------------------------ | :------------------------------------------------------------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`useIpc` 禁止传入 `traceId`** | Hook 选项按渲染周期求值，传入固定 `traceId` 会让多次点击复用同号、链路树串根。        | `IpcHookCallOptions` 仅保留 `recordSuccess`；需指定 `traceId` 时在 `useManualRequest` 内现造并传给 `callIpc`。                                                                             |
| **粘性重放防状态倒退**          | 订阅到微任务重放之间若有更新的实时推送到达，无守卫重放旧缓存会让界面状态回滚。        | [push-channels.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/preload/src/push-channels.ts) 用 `latestData === cached` 引用相等守卫跳过过期重放。 |
| **扁平寻址防原型链命中**        | 通道键与 `Object.prototype` 同层，`typeof api[ch] === 'function'` 会放过 `toString`。 | `resolveBridgeMember` 必须用 `Object.hasOwn(api, channel)` 校验自有属性后再调用。                                                                                                          |
| **新增通道漏改任意一层**        | 只加常量漏登 `defineIpcBridge` 或 `registerAllControllers`，运行期报未注册错误。      | `apiBridge: ElectronApi` 在编译期拦截 Preload 漏登；主进程与全栈落地按四步 SOP 核对。                                                                                                      |

## 延伸阅读

- 想看跨进程边界如何用 Zod 校验、沙箱隔离与 `Result<T>` 兜底防越权 → 见 [类型安全的 IPC 契约（IPC Contract）](/security/ipc-contract)
- 想在开发态与打包态像 Network 面板一样实时查看每条 IPC 入参、出参与耗时 → 见 [IPC 调试面板（IPC DevTools）](/dx/ipc-devtools)
- 想看主进程侧 Controller 校验、Service 解耦与集中注册细节 → 见 [分层架构（Controller / Service）](/architecture/controller-service)
- 想看渲染进程如何按首帧、环境、激活与挂载时机分层接收初始状态 → 见 [渲染进程状态初始化（Renderer Initialization）](/architecture/renderer-initialization)
