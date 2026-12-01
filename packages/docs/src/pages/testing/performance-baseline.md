---

title: 性能基线（Benchmark）
description: 采用 JIT 预热与多轮中位数采样消除系统抖动，设置独立门禁守护高频遥测的微秒级开销。
---

# 性能基线（Benchmark）

> **TL;DR**：高频 IPC 与遥测埋点的微秒级开销在功能测试中无法察觉。仓库通过 500 次 JIT 预热、5 轮 × 2000 次对照采样与中位数（Median）聚合配合 10x 回归护栏（`< 1ms`）守护链路追踪性能，并借 `BENCHMARK=true` 与日常单测彻底隔离。

## 1. 为什么必须守住启动与 IPC 耗时基线

单次链路追踪 Span 创建即便退化 `0.5ms`，普通功能测试也全绿通过，界面肉眼同样无感；但放在桌面端高频 IPC 轮询或密集日志管道中，这点开销会迅速放大为主进程事件循环卡顿。反过来，若在日常 PR 流水线里直接跑一次循环测速，V8 冷启动解释执行、GC 突刺与 CI 共享 CPU 抢占又会让断言频繁误报翻红。

因此基准套件以硬性统计规则与执行隔离构成性能闭环：先跑 `500` 次预热稳定 JIT，再取 `5` 轮 × `2000` 次同构对照采样的增量中位数校验 `< 1ms`（在 `0.1ms` 目标上预留 10x 调度容差），并通过 `BENCHMARK=true` 与日常 `pnpm test` 物理隔离，既守住微秒级性能基线，又不拖慢日常 PR 门禁。

## 2. 核心机制

基准套件通过「固定轮次预热 + 同构对照组/实验组差值 + 中位数聚合」将调度噪声剥离出断言，输出 `baselineMedianMs`、`tracedMedianMs`、`overheadMedianMs` 及极值统计供人工巡检。

```mermaid
flowchart LR
    Cmd["pnpm test:bench (BENCHMARK=true)"] --> Warmup["WARMUP_ITERATIONS = 500<br/>预热 work 与 startActiveSpan"]
    Warmup --> Rounds["ROUNDS = 5 × ITERATIONS = 2000"]
    Rounds --> Base["baselineSamples (裸调用均值)"]
    Rounds --> Traced["tracedSamples (Span 包裹均值)"]
    Base & Traced --> Median["median(traced - baseline)"]
    Median --> Guard["expect(overheadMedianMs).toBeLessThan(1)"]
```

### 预热与多轮中位数基准采样

测试先执行 `WARMUP_ITERATIONS`（500 次）预热基线工作函数与 `tracer.startActiveSpan`，随后进行 5 轮每轮 2000 次的同构对照采样，最后对每轮差值（`traced - baseline`）求中位数并校验 `< 1ms` 护栏（在 0.1ms 原目标上留出 10x 调度容差，防止数量级性能退化）。

→ 源码：[packages/main/tests/benchmark/tracer-perf.test.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/main/tests/benchmark/tracer-perf.test.ts)

```ts
// 节选：JIT 预热、5 轮对照采样与中位数回归护栏
describe('Performance Benchmark (Spec §6)', () => {
  it('reports tracer overhead across warmed-up rounds instead of a single timing sample', async () => {
    const tracer = getTracer();
    const work = async (value: number) => value * 2;

    // 预热：先让 JIT 稳定，避免首轮解释执行污染基线
    for (let i = 0; i < WARMUP_ITERATIONS; i++) {
      await work(i);
      await tracer.startActiveSpan('benchmark.warmup', undefined, () => work(i));
    }

    const baselineSamples: number[] = [];
    const tracedSamples: number[] = [];
    for (let round = 0; round < ROUNDS; round++) {
      baselineSamples.push(await measurePerCall(work));
      tracedSamples.push(
        await measurePerCall((index) =>
          tracer.startActiveSpan('benchmark.operation', { attributes: { index } }, () =>
            work(index),
          ),
        ),
      );
    }

    const overheadSamples = tracedSamples.map((traced, index) => traced - baselineSamples[index]);
    expect(median(overheadSamples)).toBeLessThan(1);
  });
});
```

### 独立执行与日常门禁隔离

`.config/vitest.config.ts` 通过 `process.env.BENCHMARK === 'true'` 切换测试匹配范围：日常 `pnpm test` 显式排除 `packages/main/tests/benchmark/**`，仅在执行以下命令时独立跑通性能基线（Vitest 通用配置结构见 [单元测试（Vitest）](/testing/unit-tests)）。

推荐在本地空闲 CPU 环境下执行以下命令以获取稳定基准数据：

→ 源码：[package.json](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/package.json)

```bash
pnpm test:bench   # 等价于 cross-env BENCHMARK=true vitest run -c .config/vitest.config.ts
```

控制台会打印每轮统计摘要，确认 `overheadMedianMs` 远低于 `1ms` 即通过回归门禁。若连续多轮中位数逼近或突破 1ms 阈值，应重点排查是否误将同步文件 I/O 或大对象深拷贝带入了 Span 创建热路径。

- **官方文档**：[Node.js `performance.now()`](https://nodejs.org/api/perf_hooks.html#performancenow) — 读它能解决什么：理解 Node 高精度单调时钟在微秒级基准采样中的计时精度与防系统时钟回拨特性。

若需修改采样轮次或回归护栏倍数，应同步评估 CI Runner 与开发机调度噪声后再调整常量。

## 3. 桌面端避坑注意事项

| 避坑要点                 | 事故表现与原因                                                                                 | 本仓库对齐方案                                                                              |
| :----------------------- | :--------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------ |
| **无预热单轮采样翻红**   | 直接循环测一次 `performance.now()`，首轮 JIT 解释执行与偶发 GC 导致耗时成倍放大。              | 固定前置 `WARMUP_ITERATIONS`（500 次）预热，并取 5 轮中位数 `median()` 过滤极端毛刺。       |
| **绝对微秒阈值误报**     | 将断言卡死在 `< 0.1ms`，在笔记本节能模式或后台负载较高时频繁误触失败。                         | 在 0.1ms 目标上保留 10x 宽松护栏（`< 1ms`），聚焦拦截数量级退化而非单机绝对波动。           |
| **基准测试污染日常 CI**  | 若把 `benchmark` 混进 `pnpm test`，共享 CPU 虚拟化抖动会导致 PR 门禁随机翻红。                 | 由 `.config/vitest.config.ts` 的 `BENCHMARK=true` 开关物理隔离，日常 `pnpm test` 自动排除。 |
| **对照组与实验组不同构** | 对照组用同步函数而实验组套了一层 async 闭包，测出的是 Promise 调度差异而非 `tracer` 真实开销。 | `work` 与 `startActiveSpan` 回调保持同构 `async` 签名，仅对比有无 Span 包裹的增量差值。     |

## 延伸阅读

- 想看全仓单元测试通用配置及各包日常门禁运行方式 → 见 [单元测试（Vitest）](/testing/unit-tests)
- 想看跨进程链路追踪的上下文传播、采样与日志落盘机制 → 见 [全链路追踪（W3C-trace）](/main/tracing)
