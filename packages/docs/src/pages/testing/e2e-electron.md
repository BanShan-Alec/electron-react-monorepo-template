---

title: 端到端测试（Playwright）
description: Playwright 原生 `_electron` 真实拉起应用产物，采用 Worker 级冷启动复用夹具、临时数据隔离与强杀进程树守卫。
---

# 端到端测试（Playwright）

> **TL;DR**：通过 Playwright 原生 `_electron` 驱动真实构建产物，用 Worker 级单次冷启动复用压低耗时，并配合隔离 `userDataDir`、全局 `shell` 安全桩与 5 秒强杀进程树防卡死。

想看具体测试里怎么 mock 系统弹窗、断言窗口尺寸与异步日志？直接看 [端到端断言策略（Shell-stub + Tolerance）](/testing/e2e-assertions)。

## 1. 解决什么工程瓶颈

写 Electron 端到端测试最容易踩中三个拖垮研发效率的坑：

1. **冷启动太慢，CI 跑不动**：每次拉起真实 Electron 窗口需要 1.5s–3s；如果每个 `test()` 都重开一次应用，几十条用例就能把流水线拖到几分钟。
2. **异常退出留僵尸进程与锁冲突**：桌面端进程一旦因断言失败或异步 IPC 没收尾而挂起，残留进程会继续霸占单实例锁、共享系统 `userData` 或卡住 stdio 管道，导致后续测试静默退出或 45s teardown 超时。
3. **早年 Spectron 已淘汰**：通过额外桥接层控制应用不仅维护成本高，也无法直接对主进程上下文做精确打桩。

本模板用一套闭环解决以上问题：**原生 `_electron` 直连 CDP + Worker 作用域共享实例 + 临时目录隔离与 5s 进程树强杀**。整套 E2E 只需一次冷启动即可复用窗口跑完主流程，同时仍允许需要测「跨重启窗口恢复」的用例独立启停 `launchElectronApp()`，兼顾速度与隔离度。

## 2. 核心机制

```mermaid
flowchart LR
    Config["e2e/playwright.config.ts<br/>workers: 1 · fullyParallel: false"] --> Fixture["Worker 夹具 e2e/helpers/fixture.ts"]
    Fixture -->|"单 Worker 启动一次"| Launch["launchElectronApp()"]
    Launch -->|"--user-data-dir=temp · MODE=test · shell stub"| App["Electron 主进程 + firstWindow"]
    App --> Specs["各 Spec 复用 electronApp / page"]
    Specs -->|"5s 超时竞态"| Cleanup["cleanup: killProcessTree + destroyStdio + rmSync"]
```

### Worker 级全局冷启动复用夹具

`test` 扩展了 `electronCtx`（`scope: 'worker', auto: true`），在 Worker 生命周期内只执行一次 `launchElectronApp()` 与 `cleanup()`，将 `page` 与 `tempUserDataDir` 注入各测试用例复用。

→ 源码：[e2e/helpers/fixture.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/e2e/helpers/fixture.ts)

```ts
// 节选：Worker 级单次冷启动复用，所有用例结束后统一执行 cleanup
export const test = base.extend<TestFixtures, WorkerFixtures>({
  electronCtx: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright fixtures require object destructuring pattern for dependency analysis
    async ({}, use) => {
      const ctx = await launchElectronApp();
      await use(ctx);
      await ctx.cleanup();
    },
    { scope: 'worker', auto: true },
  ],
  electronApp: [
    async ({ electronCtx }, use) => {
      await use(electronCtx.electronApp);
    },
    { scope: 'worker' },
  ],
  page: async ({ electronCtx }, use) => {
    await use(electronCtx.page);
  },
  tempUserDataDir: async ({ electronCtx }, use) => {
    await use(electronCtx.tempUserDataDir);
  },
});
```

### 启动隔离、Shell 安全桩与进程树清理

`launchElectronApp()` 为每次启动分配独立的 `electron-e2e-*` 临时用户数据目录（支持外部传入 `userDataDir` 测跨重启恢复），注入 `MODE: 'test'` 与 CI 无头参数，并在进入首窗前全局覆盖 `shell` 模块防止 Linux Xvfb 下误唤起 `xdg-open` 孤儿进程；`cleanup()` 用 5 秒超时竞态兜底强杀进程树并销毁 `stdout`/`stderr` 流，彻底解除管道阻塞。

→ 源码：[e2e/helpers/electron.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/e2e/helpers/electron.ts)

