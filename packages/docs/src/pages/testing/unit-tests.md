---

title: 单元测试（Vitest）
description: 借助 Vitest 原生 ESM 与别名推导秒级执行全仓单元测试，纯 Node 环境覆盖四业务包与 build 构建底座纯逻辑。
---

# 单元测试（Vitest）

> **TL;DR**：全仓采用 Vitest 统一驱动单元测试。配置文件收敛至 `vitest.config.ts`，在纯 Node 环境下并行覆盖 `main`、`preload`、`renderer`、`shared` 四包及 `build/` 构建底座的纯逻辑与契约校验，通过源码单一真源常量驱动边界断言，DOM 交互交给 Playwright E2E。

想看主进程脱离真实 Electron 环境、用 EventEmitter 与依赖注入写单测的套路？直接看 [主进程单元测试（Main Process Testing）](/testing/main-process-tests)。

## 1. 为什么选 Vitest 统一全仓单测

在多包 Electron Monorepo 中，若测试工具链与 Vite 8 割裂（例如维护另一套 Babel / ts-jest 转译配置），路径别名与编译期宏极易漂移；如果再给所有单测挂载 jsdom 或 happy-dom 模拟浏览器环境，内存开销与执行耗时都会成倍膨胀，而测试里手写的阈值字面量也会在源码常量调整后沦为假绿断言。

统一采用 Vitest 后，全仓测试直接共享 Vite 8 原生 ESM 与 `tsconfigPaths` 解析，并将四包及 `build/` 的执行环境锁定在极轻量的 `environment: 'node'`（渲染主题变量走 `renderToString` 校验，独立 CLI 工具包 `packages/pr-review` 单独拆出 `pnpm test:pr-review`），同时直接导入源码常量驱动断言，在秒级闭环内维持单测与构建产物的同构一致性。

## 2. 核心机制

全仓 4 个业务包（`main` / `preload` / `renderer` / `shared`）与 `build/` 构建底座的单元测试均由根目录 `vitest.config.ts` 统一调度，本地开发与 CI `test` Job 共享同一套筛选与路径解析配置。

```mermaid
flowchart LR
    RootCmd["pnpm test"] --> Config["vitest.config.ts"]
    Config -->|"environment: node + tsconfigPaths"| Matrix{"单测矩阵"}
    Matrix --> Main["packages/main/tests/unit"]
    Matrix --> Preload["packages/preload/tests/unit"]
    Matrix --> Renderer["packages/renderer/tests/unit"]
    Matrix --> Shared["packages/shared/tests/unit"]
    Matrix --> Build["build/tests"]
    RootCmd2["pnpm test:pr-review"] --> PrReview["packages/pr-review/tests/unit"]
    RootCmd3["pnpm test:bench"] -->|"BENCHMARK=true"| Bench["性能基线 /testing/performance-baseline"]
```

### 集中式配置与路径别名对齐

Vitest 配置直接 `import { REPO_ROOT }`（`build/lib/repo-paths.ts` 的物理位置常量）作为仓库根目录，避免依赖 `process.cwd()` 产生工作目录偏移；路径别名真源为 `packages/tsconfig/base.json`（Vite 8 原生 `tsconfigPaths`）。展示元数据已随 `AppRuntimeEnv.appInfo` 快照经 preload 注入，单测不再需要任何编译期常量 define。完整 `BENCHMARK=true` 隔离逻辑见 [性能基线（Benchmark）](/testing/performance-baseline)。

→ 源码：[vitest.config.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/vitest.config.ts)

```ts
// 节选：根路径推导与路径别名
import { REPO_ROOT } from './build/lib/repo-paths.ts';

export default defineConfig({
  root: REPO_ROOT,
  tsconfig: path.join(REPO_ROOT, 'tsconfig.json'),
  // 别名真源：packages/tsconfig/base.json（Vite 8 原生 tsconfigPaths）
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    environment: 'node',
    globals: true,
  },
});
```

