---

title: 什么是解决方案合集（Introduction）
description: 本站不是零散的 Electron 踩坑笔记，而是按前端工程化 9 大维度组织的源码级解法合集，所有方案均受本地与 CI 门禁验证。
---

# 什么是解决方案合集（Introduction）

> **TL;DR**：本站是 `electron-react-monorepo-template` 的工程化解法合集——不是零散的踩坑笔记，而是按**前端工程化 9 大维度**组织的完整单仓实现，每个解法都附真实源码直链并经发版门禁验证。

## 1. 为什么这套解法合集按前端工程化 9 维度组织

多数 Electron 脚手架只解决「能打包跑起来」，真正进入业务迭代后失控的往往是工程化问题。经典 Web 前端工程化聚焦**规范化、模块化、组件化、自动化**四支柱，但桌面端还多出了主进程常驻、跨进程安全隔离、多平台安装包交付与 AI 编码治理，因此这本解法合集直接按 **9 大前端工程化维度** 归档所有方案：

```mermaid
flowchart LR
  subgraph S1["基座与协同"]
    E["工程化基座"]
    AI["AI 协同"]
  end
  subgraph S2["开发与架构"]
    DX["开发体验"]
    ARCH["架构组织"]
    UI["界面与交互"]
  end
  subgraph S3["运行与安全"]
    MAIN["主进程运行时"]
    SEC["安全与性能"]
  end
  subgraph S4["质量与交付"]
    TEST["测试矩阵"]
    DEL["交付门禁"]
  end
  S1 --> S2 --> S3 --> S4
```

| 本仓维度     | 经典工程化映射 / 扩展 | 解决的核心工程问题                                              | 代表入口                                             |
| :----------- | :-------------------- | :-------------------------------------------------------------- | :--------------------------------------------------- |
| 工程化基座   | 经典·规范化           | Monorepo 依赖边界、TS 继承、Biome 红线、提交与环境变量规范      | [依赖管理](/engineering/dependency-management)       |
| AI 协同      | **AI 时代新增**       | 分层 `AGENTS.md` 路由、全栈四步 SOP、自动化 Review 闭环         | [全栈端到端功能开发](/ai/fullstack-sop)              |
| 开发体验     | 经典·自动化（开发态） | 三路热重载编排、端口与单实例预检、CDP 与 IPC 调试面板、配置速查 | [IPC 调试面板](/dx/ipc-devtools)                     |
| 架构组织     | 经典·模块化           | MPA 多窗口入口、垂直功能域、分层架构、模块生命周期与 IPC 治理   | [IPC 通信与通道治理](/architecture/ipc-architecture) |
| 界面与交互   | 经典·组件化           | 设计令牌、跨进程主题链路、i18n、WCO 原生窗口与首屏体验          | [主题链路](/ui/theme-pipeline)                       |
| 主进程运行时 | **桌面端特有扩展**    | W3C 全链路追踪、分文件日志、崩溃上报、托盘常驻与配置自愈        | [配置持久化](/main/config-persistence)               |
| 安全与性能   | **桌面端特有扩展**    | 沙箱四件套、CSP、路径稳健性、ASAR 体积门禁与 Zod IPC 契约       | [类型安全的 IPC 契约](/security/ipc-contract)        |
| 测试矩阵     | 经典·自动化（质量）   | Vitest 单测、主进程无窗口单测、Playwright 真实窗口 E2E 与冒烟   | [端到端测试](/testing/e2e-electron)                  |
| 交付门禁     | 经典·自动化（交付）   | TS 打包配置与熔丝、SourceMap 隔离、CI 并行门禁、自动更新与发版  | [应用打包](/delivery/packaging)                      |

## 2. 工程化的硬判据：四道可复现机器门禁

为避免工程实践只在开发态可用、进入真实打包后暴露路径或沙箱故障，本仓库全部 9 个维度均接受以下门禁校验，并可直接在本地复现：

- **日常静态与单测门禁**：运行 `pnpm typecheck && pnpm lint && pnpm test && pnpm verify:prebuild` 校验全仓类型、Biome 规则、单元测试及预构建检查（源码见 [scripts/verify-prebuild.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/scripts/verify-prebuild.ts)）。
- **打包产物冒烟与 ASAR 体积校验**：运行 `pnpm build:unpack && pnpm verify:postbuild` 检查 `app.asar` 总体积（默认阈值 `MAX_ASAR_SIZE_MB = 10`）与 `app-update.yml` 完整性，并启动解包二进制等待首屏就绪标记（源码见 [scripts/verify-postbuild.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/scripts/verify-postbuild.ts)）。
- **端到端真实窗口回归**：通过 Playwright 的 `electron.launch` 拉起**真实 Electron 窗口**执行断言，而非无头网页模拟；运行 `pnpm test:e2e:build` 可在本地复现（辅助封装见 [e2e/helpers/electron.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/e2e/helpers/electron.ts)）。
- **三平台物理打包与持续集成**：GitHub Actions 在 Windows / macOS / Linux 矩阵构建 NSIS / DMG / DEB 产物（见 [release.yml](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/.github/workflows/release.yml)），PR 按角色分层运行并发检查（合入 `main` 须通过五项 Required Checks，见 [ci.yml](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/.github/workflows/ci.yml)）。

## 3. 源码同源、AI 协同与阅读起点

本站内容与 [electron-react-monorepo-template](https://github.com/BanShan-Alec/electron-react-monorepo-template) 仓库源码同源维护，阅读与协作时遵循以下约定：

- **源码真源绑定**：文档中的核心机制片段均来自仓库真实实现并附 GitHub 直链；若遇到文档与代码差异，以当前仓库源码与各包 `AGENTS.md` 为准。
- **一页一层原则**：每页只覆盖 9 大维度中的一个技术切面，不跨层堆砌细节，相邻主题统一通过文末延伸阅读跳转。
- **大模型纯文本索引**：构建产物自动输出 `llms.txt`（目录索引）与 `llms-full.txt`（全站正文拼接），供 AI 编程助手直接按需检索；协作流程见 [与 AI 协作（Agent-ready）](/introduction/ai-collaboration)。

按你的当前目标选择下一步入口：

- 本地把仓库跑起来 → [快速上手（Getting Started）](/introduction/getting-started)
- 基于模板初始化自有项目 → [使用此模板（Use-this-template）](/introduction/use-this-template)
- 查某个配置项该改哪一层 → [配置项归属（Configuration-map）](/dx/configuration-map)
- 让 AI 按仓库规则协作开发 → [与 AI 协作（Agent-ready）](/introduction/ai-collaboration)
