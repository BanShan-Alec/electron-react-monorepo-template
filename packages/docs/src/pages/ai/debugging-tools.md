---

title: Agent 调试链路与选型（Debug Routing）
description: 明确 Playwright 双 CDP 链路、chrome-devtools-mcp 与 cua-driver-mcp 的能力分层，通过路由矩阵与分级护栏实现精准调试。
---

# Agent 调试链路与选型（Debug Routing）

> **TL;DR**：通过「先协议后视觉、先只读后写入」的三层调试路由，将渲染层诊断收敛至 `chrome-devtools-mcp`（`:9222`）、主进程与回归测试收敛至 Playwright `_electron.launch`，并将 `cua-driver-mcp` 限定在桌面原生交互与打包产物验收。

## 1. 为什么需要调试工具路由

Electron 应用同时包含 **Chromium 渲染层（WebContents）**、**Node.js 主进程** 与 **操作系统桌面层（托盘、原生对话框、无边框窗口）**。若不给 AI 协作者划定工具选型路径，常见失控后果有三类：

- **跨层盲调**：遇到 React 渲染报错或网络异常时直接拉起 `cua-driver-mcp` 截图猜测，既读不到 Console 堆栈，又可能因焦点切换误触宿主机其他窗口。
- **混淆 Playwright 两条 CDP 链路**：误用 `connectOverCDP(:9222)` 去测主进程 `dialog` 或窗口状态，或把临时附着开发实例的脚本直接塞进正式回归套件，污染本地 `userData`。
- **端口与锁碰撞**：同时挂载 `chrome://inspect`、MCP 与 Playwright 争抢 `9222` 端口，或在打包后没有调试端口的环境里死等 CDP 连接超时。

把三类工具按控制层级拆开并绑定前置核验与分级护栏，能让 Agent 以最小代价命中正确通道，同时把「人机协同规则」收口到单一真源 [electron-debugging-routing.md](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/.agents/rules/electron-debugging-routing.md)。

## 2. 核心规则与选型矩阵

### 三层能力触达与路由决策

```mermaid
flowchart TD
  Start["确定调试目标与运行态"] --> Q1{"交互是否在 Chromium<br/>WebContents 之外？"}
  Q1 -->|"是（托盘/原生弹窗/打包 exe）"| CUA["cua-driver-mcp<br/>桌面视觉 + 真实键鼠（限目标窗口内）"]
  Q1 -->|"否（页面 DOM / 主进程 / IPC）"| Q2{"是否需要操作主进程<br/>或跑独立 E2E 回归？"}
  Q2 -->|"是（需 evaluate/dialog mock）"| PWLaunch["Playwright _electron.launch<br/>pnpm test:e2e（双通道隔离）"]
  Q2 -->|"否（仅渲染层 WebContents）"| Q3{"目标性质？"}
  Q3 -->|"实时排错 / Console / Network / Perf"| DevTools["chrome-devtools-mcp<br/>附着 127.0.0.1:9222（先读后写）"]
  Q3 -->|"热更新窗口多步 UI 复现"| PWCDP["Playwright connectOverCDP<br/>附着 127.0.0.1:9222（仅渲染页）"]
  Q2 -.->|"主进程 .ts 源码单步断点"| Inspect["IDE Attach --inspect-brk=9229<br/>（DEV_MAIN_INSPECT_PORT）"]
```

### 工具定位与能力对照

| 工具 / 链路                     | 附着前提                                 | 触达范围                    | 典型适用场景                                                  |
| :------------------------------ | :--------------------------------------- | :-------------------------- | :------------------------------------------------------------ |
| `chrome-devtools-mcp`           | `.env` 开启 `DEV_RENDERER_CDP_PORT=9222` | 仅渲染层（WebContents）     | `pnpm dev` 下实时查 Console、Network、DOM、CSS 与性能 Trace   |
| `Playwright (connectOverCDP)`   | 附着 `127.0.0.1:9222`                    | 仅渲染层 `Page`（无主进程） | 不重启热更新窗口，用脚本连点复现多步前端状态                  |
| `Playwright (_electron.launch)` | 运行 `pnpm test:e2e` 自拉起              | 主进程 + 渲染层双通道       | 正式 E2E 回归、`electronApp.evaluate` 打桩、跨重启持久化      |
| `cua-driver-mcp`                | 无需调试端口（窗口可见）                 | OS 桌面层（黑盒视觉）       | 系统托盘、未 Mock 原生弹窗、打包产物 `pnpm build:unpack` 冒烟 |
| IDE Node Debugger               | 取消注释 `DEV_MAIN_INSPECT_PORT=9229`    | 主进程 Node 运行时          | 主进程 `.ts` 源码行级断点与启动卡死排查                       |

