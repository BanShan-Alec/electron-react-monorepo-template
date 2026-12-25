---

title: 使用此模板（Use-this-template）
description: 把模板转为自己项目的八组原子任务，提供引导 Agent 执行的结构化 Prompt，每组给出目标与可复制的完成判据。
---

# 使用此模板（Use-this-template）

> **TL;DR**：通过模板创建独立仓库之后、写第一行业务之前，按 §2 八组任务完成「转为己有」。每组只给目标与判据，建议先用文首 Prompt 委派给 AI 协作者按序推进，人再对照判据逐项验收。

## 1. 为什么先改造成自有仓库（附委托 Prompt）

基于模板新建仓库后，若直接开始写业务代码，打包产物名、应用数据目录、自动更新地址与校验正则仍绑定模板身份，后期改名不仅易漏网，还会直接改变系统 `userData` 路径。写第一行业务代码前一次性跑完下面八组原子任务，能以最小成本把工程坐标彻底切换为你的产品。

### 1.1 给 Agent 的委托执行 Prompt

你可以直接复制以下 Prompt 发送给你的 AI 编程助手（如 Cursor、Claude Code、GitHub Copilot 或 Antigravity）：

```markdown
请阅读项目文档 `packages/docs/src/pages/introduction/use-this-template.md`（或参考文档站「使用此模板」页面）。
按照文档 §2 中的八组原子任务依次执行，将当前模板改造成我自己的桌面端项目。

执行要求：

1. 任务 1 请遵循命名规约与推导规则（若我未单独提供，请主动向我确认应用英文名、中文/展示名与 App ID，或按规则安全推导）；
2. 严格以每个任务给出的“判据”作为完成标准，逐项验证通过后再进入下一任务；
3. 全部任务完成后，运行任务 8 的收尾门禁命令，确保没有模板坐标残留且全仓检查全绿。
```

### 1.2 执行时机与前置条件

