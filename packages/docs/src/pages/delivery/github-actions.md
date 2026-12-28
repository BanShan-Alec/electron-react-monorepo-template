---

title: CI 并行门禁（GitHub Actions）
description: 分层并行校验（基础 4 项 + 面向 main 补跑 e2e），结合前置命名样式扫描与 i18n 缺译拦截，全绿方可合并。
---

# CI 并行门禁（GitHub Actions）

> **TL;DR**：GitHub Actions 在非 Draft PR 与 `main` 推送时并行触发 `typecheck`、`lint`、`test`、`docs` 四项基础门禁；`e2e` 仅在非 Draft 且目标为 `main` 的 PR（Spec PR / 单 PR）以及 `main` 推送时运行（Draft PR 跳过全部重型 CI）。其中 `lint` 串联 `verify:prebuild` 与 `i18n:check`，面向 `main` 的 PR 须五项全绿方可合入主干。

## 1. 为什么设计并行 CI 门禁

桌面端仓库同时包含主进程、预加载脚本、React 界面、文档站和真实 Electron 窗口端到端测试。如果把所有检查串成一条长流水线，每次提交都要等上十几分钟才能发现类型报错或文案漏译；如果缺少硬性门禁，打包命名违规、越界依赖或文档死链就会顺着合并请求直接流进主干。

本仓库用「分层并行 + 前置秒级拦截 + 强制全绿」形成发布前的自动化质量闭环：

- **分层解耦并行压低反馈耗时**：Draft PR 跳过全部重型 CI；非 Draft 的工单/收口 PR（目标为 `spec/<slug>`）仅并行运行 `typecheck`、`lint`、`test`、`docs` 四项基础门禁；面向 `main` 的 PR（Spec PR / 单 PR）与 `main` 推送再叠加 `e2e` 真实窗口测试，总耗时收敛在最慢任务内。
- **主干分支保护强门禁（Required Checks）**：5 个 Job 均在 `main` 分支保护规则中列为必过检查项，工作流显式声明最小只读权限 `permissions: contents: read`，任一门禁失败即阻断合并。
- **前置静态拦截早暴露问题**：在进入耗时的全仓编译和 Electron 测试前，`lint` Job 即通过 `verify:prebuild` 与 `i18n:check` 拦截包名违规、非法根依赖、离阶样式与英文缺译。

## 2. 核心机制

PR 提交或更新后，GitHub Actions 基于 `.github/workflows/ci.yml` 按 PR 角色分层调度检查流水线：Draft PR 跳过重型 CI；非 Draft 的工单 PR / 收口 PR（目标为 `spec/<slug>`）仅跑 `typecheck / lint / test / docs` 四项基础门禁；目标为 `main` 的非 Draft PR（Spec PR / 单 PR）与 `main` push 跑满 5 项，任一检查失败或处于挂起态时，分支保护规则都会阻止合入 `main`。

```mermaid
flowchart LR
    Trigger["非 Draft PR / push main<br/>concurrency cancel-in-progress"] --> J1["typecheck: pnpm typecheck"]
    Trigger --> J2["lint: lint + verify:prebuild + i18n:check"]
    Trigger --> J3["test: pnpm test"]
    Trigger --> J5["docs: @app/docs build (死链检查)"]
    Trigger -->|"仅目标为 main / push main"| J4["e2e: install-electron + build + test:e2e"]
```

### GitHub Actions 分层并行工作流

工作流启用 `concurrency.cancel-in-progress: true` 自动取消同一 PR 旧提交的排队运行；其中 `typecheck`、`lint`、`test`、`docs` 对所有非 Draft PR 生效，`e2e` 通过 `base.ref == default_branch` 条件限定在面向主干的 PR 与 `main` 推送：

→ 源码：[.github/workflows/ci.yml](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/.github/workflows/ci.yml)

```yaml
# 节选：并发取消、只读权限、Draft 跳过与面向 main 的 e2e 分层
concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true

permissions:
  contents: read

jobs:
  lint:
    if: github.event_name == 'push' || github.event.pull_request.draft == false
    runs-on: ubuntu-latest
    steps:
      - uses: ./.github/actions/setup-env
      - run: pnpm run lint
      - run: pnpm run verify:prebuild
      - run: pnpm run i18n:check
  e2e:
    if: github.event_name == 'push' || (github.event.pull_request.draft == false && github.event.pull_request.base.ref == github.event.repository.default_branch)
    runs-on: ubuntu-latest
    steps:
      - uses: ./.github/actions/setup-env
      - run: pnpm exec install-electron
      - run: pnpm run build
      - run: pnpm run test:e2e
```

