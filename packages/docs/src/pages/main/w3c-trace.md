---

title: 全链路追踪（W3C Trace）
description: W3C traceparent 从 Preload 穿透主进程，AsyncLocalStorage 维持上下文。
---

# 全链路追踪（W3C Trace）

> **TL;DR**：业务 IPC 自动携带轻量 W3C `traceparent` 上下文；主进程借助 `AsyncLocalStorage` 维持调用链路，日志自动挂载 `[trace_id:...]`，返回结果回注 `traceId`，无需引入繁重的外部 APM SDK。

## 1. 为什么需要全链路追踪

桌面跨进程调用排障经常陷入困境：

- 用户报告“点击按钮报错”，开发者在前端看到 UI 报错，却无法从主进程大量日志中找到是哪一次 IPC 失败引发的。
- 传统 OpenTelemetry / SkyWalking 等 SDK 体积极大且依赖 Node 原生动态 Hook，打包进 Electron ASAR 时极易产生兼容性与体积问题。

工程采用纯函数实现的 W3C Trace Context 规范，零外部 SDK 实现跨端穿透。

→ 官方文档：[W3C Trace Context](https://www.w3.org/TR/trace-context/)（读它能了解 `traceparent` 字段格式、`trace-id` / `parent-id` / `trace-flags` 规范与跨进程透传约定）。

## 2. 核心机制

```mermaid
sequenceDiagram
    box LightBlue 渲染进程（Renderer）
        participant R as Renderer
    end
    box LightYellow Preload（隔离桥，sandbox 边界）
        participant P as Preload
    end
    box LightGreen 主进程（Main）
        participant M as Main
        participant ALS as AsyncLocalStorage
    end
    box LightGray 落盘产物
        participant L as main.log
        participant T as traces.ndjson
    end

    R->>P: callIpc(IPC_CHANNELS.X) → window.api[通道]
    P->>M: invokeTraced → ipcRenderer.invoke(channel, { __trace_carrier, data })
    M->>M: isTracedIpcPayload 守卫 → 解包并 extract 父上下文
    M->>ALS: startActiveSpan → storage.run(context, fn)
    ALS-->>M: getActiveContext() 返回当前 SpanContext
    M->>L: injectTraceHook 前缀 [trace_id:… span_id:…]
    M->>T: onSpanEnd 追加 SpanRecord（NDJSON）
    M-->>P: handleTraced 统一包装 Result 并注入 traceId
    P-->>R: 返回 Result
```

链路只有一条主线：Preload 在 `invokeTraced` 里生成（或复用调用点预生成的）`traceId` 与 `spanId`，并序列化成 W3C `traceparent`，塞进 `__trace_carrier`；主进程 `handleTraced` 先用 `isTracedIpcPayload` 守卫判定载荷，命中才解包并 `extract` 出父上下文，再交给 `Tracer.startActiveSpan` 在 `AsyncLocalStorage` 里 `run`；此后这条异步调用链上的日志前缀、Span 落盘、返回值注入都从同一份上下文取值。

### 关键实现：Preload 生成（或复用）并注入 traceparent

所有业务 IPC 请求都由 `invokeTraced` 生成 W3C 上下文，作为元数据随载荷下发；`callOptions` 一并透传，供主进程决定是否记录成功 Span，其中可选携带调用点预生成的 `traceId`——存在即复用，不再另生成：

→ 源码：[packages/preload/src/telemetry/ipc-tracer.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/preload/src/telemetry/ipc-tracer.ts)

```ts
export async function invokeTraced<R = unknown, T = unknown>(
  channel: string,
  data?: T,
  callOptions?: IpcCallOptions,
): Promise<R> {
  const traceId = resolveTraceId(callOptions);
  const spanId = generateSpanId();
  const traceparent = serializeTraceParent({
    traceId,
    spanId,
    traceFlags: '01',
  });

  const payload: TracedIpcPayload<T | undefined> = {
    __trace_carrier: {
      traceparent,
    },
    callOptions,
    data,
  };

  return ipcRenderer.invoke(channel, payload);
}
```

### 关键实现：主进程解包并在 AsyncLocalStorage 中续接

`handleTraced`（[packages/main/src/telemetry/ipc-tracer.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/main/src/telemetry/ipc-tracer.ts)）注册 `ipcMain.handle`：先用 `isTracedIpcPayload` 判断入参，提取 `data`、`recordSuccess` 与 `__trace_carrier` 后调用 `tracer.startActiveSpan` 建立 `ipc.receive:` 子 Span。续接关键是 `this.storage.run(manualSpan.context, ...)`，使 handler 内任意深度的异步调用都能通过 `getActiveContext()` 取到当前上下文：

→ 源码：[packages/main/src/telemetry/tracer.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/main/src/telemetry/tracer.ts)

```ts
  // 节选：Tracer.startActiveSpan 绑定 AsyncLocalStorage 与成功采样开关
  public async startActiveSpan<T>(
    name: string,
    options: SpanOptions | undefined,
    fn: (span: ISpanScope) => Promise<T> | T,
  ): Promise<T> {
    const manualSpan = this.startManualSpan(name, options);

    return this.storage.run(manualSpan.context, async () => {
      const state: { status: 'OK' | 'ERROR' } = { status: 'OK' };
      // ... span: ISpanScope 方法代理省略
      try {
        const result = await fn(span);
        if (options?.recordSuccess !== false || state.status === 'ERROR') {
          manualSpan.end(state.status);
        }
        return result;
      } catch (err) {
        manualSpan.recordException(err);
        manualSpan.end('ERROR');
        throw err;
      }
    });
  }
```

### 三个出口：日志前缀、NDJSON、Result.traceId

1. **主进程日志前缀**：活跃上下文存在时，`LogManager` 的 `injectTraceHook` 从 `getActiveContext()` 取值，`main.log` 自动前缀 `[trace_id:xxxx span_id:yyyy]`。
2. **遥测落盘**：Span 结束时 `onSpanEnd` 监听器将 `SpanRecord` 以单行 JSON 写入 `traces.ndjson`。
3. **结果包装与回注**：`handleTraced` 统一将处理器返回值与捕获异常包装为 `Result<T>`，并在追踪开启时注入 `traceId`，渲染层请求层在报错时提取并写进日志。

### 启动耗时 span 速查

冷启动被切成两条独立 span，与 IPC span 同落 `traces.ndjson`：

| span 名                 | 覆盖区间                                         | 关键字段                                                     |
| :---------------------- | :----------------------------------------------- | :----------------------------------------------------------- |
| `app.initialization`    | 模块装配开始 → `moduleRunner.whenReady()` 完成   | `initMs`（以进程启动为锚的总耗时）、事件 `app.modules_ready` |
| `window.initialization` | `window.created` → `dom_ready` → `ready_to_show` | `window.name` / `window.id`、`duration_ms`                   |

两者各起一条独立 trace，拼起来即「进程启动 → 窗口可显示」；启动阶段没有跨进程 trace 关联。

## 3. 桌面端避坑注意事项

- **日志管道本身严禁生成 Span**：
  - `IPC_CHANNELS.DIAGNOSTICS_LOG` 必须传 `{ trace: false }` 给 `handleTraced` 豁免 Span 与 IPC 调试日志（同时仍统一解包 `TracedIpcPayload`、校验入参并包装 `Result`）。若日志管道自身生成 Span 并触发日志，将导致“日志触发遥测、遥测触发日志”的递归自噪。
- **高频成功轮询可关闭成功 Span 写入**：
  - 心跳或高频轮询可在 `IpcCallOptions` 传入 `recordSuccess: false`，仅在 `state.status === 'ERROR'` 或抛出异常时调用 `manualSpan.end` 写入 `traces.ndjson`。
- **需要页面先拿到 traceId 时在调用点预生成**：
  - 界面要在失败弹窗里直接给出可复制的 trace_id（而不是等日志里翻），就在发起前 `generateTraceId()` 并作为 `IpcCallOptions.traceId` 传入；preload 归一为小写后复用到 traceparent，主进程据此续接同一条链路。一次调用一个 id，不得复用到第二次调用（否则主进程会造出并列的多条根 span）。渲染层若传了预生成值而主进程回了另一个 id，`callIpc` 会记一行 `trace_id broken` 哨兵。

## 延伸阅读

- 想看主进程、渲染窗口和追踪日志如何分文件落盘、轮转以及限流防刷爆 → 见 [本地日志](/main/electron-log)
- 想看拿到报错返回的 `traceId` 后如何联查日志文件来定位问题 → 见 [日志与链路排查](/dx/log-troubleshooting)