- **官方文档**：[Vitest Configuration](https://vitest.dev/config/) — 读它能解决什么：理解 `environment: 'node'`、`resolve.tsconfigPaths` 与 `include`/`exclude` 过滤规则的底层匹配语义。

### 根脚本运行矩阵

所有单元测试均从仓库根目录通过 `package.json` 脚本统一调度，无需手动拼接配置文件路径：

→ 源码：[package.json](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/package.json)

```bash
pnpm test            # 运行 main / preload / renderer / shared 与 build/ 单元测试（排除 benchmark 与 pr-review）
pnpm test:watch      # 监听模式，本地开发增量反馈
pnpm test:pr-review  # 单独运行 packages/pr-review 单元测试（根 pnpm test 已将其排除）
```

### 跨包纯逻辑与源码常量直连断言

各包与构建底座单测均在无浏览器、无 Electron 窗口的纯 Node 进程中运行：例如 `build` 校验根 `.env` 幂等自注册（[env.test.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/build/tests/env.test.ts)），`shared` 校验运行时环境 Base64URL 编解码（[env-packer.test.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/shared/tests/unit/env-packer.test.ts)），`preload` 用轻量 `ipcRenderer` mock 验证粘性事件回放（[sticky.test.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/preload/tests/unit/sticky.test.ts)），`renderer` 用 React `renderToString` 与 `@ant-design/cssinjs` 提取样式校验主题变量（[design-tokens.test.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/renderer/tests/unit/design-tokens.test.ts)），`main` 则直接引入源码阈值常量驱动边界断言：

→ 源码：[packages/main/tests/unit/renderer-log-line.test.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/main/tests/unit/renderer-log-line.test.ts)

```ts
describe('truncateRenderedLine', () => {
  it('should truncate over-long lines and keep the total length within max', () => {
    const line = 'x'.repeat(2500);
    const result = truncateRenderedLine(line);
    const suffix = ' [truncated 500 chars]';

    expect(result).toContain(`[truncated ${500} chars]`);
    expect(result.length).toBe(RENDERER_LINE_MAX_LENGTH);
    expect(result.endsWith(suffix)).toBe(true);
    expect(result.startsWith('x'.repeat(RENDERER_LINE_MAX_LENGTH - suffix.length))).toBe(true);
  });
});
```

## 3. 桌面端避坑注意事项

| 避坑要点                   | 事故表现与原因                                                                          | 本仓库对齐方案                                                                                                            |
| :------------------------- | :-------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------ |
| **漏跑 `pr-review` 单测**  | 根配置显式排除了 `packages/pr-review/**`，修改该包后只跑 `pnpm test` 会造成测试假绿。   | 改动 `packages/pr-review` 时必须额外执行 `pnpm test:pr-review`。                                                          |
| **编译期全局常量未定义**   | 单测引入主进程编译期宏（如 `__RELEASE_NAME__`）的模块时，宏在 vitest 下为 `undefined`。 | 源码统一用 `typeof X !== 'undefined'` 守卫（见 `packages/main/src/env/runtime-env.ts`），新增全局宏必须保持同一防御姿势。 |
| **测试硬编码破坏单一真源** | 在测试中手写阈值字面量（如 `2000`），源码常量变更后断言与实现脱节。                     | 测试文件直接 `import` 源码常量（如 `RENDERER_LINE_MAX_LENGTH`）做边界断言，保持真源联动。                                 |
| **工作目录漂移与环境膨胀** | 在子包目录执行命令或引入 jsdom 导致路径失效与内存开销翻倍。                             | 配置文件收口仓库根并统一用 `REPO_ROOT` 锚定；单测严守 `node` 环境，真实 DOM 交由 Playwright。                             |

## 延伸阅读

- 想看主进程如何用构造器依赖注入与事件模拟脱离真实 Electron 运行单测 → 见 [主进程单元测试（Main Process Testing）](/testing/main-process-tests)
- 想看开启基准模式后如何执行遥测性能采样与耗时回归检查 → 见 [性能基线（Benchmark）](/testing/performance-baseline)
- 想看真实渲染窗口、系统弹窗与跨进程交互的端到端测试 → 见 [端到端测试（Playwright）](/testing/e2e-electron)
