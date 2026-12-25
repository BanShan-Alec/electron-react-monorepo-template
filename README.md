<div align="center">

<img src="build/resources/icon.png" alt="Electron React Template" width="96" />

# Electron React Template

Electron 桌面端工程化解法合集：按前端工程化 9 大维度组织，每个解法都对应本仓库经过发版验证的真实实现<br />
仓库同时是一套可 clone 的模板——**类型安全 · 契约先行的 Electron 单仓模板**：[使用此模板](https://banshan-alec.github.io/electron-react-monorepo-template/introduction/use-this-template)，解法就是你的起步代码

<p>
<a href="https://github.com/BanShan-Alec/electron-react-monorepo-template/releases/latest"><img src="https://img.shields.io/github/v/release/BanShan-Alec/electron-react-monorepo-template?label=Release&color=1677ff" alt="Release" /></a>
<a href="https://github.com/BanShan-Alec/electron-react-monorepo-template/actions/workflows/ci.yml"><img src="https://github.com/BanShan-Alec/electron-react-monorepo-template/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/license-Unlicense-blue.svg" alt="License: Unlicense" /></a>
<a href="https://nodejs.org"><img src="https://img.shields.io/badge/Node.js-%3E%3D24.0.0-339933?logo=node.js&logoColor=white" alt="Node.js" /></a>
</p>

<p>
<a href="https://banshan-alec.github.io/electron-react-monorepo-template/">文档站</a> ·
<a href="https://github.com/BanShan-Alec/electron-react-monorepo-template/releases/latest">下载体验包</a> ·
<a href="#-解法地图">解法地图</a> ·
<a href="#-仓库架构">仓库架构</a> ·
<a href="#-快速开始">快速开始</a> ·
<a href="CONTRIBUTING.md">贡献指南</a> ·
<a href="AGENTS.md">AGENTS.md</a>
</p>
<p>
Electron 45 · React 19 · Vite 8 · TypeScript 7 · Antd 6 · TailwindCSS 4 · Zod · LinguiJS · Biome · Playwright · Vitest
</p>

</div>

---

> [!TIP]
> **完整文档站**：[banshan-alec.github.io/electron-react-monorepo-template](https://banshan-alec.github.io/electron-react-monorepo-template/)
>
> 按前端工程化 9 个维度组织的解法页，源码链接直达仓库真实文件；同时对 AI 友好——内置 `llms.txt` 目录索引、`llms-full.txt` 全站正文与每页纯 Markdown 文件，首页可一键复制 AI 参考指令。

## ✨ 为什么是这份合集？

- **发版级，而非片段** —— 每个解法都随本仓库的安装包发出去、被真实更新过若干版本；不是开发态能跑就贴出来的 workaround
- **源码可直接抄** —— 讲清为什么这样选、核心机制怎么落地与桌面端避坑要点，每段关键实现都链到仓库真实文件
- **对 AI 友好（Agent-ready）** —— 文档站提供 `llms.txt` 目录索引、`llms-full.txt` 全站正文与每页纯 Markdown 文件（`assets/md/*.md`），页头带标准 Markdown alternate 声明，首页可一键复制「先读索引再查源码」的 AI 参考指令
- **成体系，不是清单堆叠** —— 9 个维度覆盖从工程基座到交付门禁，坑与坑之间的关联写在同一个体系里
- **模板即载体** —— 整份合集就是一个可 clone 的 Electron Monorepo 模板，照着解法改造即可起步；不想本地装环境也可直接到 [GitHub Releases](https://github.com/BanShan-Alec/electron-react-monorepo-template/releases/latest) 下载三平台体验包

| 工程痛点           | 默认 Electron 脚手架                  | 本仓库发版级解法                                                                                                                                                                                                                                                           |
| :----------------- | :------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **跨进程 IPC**     | 手拼字符串通道、无校验、裸传 Error    | Channel-as-Key 契约 + Zod 边界校验 + `Result<T>` 互斥返回（[IPC 治理](https://banshan-alec.github.io/electron-react-monorepo-template/architecture/ipc-architecture) · [安全契约](https://banshan-alec.github.io/electron-react-monorepo-template/security/ipc-contract)） |
| **IPC 流量排查**   | Network 面板看不到，只能两头翻日志    | 内置零侵入 **DevTools → IPC** 抓包面板，查看入参、出参、耗时瀑布与 `traceId`（[IPC 调试面板](https://banshan-alec.github.io/electron-react-monorepo-template/dx/ipc-devtools)）                                                                                            |
| **首屏与多窗口**   | 挂载后再异步拉配置，闪白、丢状态竞态  | 按消费时机拆 4 层（URL Query / 启动参数 / 粘性重放 / `useIpc`）消除闪屏（[渲染进程状态初始化](https://banshan-alec.github.io/electron-react-monorepo-template/architecture/renderer-hydration)）                                                                           |
| **线上排障与日志** | 主/渲染进程日志孤立，打包后难定位现场 | W3C `trace_id` 跨进程透传 + 分文件轮转日志 + `traces.ndjson`（[全链路追踪](https://banshan-alec.github.io/electron-react-monorepo-template/main/tracing) · [日志排查](https://banshan-alec.github.io/electron-react-monorepo-template/dx/log-troubleshooting)）            |
| **测试与发布门禁** | 只测纯网页或无头模拟，打包后路径翻车  | Playwright 真实 Electron 窗口 E2E + ASAR 体积与解包冒烟门禁（[E2E 测试](https://banshan-alec.github.io/electron-react-monorepo-template/testing/e2e-electron) · [产物冒烟](https://banshan-alec.github.io/electron-react-monorepo-template/testing/artifact-smoke)）       |
| **AI 协同研发**    | AI 容易破坏分层边界、漏跑多端门禁     | 分层 `AGENTS.md` + 全栈四步 SOP + 两层 PR 规格交付与分级 CI（[与 AI 协作](https://banshan-alec.github.io/electron-react-monorepo-template/introduction/ai-collaboration) · [规格交付](https://banshan-alec.github.io/electron-react-monorepo-template/ai/implement-spec)） |

## 📸 截图

**应用主窗口（深色主题）**

![应用主窗口](.github/assets/screenshots/app-on-desktop.webp)

**IPC 调试面板（DevTools → IPC）**

![IPC 调试面板](packages/docs/public/images/ipc-devtools-panel.webp)

**文档站**

![文档站](.github/assets/screenshots/docs-site.webp)

**社交分享预览图（Social Preview）**

![社交分享预览图](packages/docs/public/images/social-preview.webp)

## 🧭 解法地图

完整目录以文档站为准（9 个维度，这里只挂每维第一篇入口）：

**[查看完整解法目录 →](https://banshan-alec.github.io/electron-react-monorepo-template/)**

[工程化基座](https://banshan-alec.github.io/electron-react-monorepo-template/engineering/dependency-management/) · [AI 协同](https://banshan-alec.github.io/electron-react-monorepo-template/ai/fullstack-sop/) · [开发体验](https://banshan-alec.github.io/electron-react-monorepo-template/dx/dev-orchestration/) · [架构组织](https://banshan-alec.github.io/electron-react-monorepo-template/architecture/multi-window/) · [界面与交互](https://banshan-alec.github.io/electron-react-monorepo-template/ui/antd/) · [主进程运行时](https://banshan-alec.github.io/electron-react-monorepo-template/main/tracing/) · [安全与性能](https://banshan-alec.github.io/electron-react-monorepo-template/security/sandbox/) · [测试矩阵](https://banshan-alec.github.io/electron-react-monorepo-template/testing/unit-tests/) · [交付门禁](https://banshan-alec.github.io/electron-react-monorepo-template/delivery/packaging/)

## 🏗️ 仓库架构

```text
electron-react-monorepo-template/
├── packages/
│   ├── main/          # 主进程：ModuleRunner 模块链 + Controller/Service
│   ├── preload/       # 预加载桥：apiBridge 封闭暴露面 + invokeTraced 链路追踪
│   ├── renderer/      # 渲染进程：React 19 + 双入口 + features 领域架构
│   ├── shared/        # 跨进程契约层：IPC_CHANNELS / Result<T> / zod schemas
│   ├── ipc-devtools/  # DevTools 扩展：内置 IPC 请求与推送抓包面板（类 Network）
│   ├── pr-review/     # OCR 覆盖裁决、五态状态查询与安全合入护栏 CLI
│   ├── docs/          # 解法文档站（Vocs，GitHub Pages 部署）
│   └── tsconfig/      # base / node / react 编译配置继承包
├── .github/           # CI / CodeQL / OpenCodeReview / Docs / Release
├── build/             # electron-builder 动态打包 + Sentry 构建配置
├── scripts/           # dev / build / port-guard / verify-prebuild / verify-postbuild
└── e2e/               # Playwright 桌面端 E2E（tests/ 用例 · helpers/ 夹具 · artifacts/ 生成物）
```

各业务包的职责与架构规则都在 `packages/<name>/` 下，全仓任务路由与红线指引见根 [AGENTS.md](AGENTS.md)。日常 AI 研发推荐搭配基于 Matt Pocock 工程方法论的中文增强技能集 [BanShan-Alec/skills](https://github.com/BanShan-Alec/skills)（与本仓两层 PR 规格交付及分级 CI 原生对齐，详见 [与 AI 协作](https://banshan-alec.github.io/electron-react-monorepo-template/introduction/ai-collaboration) 与 [多 PR 规格交付](https://banshan-alec.github.io/electron-react-monorepo-template/ai/implement-spec)）。

## 🚀 快速开始

| 依赖    | 版本要求                         |
| :------ | :------------------------------- |
| Node.js | >= 24.0.0                        |
| pnpm    | ^12.0.0（仓库锁定 pnpm@12.15.0） |

```bash
pnpm install   # 安装工作区依赖（.npmrc 已内置 npmmirror 镜像加速）
pnpm dev       # 开发模式：Vite DevServer + Electron 双进程热重载
```

| 命令                                 | 用途                                                          |
| :----------------------------------- | :------------------------------------------------------------ |
| `pnpm dev`                           | 开发模式（Vite + Electron 热重载）                            |
| `pnpm preview`                       | 生产预览（构建三包后以生产形态启动；`pnpm start` 为等价别名） |
| `pnpm build:win` / `:mac` / `:linux` | 分平台打包安装包                                              |
| `pnpm test` / `pnpm test:e2e`        | Vitest 单元测试 / Playwright 桌面端 E2E                       |

完整命令清单见根 `package.json` 的 `scripts`。从模板派生自己的应用，要改四处：应用名与 App ID —— 根 `package.json` 的 `productName` / `appId`（解析与消费方见 `build/lib/app-identity.ts`：安装包名、快捷方式名、OTA 发布源同源）；图标 —— `build/resources/icon.{png,ico,icns}`；窗口内 logo —— `packages/renderer/src/assets/logo-compact.svg`；品牌主色与画布三档 —— `packages/renderer/src/styles/design-tokens.ts`。

## 📚 文档站

完整内容在 **[banshan-alec.github.io/electron-react-monorepo-template](https://banshan-alec.github.io/electron-react-monorepo-template/)**。按前端工程化 9 个维度划分四类叙事结构（技术解法 / 效能闭环 / 规范契约 / 入口引导），源码链接直达仓库真实文件。面向 AI 检索也做了原生适配：自动输出 `llms.txt` 目录索引（条目指向可直接抓取的 Markdown 文件）、`llms-full.txt` 全站正文与每页纯 Markdown 文件（`assets/md/<slug>.md`），页头声明标准 `<link rel="alternate" type="text/markdown">`，首页提供一键复制的 AI 参考指令。

站点源码在 `packages/docs/`（Vocs 2 纯静态构建，GitHub Pages 部署），本地预览 `pnpm docs:dev`（访问 `http://localhost:5174/electron-react-monorepo-template/`）。

## 🤝 贡献

欢迎 PR。动手前请读 [CONTRIBUTING.md](CONTRIBUTING.md)；全仓架构红线与任务路由见 [AGENTS.md](AGENTS.md)。提交信息遵循 Conventional Commits 且 subject 必须包含简体中文（commitlint + husky 自动校验）。文档与代码不一致时以代码为准，欢迎提 PR 修正。

## 📄 License

本项目以 [The Unlicense](LICENSE) 发布，奉献至公共领域：可自由用于任何商业或非商业用途。