- **何时执行**：建议在 GitHub 点击「Use this template」创建不带模板提交历史的独立仓库之后、编写第一行业务代码之前执行；官方操作步骤见 [Creating a repository from a template](https://docs.github.com/en/repositories/creating-and-managing-repositories/creating-a-repository-from-a-template)（读它能确认如何从模板生成全新提交历史而非带上游记录的 Fork）。
- **执行方式**：使用上方 Prompt 委托 AI 协作者逐任务执行，或人工照做；每个任务均有命令或人工验收判据，逐条通过后再进入下一步，仓库内置的演示业务域随实际产品需求自行删改。

## 2. 核心机制

### 任务 1：身份与仓库坐标改名

全仓身份由根 `package.json` 单一真源解析（[build/lib/app-identity.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/build/lib/app-identity.ts) 消费），更新以下核心字段即可贯通打包产物名、主进程发布源与窗口标题（注意 `author.url` 为构建期必填项，缺失会在 `requireDisplayField` 直接中断构建）：

→ 源码：[package.json](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/package.json)（节选）

```jsonc
{
  "name": "electron-react-monorepo-template",
  "productName": "Electron React Template",
  "appId": "com.template.electron-react-monorepo",
  "description": "Type-safe Electron monorepo template powered by Vite, React and ContextBridge IPC",
  "license": "Unlicense",
  "author": {
    "name": "BanShan-Alec",
    "email": "627649674@qq.com",
    "url": "https://github.com/BanShan-Alec"
  },
  "repository": {
    "type": "git",
    "url": "https://github.com/BanShan-Alec/electron-react-monorepo-template.git"
  }
}
```

#### 字段规约与推导规则（供 Agent / 人工参考）

若未显式指定字段值，执行者应遵循以下确定性规则：

- **`name`**：必须满足纯小写正则 `/^[a-z0-9-_]+$/`（严禁空格、大写与 `@/` 等特殊符号，否则会被 `pnpm verify:prebuild` 拦截）；默认由仓库根目录名推导。
- **`productName`**：桌面窗口标题、安装器与快捷方式展示名；默认由 `name` 转为 Title Case。
- **`appId`**：应用全局唯一标识（Windows AUMID、macOS Bundle Identifier）；推荐反向域名 `com.<org-or-author>.<clean-name>`。
- **`author` / `repository` / `license`**：更新为项目拥有者的名称、个人或组织主页 `author.url`、真实 GitHub 仓库地址与协议类型。
- **运行时环境变量前缀（可选）**：若要将默认的 `EL_` 替换为自家产品缩写，需同步修改 `packages/shared/src/constants/env.ts` 的 `RUNTIME_ENV_PREFIX`、根 `.env` / `.env.example` 与 `packages/main/src/env/globals.d.ts`，改后由 `pnpm typecheck` 兜底检查漏改。

- **判据**：`pnpm verify:prebuild` 与 `pnpm build:unpack` 通过（缺失 `author.url` 等必填展示字段会在构建期报错）；`productName` 与 `appId` 对外发版后不可再改。

### 任务 2：品牌资源替换

替换安装器 / 窗口图标、界面 logo 家族与 favicon，保持安装器、Header、首屏三处视觉一致。

- **判据**：`pnpm build:unpack` 产物窗口、任务栏、安装器图标正确，界面 logo 无变形。

### 任务 3：剥离文档站

`packages/docs` 是本模板的自述文档站：与产品无关时可删掉整包及仓库内引用。需注意：根 `tsconfig.json`、`pnpm docs:*` 脚本、CI 的 `docs` job 等引用删漏后容易暴露，但 [packages/shared/src/constants/docs.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/shared/src/constants/docs.ts) 中的 `PROJECT_DOCS_URL` 是纯字符串常量，**删包后 `pnpm typecheck` 不会因此报错**；此外还有以下文档与工作流文件不会触发编译报错，必须人工核对清理：

- 根 `AGENTS.md`：`@app/docs` 包索引行与「文档站内容变动」门禁行；
- `CONTRIBUTING.md`：涉及文档站或 `docs:build` 的说明条目；
- `.github/CICD.md`：`docs` check 条目与门禁计数（基础门禁改为三项，主干门禁改为四项）；
- `packages/pr-review/src/core/workflow-engine.ts`：从 `BASELINE_CHECKS` 与 `DEFAULT_MAIN_REQUIRED_CHECKS` 移除 `'docs'`（否则 Ticket PR 或降级路径执行 `pnpm pr-review merge` 会永久等待不存在的 `docs` 检查），并同步更新 `packages/pr-review/tests/unit/workflow-engine.test.ts`；
- `packages/docs/firebase.json` 与 `packages/docs/.firebaserc`：随整包一并删除（不再向 Firebase Hosting 发布模板文档站）；
- `.github/workflows/docs-deploy.yml` 与仓库 Settings → Pages 设置：不使用 GitHub Pages 镜像时删除 workflow 并关闭 Pages；
- 根 `AGENTS.md` 的「Firebase 主站 + GitHub Pages 镜像」表述与 README 的镜像入口说明；
- 根 `patches/vocs@2.14.1.patch` 与 `pnpm-workspace.yaml` 的 `patchedDependencies` 条目：Vocs Windows 路径补丁随文档站一并删除；
- 代码注释与常量中的 `@app/docs` 或 `PROJECT_DOCS_URL`（如 `scripts/dev.ts`、`packages/shared/src/constants/docs.ts`）。

删完在 GitHub 分支保护里移除 `docs` required check——否则之后每个 PR 都会停在 Pending。

- **判据**：`pnpm docs:build` 报命令不存在为预期；`pnpm typecheck && pnpm lint && pnpm test` 绿；任务 8 的 grep 零命中。

### 任务 4：pr-review 工具链（默认保留）

默认保留、零改码：常规 PR CRUD 直接用原生 `gh` CLI，安全合入（`pnpm pr-review merge`）与规格分支评审状态查询（`pnpm pr-review review-status`）依赖 `gh` 登录即可用；要启用 AI 自动评审，在仓库 Settings → Secrets and variables → Actions 配 `OCR_LLM_URL` / `OCR_LLM_TOKEN` / `OCR_LLM_MODEL` 三枚密钥（默认 `LLM_USE_ANTHROPIC: "false"` 走 OpenAI 兼容协议，若用 Anthropic Messages 端点则在 `.github/workflows/open-code-review.yml` 改为 `"true"`）。不打算用就删 `.github/workflows/open-code-review.yml` 一个文件（留着不配 secrets，每个 PR 都会挂一个红叉）。

- **注意**：非 Spec PR 在 `opened / reopened / ready_for_review / synchronize` 自动增量触发审查，Spec PR（`spec/*` → 默认分支）按分支名自动跳过；`AI Code Review` 始终保持非 required。
- **判据**：新开一个 PR 后 `AI Code Review` 正常跑完（或 workflow 已删），`gh pr status` 能列出 PR 与 checks，`pnpm test:pr-review` 全绿。

### 任务 5：重写根 README

模板 README 讲的是模板自己（徽章、文档站入口、解法地图、演示截图）：整体重写为你的产品 README——它是什么、怎么跑、怎么贡献。

- **判据**：人工验收，重写后不再描述模板自身。

### 任务 6：版本史清零

删 `CHANGELOG.md`，删除全部 `v*` tag（本地与远端）与 GitHub Releases，按 [发版流水线（Changelogen）](/delivery/release-pipeline) 从首个版本重新起步。

- **判据**：新 tag 推送后 GitHub Release 正常生成，三平台产物齐全。

### 任务 7：依赖与配置放置

派生项目后续引入新工具（数据库 CLI、构建插件、Lint 插件等）时，遵循根 [CONTRIBUTING.md](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/CONTRIBUTING.md) §三「配置与依赖归属」：配置跟着归属包走，跨包工具配置放根目录、依赖进根 `devDependencies`（根 `dependencies` 仅 `@app/main`）。

- **判据**：新增依赖出现在其归属包的 `package.json`（运行时加载 → `dependencies`，刻意内联 → `devDependencies`）。

### 任务 8：收尾门禁

八组任务做完后跑一次总验收，拦截跨任务遗漏——删包后 lockfile 未重生成、被删对象的外部引用与残留的模板坐标：

```bash
pnpm install   # 重生成 lockfile；CI 用 --frozen-lockfile
grep -rin "banshan-alec\|electron-react-monorepo-template\|packages/docs\|@app/docs\|docs:build\|docs:dev\|docs check" \
  --exclude-dir=node_modules --exclude-dir=dist --exclude-dir=.git .
```

- **判据**：上面 grep 零命中；`pnpm typecheck && pnpm lint && pnpm test && pnpm test:e2e && pnpm verify:prebuild` 全绿；推送后 CI 全绿。

## 3. 桌面端避坑注意事项

- **`productName` 决定 `userData` 路径**：改动后旧版本的持久化数据与日志不会自动迁移，用户会表现为「设置全丢」。确需变更时在主进程显式 `app.setPath('userData', ...)`，详见 [配置项归属](/dx/configuration-map)。
- **清理 `.env` 中的模板演示 Sentry DSN**：根 `.env` 仅包含非敏感默认值（方便直接运行体验），其中的 `EL_SENTRY_DSN` / `SENTRY_ORG` / `SENTRY_PROJECT` 指向模板演示项目；派生自有项目前务必清空或替换为自家 Sentry 配置，避免把你产品的崩溃事件上报到模板项目。
- **按网络区域调整国内镜像预设**：根 `.npmrc` 预设了 `npmmirror.com` 镜像源，根 `package.json` 的 `postinstall` 同步注入了 `ELECTRON_MIRROR`；如果面向海外环境或使用私有制品库，直接删除 `.npmrc` 并将 `postinstall` 改回裸 `install-electron` 即可。
- **按需移除 `usb` 演示原生依赖**：`packages/main/package.json` 中的 `usb` 仅服务于硬件监控演示页（日常业务开发无需 C++ 工具链，仅在重编译原生模块时需要）；如果你的产品不涉及 USB 硬件通信，可直接卸载 `usb` 并删掉对应的 `usb` Controller / Service / Feature 演示域。

## 延伸阅读

- 想看首次克隆后如何在本地对齐环境、安装依赖并启动窗口 → 见 [快速上手](/introduction/getting-started)
- 想看应用身份、环境变量与用户偏好的完整修改位置对照 → 见 [配置项归属](/dx/configuration-map)