```ts
// 节选：启动参数隔离 + 5 秒超时强杀进程树与 stdio 清理
const electronApp = await electron.launch({
  args: [
    '.',
    `--user-data-dir=${tempUserDataDir}`,
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--no-sandbox',
  ],
  env: { ...process.env, MODE: 'test', ...options.extraEnv },
});
// ... 节选：全局注入 shell 安全桩（openExternal / openPath / showItemInFolder）
const cleanup = async () => {
  try {
    await Promise.race([
      electronApp.close(),
      new Promise((_, reject) => {
        closeTimer = setTimeout(
          () => reject(new Error('electronApp.close() timed out after 5000ms')),
          5000,
        );
      }),
    ]);
  } catch (err) {
    if (pid) killProcessTree(pid, tempUserDataDir);
  } finally {
    if (closeTimer) clearTimeout(closeTimer);
    destroyStdio(proc);
  }
};
```

### 目录约定与单 Worker 串行配置

`e2e/` 下按职责分目录：用例只放 `tests/`，夹具放 `helpers/`，所有生成物统一收在 `artifacts/`（整目录已 gitignore）：

```text
e2e/
├── tests/              # 用例源码（*.spec.ts）
├── helpers/            # launchElectronApp() 与 Worker 级夹具
├── artifacts/          # 生成物：report/（HTML 报告）+ results/（trace / 失败截图）
├── playwright.config.ts
└── tsconfig.json
```

配置层强制关闭并发（`workers: 1`、`fullyParallel: false`），并在失败时保留 trace 与截图；日常通过 `pnpm test:e2e`（需先有构建产物）或 `pnpm test:e2e:build`（先 `pnpm run build` 再测）执行，异常退出时自动留存 `e2e/artifacts/results/`（HTML 报告在 `e2e/artifacts/report/`）供排查。根 `package.json` 已声明 `"type": "module"`，Playwright 以 ESM 语义加载 `.ts` 配置与用例；配置内产物目录写成相对路径即可——`testDir` / `outputDir` / html `outputFolder` 均相对**配置目录**解析（用例在 `e2e/tests/`，生成物统一收在 `e2e/artifacts/`），无需额外路径推导。

→ 源码：[e2e/playwright.config.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/e2e/playwright.config.ts)

```ts
// 节选：用例/生成物目录约定 + 强制单 Worker 串行执行，避免多窗口焦点与系统资源争抢
export default defineConfig({
  testDir: './tests',
  timeout: 45000,
  fullyParallel: false,
  workers: 1, // Electron E2E must run sequentially to avoid display/process lock conflicts
  reporter: [['list'], ['html', { outputFolder: 'artifacts/report', open: 'never' }]],
  outputDir: 'artifacts/results',
});
```

- **官方文档**：[Playwright Electron API](https://playwright.dev/docs/api/class-electron) — 读它能解决什么：掌握 `_electron.launch()` 启动参数、`electronApp.evaluate()` 主进程求值与 `firstWindow()` 生命周期契约。

若需测试冷启动初始尺寸或同 `userDataDir` 跨重启状态恢复，用例应显式调用 `launchElectronApp()` 独立启停实例并在 `finally` 执行 `cleanup()`，避免污染 Worker 复用窗口。

## 3. 桌面端避坑注意事项

| 避坑要点               | 事故表现与原因                                                                                             | 本仓库对齐方案                                                                                                                     |
| :--------------------- | :--------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------- |
| **未先构建即跑 E2E**   | `electron.launch` 以根 `package.json` 的 `main`（即 `packages/main/dist/index.cjs`）为入口，缺产物即报错。 | 本地使用 `pnpm test:e2e:build` 一键先构建再测；CI 的 `e2e` Job 显式在 `test:e2e` 前执行 `pnpm run build`。                         |
| **单例锁与数据污染**   | 共用默认系统 `userData` 会被本地正在运行的开发进程触发单实例锁拦截并静默退出。                             | `launchElectronApp()` 默认创建 `os.tmpdir()` 隔离目录；测跨重启恢复时显式传同一个 `userDataDir` 与 `cleanupUserData: false`。      |
| **退出死锁与管道悬挂** | `electronApp.close()` 因异步 IPC 或孤儿进程持有 stdio 挂起，Worker 45s teardown 超时。                     | 启动期全局注入 `shell` 桩；清理阶段 5s 超时后调用 `killProcessTree`（Win `taskkill /T /F` / POSIX `pkill`）并执行 `destroyStdio`。 |
| **Linux 共享内存溢出** | CI Runner 容器 `/dev/shm` 空间受限，Chromium 渲染大页面崩溃退出。                                          | 启动参数固定追加 `--disable-dev-shm-usage` 与 `--no-sandbox`。                                                                     |

## 延伸阅读

- 想看具体测试里怎么 mock 系统弹窗、给窗口尺寸留误差容忍以及轮询异步日志 → 见 [端到端断言策略（Shell-stub + Tolerance）](/testing/e2e-assertions)
- 想看打包解包后的首屏就绪与 ASAR 体积门禁 → 见 [产物冒烟测试（Dist-smoke）](/testing/artifact-smoke)