### 拆解 Playwright 双 CDP 链路与主进程断点拼图

`CDP (Playwright)` 在 Electron 下存在两条截然不同的链路，核心差异在于**是否掌握主进程通道**：如需确认 `_electron.launch` 与纯 Chromium CDP 连接在 API 权限上的边界，可参考 [Playwright Electron 类文档](https://playwright.dev/docs/api/class-electron)（读它能明确为何 `connectOverCDP` 无法访问 `electronApp.evaluate`）。

本仓库在 `launchElectronApp()` 中固定走 `_electron.launch` 链路，并在启动前注入隔离目录与清理宿主环境变量，保证测试稳定性：

→ 源码：[e2e/helpers/electron.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/e2e/helpers/electron.ts)（节选）

```ts
const launchEnv: Record<string, string> = {};
for (const [key, value] of Object.entries(process.env)) {
  if (value !== undefined) launchEnv[key] = value;
}
launchEnv.MODE = 'test';
Object.assign(launchEnv, options.extraEnv);
delete launchEnv.ELECTRON_RUN_AS_NODE;
const electronApp = await electron.launch({
  args: [
    '.',
    `--user-data-dir=${tempUserDataDir}`,
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--no-sandbox',
    ...(options.extraArgs ?? []),
  ],
  env: launchEnv,
});
```

此外，上述三类工具均**无法直接对主进程源码打断点**；主进程排查需配合 [scripts/dev.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/scripts/dev.ts) 的 `DEV_MAIN_INSPECT_PORT=9229` 完成能力闭环。Agent 侧的分级放行与桌面操作护栏（先读后写、窗口边界检查、高危确认）详见专项规则 [electron-debugging-routing.md](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/.agents/rules/electron-debugging-routing.md)。

## 3. 桌面端避坑注意事项

| 避坑要点               | 事故表现与原因                                                                                                   | 本仓库对齐方案                                                                                       |
| :--------------------- | :--------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------- |
| **宿主变量继承崩溃**   | 在 Agent 或 IDE 内嵌终端拉起 Electron 时，宿主继承的 `ELECTRON_RUN_AS_NODE=1` 会让主进程退化为纯 Node 模式并秒退 | `launchElectronApp()` 在启动前显式 `delete launchEnv.ELECTRON_RUN_AS_NODE`                           |
| **9222 端口多端抢占**  | 同时打开 `chrome://inspect`、MCP 与 `connectOverCDP` 连接同一开发窗口，引发靶标抢占或连接断开                    | 同一时间只保留一个 CDP 客户端接入 `DEV_RENDERER_CDP_PORT=9222`                                       |
| **单实例锁静默退出**   | 打包托盘实例或旧 `pnpm dev` 持有单实例锁时，新启动的调试实例被直接拦截退出                                       | `pnpm dev` 预检在 TTY 下提示确认清理（Non-TTY 直接报错阻断）；E2E 统一使用隔离临时 `--user-data-dir` |
| **生产包无 CDP 端口**  | 正式发布与 `pnpm build:unpack` 产物出于安全策略默认不注入 `--remote-debugging-port`                              | 打包产物黑盒验收路由至 `cua-driver-mcp`，严禁为调试把端口参数打进正式包                              |
| **CUA 焦点漂移与 DPI** | 桌面缩放、通知遮挡或后台窗口弹窗抢焦，导致坐标点击误操作宿主机其他程序                                           | 规则限定操作前先截图确认目标窗口置前且完整可见，严禁越出应用边界点击                                 |

## 延伸阅读

- 想看 `9222` 渲染调试端口与 `9229` 主进程断点端口的 `.env` 开关机制 → 见 [远程调试端口（CDP）](/dx/debug-port)
- 想看 Playwright Worker 复用夹具与 5 秒进程树强杀设计 → 见 [端到端测试（Playwright）](/testing/e2e-electron)
- 想看本仓库的三层 AI 规则路由与机器门禁协作体系 → 见 [与 AI 协作（AI Collaboration）](/introduction/ai-collaboration)