### 打包前静态门禁（verify:prebuild）

`verifyPrebuild()` 负责三项静态校验：① 根 `package.json` `name` 正则校验（防发布文件名含空格或大写导致 OTA 寻址 404）；② 根 `dependencies` 白名单校验（规则详情与原理见 [依赖管理（Monorepo）](/engineering/monorepo)）；③ 调用 `verifyDesignSystem(rootDir)` 扫描 `packages/renderer/src` 下离阶字号 `text-[Npx]`、`var(--ant-*)` 越界与种子外硬编码 hex 颜色（令牌定义见 [设计规范与令牌（Design Tokens）](/ui/design-tokens)）。

此外，本地开发可通过 `pnpm typecheck && pnpm lint && pnpm test && pnpm verify:prebuild` 在提交前完整复现核心静态门禁，避免 push 后在 CI 阶段反复排错。

→ 源码：[scripts/verify-prebuild.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/scripts/verify-prebuild.ts)

```ts
// 节选：根 dependencies 白名单校验（真实连续源码）
// 2. 根目录 package.json dependencies 边界校验（防退化门禁）
const rootDeps = Object.keys(rootPkg.dependencies || {});
const allowedRootDeps = ['@app/main'];

const illegalRootDeps = rootDeps.filter((dep) => !allowedRootDeps.includes(dep));
if (illegalRootDeps.length > 0) {
  errors.push(
    `[根目录依赖违规] 根 package.json 的 dependencies 中检测到非法依赖: ${JSON.stringify(illegalRootDeps)}。\n` +
      `  -> 规范要求: 根目录 dependencies 严格仅允许 ['@app/main']，` +
      `任何其他子包（如 @app/renderer, @app/preload）或第三方依赖必须置于 devDependencies，` +
      `以防止 electron-builder 扫描依赖树时将非主进程模块卷入 app.asar 导致体积膨胀。`,
  );
} else {
  console.log('  ✅ 根目录 dependencies 边界校验通过 (严格仅限 @app/main)');
}
```

- **官方文档**：[GitHub Actions Workflow Syntax](https://docs.github.com/en/actions/writing-workflows/workflow-syntax-for-github-actions) — 读它能解决什么：理解 `concurrency` 并发分组、`permissions` 最小权限与 Job 独立运行语义。

只有对应目标分支所需的门禁全部返回绿灯（规格分支四项基础门禁 / `main` 五项 Required Checks），PR 才具备合并资格；本地改完代码后应先跑通核心门禁命令再推送评审。

## 3. 桌面端避坑注意事项

| 避坑要点                      | 事故表现与原因                                                                           | 本仓库对齐方案                                                                                    |
| :---------------------------- | :--------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------ |
| **Linux E2E 缺二进制失败**    | Electron 42+ 不再自带安装时二进制下载，CI 无缓存时直接拉起测试报错找不到可执行文件。     | 在 `e2e` Job 前显式执行 `pnpm exec install-electron`，确保无头环境二进制在位。                    |
| **未构建即跑 E2E 报入口缺失** | `electron.launch` 依赖 `packages/main/dist/index.cjs` 等产物，漏跑构建导致测试启动失败。 | `e2e` Job 强制先运行 `pnpm run build`，再执行 `pnpm run test:e2e`。                               |
| **Docs 死链仅在静态构建暴露** | 文档站跨页路径写错或缺少页面在本地 dev 热更新时不易察觉，合入后线上出现 404。            | 将 `pnpm --filter @app/docs run build` 设为独立 `docs` Required Check，静态编译发现死链立即阻断。 |
| **CI 队列被旧提交占满**       | 短时间内连续 push 同一 PR 分支，旧 Runner 继续占用配额且结果覆盖新状态。                 | 启用 `concurrency: cancel-in-progress: true`，同一 PR 新提交自动取消旧工作流。                    |

- **环境一致性基线**：所有工作流统一通过复合 Action `.github/actions/setup-env` 安装 Node 与 pnpm 依赖，确保 Runner 与本地工具链版本对齐。

## 延伸阅读

- 想看根目录 `dependencies` 白名单的完整判定规则与包级依赖划分 → 见 [依赖管理（Monorepo）](/engineering/monorepo)
- 想看本地如何构建并打包各平台安装包及安全配置 → 见 [应用打包（Electron Builder）](/delivery/electron-builder)
- 想看打 `v*` 标签后如何自动触发三平台构建并聚合成正式 Release → 见 [发版流水线（Release Pipeline）](/delivery/release-pipeline)
