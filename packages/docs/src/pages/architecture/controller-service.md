---

title: 分层架构（Controller / Service）
description: IPC 事件收敛于 Controller，核心业务封装在 Service，脱离 Electron 依赖实现纯 Node 单测。
---

# 分层架构（Controller / Service）

> **TL;DR**：主进程通信遵循 `IPC 事件 → Controller → Service` 单向链路。Controller 通过 `handleTraced(channel, { schema }, handler)` 声明式挂载 Zod 校验并委托 Service，由 `handleTraced` 统一收敛 `Result<T>`；Service 保持无 IPC 感知与无状态单例，支持纯 Node 单测。

## 1. 为什么拆分 Controller 与 Service

桌面端主进程若把 `ipcMain.handle` 与业务逻辑混写在同一回调里，会迅速引发两类工程痛点：

1. **单测被迫依赖完整 Electron 运行时**：测试一段简单计算或配置逻辑也要拉起原生窗口与 IPC 通道，无法在无 GUI 的 Node 环境中秒级运行。
2. **业务无法跨触发源复用**：同一能力若同时需要响应 IPC 调用、启动期后台检查（如 `initApp` 启动后静默校验自启或检查更新）或托盘菜单触发，耦合 `IpcMainInvokeEvent` 的处理函数将无法直接复用。

因此主进程将「通信协议适配」与「领域逻辑执行」严格拆分到 `controllers/` 与 `services/` 两层。虽然每个业务域需要多维护一层轻量适配，但换来了纯 Node 环境下的可测性与多触发源复用能力。

## 2. 核心机制

```mermaid
flowchart LR
  IPC["IPC 事件<br/>(Preload invokeTraced)"] --> CTRL["Controller<br/>handleTraced(channel, { schema })"]
  CTRL -->|"Schema 校验失败"| FAIL["Result { success: false, VALIDATION_ERROR }"]
  CTRL -->|"Schema 校验通过"| SVC["Service 单例<br/>纯 TS 数据进出"]
  SVC -->|"正常返回"| OK["Result { success: true, data }"]
  SVC -->|"抛出 AppError / Error"| CATCH["Result { success: false, code }"]
```

### Controller 层：声明式 Schema 校验与 `handleTraced` 异常收敛

Controller 通过 `handleTraced(channel, { schema }, handler)` 挂载通道、接入 W3C 链路追踪并声明 `@app/shared/schemas` 校验模型。非法请求在进入 Service 前由 `handleTraced` 直接以 `ErrorCode.VALIDATION_ERROR` 拦截；业务执行中抛出的 `AppError` 或未知异常同样由 `handleTraced` 统一收敛为 `Result<T>`：

→ 源码：[packages/main/src/controllers/counter.controller.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/main/src/controllers/counter.controller.ts)

```ts
// 节选：handleTraced 统一承载解包、Zod 校验与 Result<T> 异常兜底
handleTraced(IPC_CHANNELS.COUNTER_INCREMENT, { schema: stepInputSchema }, (data) =>
  counterService.increment(data.step),
);
```

### Service 层：无 IPC 感知与延迟读取配置

Service 类只接收纯 TypeScript 数据结构并返回纯结果对象（异常通过抛出 `AppError` 表达业务错误码），不引入 `ipcMain` 或 `IpcMainInvokeEvent`；依赖持久化配置时在方法体内延迟调用 `getAppConfigStore()`，避免模块加载期提前求值：

→ 源码：[packages/main/src/services/counter.service.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/main/src/services/counter.service.ts)

```ts
// 节选：纯业务 Service 类与单例导出，方法内延迟读取配置 store
export class CounterService {
  getCounter(): CounterResult {
    const store = getAppConfigStore();
    return { count: store.get('serverCounter') };
  }

  increment(step = 1): CounterResult {
    const store = getAppConfigStore();
    const newCount = store.get('serverCounter') + step;
    store.set({ serverCounter: newCount });
    return { count: newCount, step };
  }
}

export const counterService = new CounterService();
```

### 单一入口集中注册

所有域控制器的 `register<Domain>Controllers()` 均在 `registerAllControllers()` 中显式装配，防止通信入口散落在业务文件各处：

→ 源码：[packages/main/src/controllers/index.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/main/src/controllers/index.ts)

```ts
// 节选：主进程 IPC 控制器的集中注册入口
export function registerAllControllers(): void {
  registerSystemControllers();
  registerUsbControllers();
  registerCounterControllers();
  registerCalculatorControllers();
  // ... 其余业务域控制器
}
```

## 3. 桌面端避坑注意事项

主进程四条架构铁律（单向调用、Zod 校验、`Result<T>` 包装、`handleTraced` 挂载及 `DIAGNOSTICS_LOG` 唯一豁免）的规范原文见 [packages/main/AGENTS.md](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/main/AGENTS.md) §2；下述为桌面端分层落地的边界说明：

- **`modules/` 与 `services/` 的职责分界**：系统横切能力（窗口、托盘、CSP、单实例锁）属于 `modules/`，由 `ModuleRunner` 在启动流水线管理；垂直业务状态与计算属于 `services/`。二者不可混写，但如 `config.controller` 可在 Service 更新配置后调用窗口注册表 `broadcast()` 同步多窗口。
- **配置 Store 必须方法内延迟读取**：`initApp` 启动前全局单例尚未初始化，若在 `new XxxService()` 构造函数里立即调用 `getAppConfigStore()`，会破坏模块装配时序并在启动阶段报错；必须在业务方法执行时再读取。
- **以构造函数注入替代拆分微型文件**：需要隔离 Electron 原生依赖（如 `autoUpdater`）进行单元测试时，应在 Service 构造函数保留可选依赖注入接缝（见 [主进程单元测试（Main Process Testing）](/testing/main-process-testing)），而非把私有映射函数生硬拆成零散文件。
- **跨进程链路追踪豁免边界**：所有 Controller 必须通过 `handleTraced` 注册；`DIAGNOSTICS_LOG`（见 [全链路追踪（W3C Trace）](/main/w3c-trace)）传 `{ trace: false }` 豁免 Span 创建，其余业务通道默认继承渲染端发起的 W3C Trace 上下文。

## 延伸阅读

- 想看主进程四条架构铁律与编码边界的完整规范 → 见 [packages/main/AGENTS.md](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/main/AGENTS.md)
- 想看主进程启动时如何按顺序装配日志、窗口、托盘等系统模块 → 见 [模块生命周期（Module Lifecycle）](/architecture/module-lifecycle)
- 想看跨进程 IPC 的 Channel-as-Key 架构、三类通道治理与渲染层消费原语 → 见 [IPC 通信与通道治理（IPC Channels）](/architecture/ipc-channels)
- 想看跨进程通信的参数校验、通道定义与预加载脚本安全桥接 → 见 [类型安全的 IPC 契约（IPC Contract）](/security/ipc-contract)
- 想看主进程如何脱离真实 Electron 窗口用依赖注入编写单元测试 → 见 [主进程单元测试（Main Process Testing）](/testing/main-process-testing)
