---

title: 多 PR 规格交付（Implement Spec）
description: 以规格分支承接多工单逐行评审、本地收口与非阻塞合并前核实，让大需求交付不再把评审与 CI 拖垮。
---

# 多 PR 规格交付（Implement Spec）

> **TL;DR**：大需求按 `spec/<slug>` 规格分支拆成多张工单 PR 逐行评审，再经单一 Draft 规格 PR 汇总交付；仓库靠分支命名机械联动 CI 分层、OCR 分流与 `@app/pr-review` 护栏，不强绑任何外部技能也能直接跑通。

如果你想了解 OpenCodeReview 的增量检查点、防死锁调参与覆盖裁决机制，直接看 [AI 评审闭环](/ai/ai-code-review)。

## 1. 为什么从原版「本地直合大 PR」演进为两层规格交付

上游 `mattpocock/skills` 原版的 `implement-spec` 采用**本地直合模式**：所有工单分支都在本地直接合并进集成分支，最后只对外开**一个汇集全部改动的大型集成 PR**。在多包 Electron 桌面端项目里，这种做法很快会在三个环节失控：**远端 AI 评审撞预算或漏审**（几十上百个文件一次塞进单次审查，极易超时且绿灯掩盖未审文件）、**重型 E2E 反复空烧 CI**（每改一行都要重跑真实 Electron 窗口回归）、**缺乏工单级 PR 溯源与在线进度视图**（无法逐工单审阅、看不到哪张单已合入、也没有独立的收口修复通道）。

为解决这些痛点，中文增强版技能集 [BanShan-Alec/skills](https://github.com/BanShan-Alec/skills)（读它可获取支持两层 PR 交付、中文自适应与自适应 2–3 路并行 `/code-review` 的 30 个增强技能及安装方式）在完整保留离线本地模式的前提下，将 PR 模式升级为 **Ticket PR → `spec/<slug>` 规格分支 → Draft Spec PR 进度看板 + Closing PR 收口**，并由本仓库的 CI 与 `@app/pr-review` 原生承接：

| 维度           | 上游原版 `mattpocock/skills`           | 增强版（`BanShan-Alec/skills` + 本仓底座）                                  |
| :------------- | :------------------------------------- | :-------------------------------------------------------------------------- |
| **工单合入**   | 所有工单分支本地直合集成分支           | 每张工单开独立 Ticket PR → `spec/<slug>`，串行 squash 合入留痕              |
| **逐行评审**   | 全部改动堆在最后 1 个巨型集成 PR 上审  | 逐行 OCR 发生在小体量 Ticket PR；Spec PR 按分支名跳过，永不重复逐行审       |
| **进度与收口** | 缺在线进度视图与独立收口修复通道       | Draft Spec PR 充当进度看板；收口修复统一经 `closing/<slug>` Closing PR      |
| **CI 与门禁**  | 面向 `main` 反复重跑全量门禁，或难分层 | Draft 跳过 CI；Ticket/Closing PR 只跑基础 4 项，Spec PR 转 Ready 补跑 `e2e` |

这套两层交付流在仓库侧带来三项直接收益：

- **分支命名即唯一角色契约**：用 `spec/<slug>` 与 `closing/<slug>` 机械区分四类 PR，不依赖人工打标签或文件数阈值，CI、OCR 与本地 CLI 共享同一套判据。
- **快慢门禁与逐行评审各归其位**：每张工单 PR 只跑轻量的四项基础门禁并接受逐行异步 OCR；汇总用的规格 PR 永不做重复逐行评审，只在面向 `main` 转 Ready 后补跑一次完整 `e2e`。
- **不等待异步评审、不留下追踪烂尾**：收口靠 `pnpm pr-review review-status` 单次查询五态决定 Ready gate；Closing PR 与单 PR 利用合入前的人工验收窗口一次性核实，未跑完或失败直接抛弃，零遗留 Issue 维护负担。

## 2. 核心机制与端到端流转

### 四类 PR 拓扑与收口流转

```mermaid
flowchart LR
  spec["1. 切规格分支 spec/&lt;slug&gt; 并推送<br/>（Spec 存 Issue，不提交快照）"] --> ticket["2. 逐工单开 Ticket PR → spec/&lt;slug&gt;<br/>首张合入后开 Draft Spec PR 看板"]
  ticket -->|"基础 4 项全绿<br/>pnpm pr-review merge"| spec
  spec --> review["3. 全部工单合入后收口<br/>本地 code-review → closing/&lt;slug&gt; 开 Closing PR"]
  review --> status["4. 单次查评审状态（不等待）<br/>pnpm pr-review review-status"]
  status -->|"Ticket PR 全满覆盖<br/>gh pr ready"| ready["5. Spec PR 转 Ready 补跑 e2e<br/>人工验收并核实已完成 Closing PR 评论"]
  ready -->|"用户显式授权<br/>pnpm pr-review merge"| main["合入 main 并同步本地分支"]
```

### 单 PR 与多 PR 规格分支选型对照

并非所有改动都需要起规格分支。建议以 [CICD.md](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/.github/CICD.md) 中的 `SIZE_OK_MAX_FILES`（15 文件，含测试与入口胶水）作拆分提示，按改动形状二选一：

| 维度           | 单 PR 模式（默认）                         | 多 PR 规格分支模式（`implement-spec`）                               |
| :------------- | :----------------------------------------- | :------------------------------------------------------------------- |
| **适用场景**   | 单一可验证改动、缺陷修复、小型重构         | 跨多包/多工单的完整特性，或需要多子代理并行推进的规格交付            |
| **分支与目标** | `<type>/<topic>` → `main`                  | `spec/<slug>`（Spec PR → `main`）+ 工单分支 / `closing/*` → `spec/*` |
| **CI 门禁**    | 非 Draft 直接跑齐 5 项必需门禁（含 `e2e`） | 工单/收口 PR 跑 4 项基础门禁；Spec PR 转 Ready 后补跑 `e2e`          |
| **异步 OCR**   | 信息性运行；合并前跑完就核实，未完即抛弃   | 逐行评审在 Ticket PR；Spec PR 跳过；Closing PR 合并 Spec PR 前核实   |

### 仓库底座如何承接各环节

即使不安装外部 `implement-spec` 技能，开发者或任意 Agent 只要遵守同一套分支命名，就能直接享用仓库内置的四层机械支撑（完整流程契约、权限红线与 `<!-- ocr-spec-rollup -->` 模板以 [CICD.md](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/.github/CICD.md) 为唯一真源）：

- **规格分支与 Draft 进度看板**：从 `main` 切出 `spec/<slug>` 并立即推送（**不向仓库提交 `spec.md` 快照**；Spec 正文存于 Issue 跟踪器，长期决策沉淀到 ADR 与契约文档）。**首个 Ticket PR 合入 `spec/<slug>` 后**，立即用 `gh pr create --draft` 打开面向 `main` 的 Spec PR；该 PR 充当唯一进度看板，且 Draft 期间由 [ci.yml](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/.github/workflows/ci.yml) 跳过全部重型 CI。
- **工单逐行推进与基础门禁合入**：每张工单开 Ticket PR 指向 `spec/<slug>`，CI 仅跑 `typecheck / lint / test / docs` 四项基础门禁，同时由 [open-code-review.yml](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/.github/workflows/open-code-review.yml) 自动增量评审。运行 `pnpm pr-review merge` 时，[workflow-engine.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/pr-review/src/core/workflow-engine.ts) 识别目标非默认分支，自动只等待四项基础门禁全绿即 squash 合入并同步本地规格分支，绝不阻塞在异步 OCR 上。
- **本地收口、单次五态与 Ready gate 隔离**：全部工单入库后在规格分支跑本地 `code-review`，确需修复的问题经 `closing/<slug>` 开 Closing PR 合入规格分支；随后执行一次 `pnpm pr-review review-status --spec-branch spec/<slug>`。[review-status.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/pr-review/src/core/review-status.ts) 中的 `summarizeReviewStatus` 按 `isClosingBranch` 将 Ticket PR 与 Closing PR 分组展示，且 `allFinishedWithFullCoverage`（Ready gate）**仅计算 Ticket PR**；同时 [review-status-query.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/pr-review/src/adapters/review-status-query.ts) 按页早停只检索未过期产物，透出单 PR 与累计 `ticketTotals` 成本指标。
- **合并 Spec PR 前非阻塞提醒**：人工验收通过并下达合并 `main` 指令后，`pnpm pr-review merge` 通过 `isSpecPr` 识别当前为 Spec PR，在交互确认前自动查询已合入 `closing/*` PR 的 OCR 状态并打印提醒——已完成评审则提示核实 PR 评论（有真问题再开新 Closing PR 修复），未跑完或失败则按约定直接抛弃，查询异常仅告警绝不阻断合并。
- **与外部 `implement-spec` 技能对接**：若在派生项目中使用 [BanShan-Alec/skills](https://github.com/BanShan-Alec/skills) 的 `implement-spec` 配合 GitHub Sub-issues / `blocked_by` 依赖编排工单，只需按需初始化自己的 Issue 跟踪与标签约定即可；技能侧的 `PR-MODE.md` 定义通用编排契约，具体到本仓则在 [CICD.md](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/.github/CICD.md) 中落地为更轻量的「合并 Spec PR 前一次性核实 Closing PR，未完/失败即抛弃、不建遗留 Issue」约定。日常命令配方直接复用仓库自带的 [SKILL.md](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/.agents/skills/pr-review/SKILL.md)。

## 3. 校验判据与避坑清单

| 避坑要点                          | 常见失效原因                                                                               | 本仓库对齐方案                                                                                       |
| :-------------------------------- | :----------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------- |
| **Spec PR 意外触发逐行 OCR**      | 规格分支未以 `spec/` 开头，或误把目标分支填成非默认分支，导致跳过判据失效。                | 严格使用 `spec/<slug>` → 默认分支；跳过逻辑只认分支名，不靠人工打标签。                              |
| **Closing PR 混入 Ready gate**    | 收口修复分支未以 `closing/` 开头，导致 `review-status` 把它当 Ticket PR 统计并卡住 Ready。 | 收口分支统一命名为 `closing/<slug>`（再次收口用 `closing/<slug>-2` 或复用），机械隔离出 Ready gate。 |
| **为了凑小 PR 按层横切**          | 把一个功能硬拆成「纯类型 PR + 纯后端 PR + 纯测试 PR」，单张 PR 无法独立验证。              | 坚持垂直切片优先（文件数含测试与胶水）；无法垂直切开的宽重构走 expand-contract 三段式。              |
| **收口时死等或轮询异步 OCR**      | 在工单或 Closing PR 上反复 sleep 等远端模型，遇上游超时直接卡死交付。                      | 用 `review-status` 单次快照判定；Ticket PR 未满覆盖保持 Draft 披露，Closing PR 未完即抛弃。          |
| **AI 擅自把 Spec PR 合入 `main`** | 把规格分支编排权限误用到主干合并，绕过人工最终验收。                                       | `implement-spec` 仅允许按编排合入 `spec/<slug>`；合入 `main` 必须有用户显式、单独的合并指令。        |

## 延伸阅读

- 想获取这套支持两层 PR 交付、中文自适应与自适应并行 `/code-review` 的增强版技能集及安装指南 → 见 [BanShan-Alec/skills](https://github.com/BanShan-Alec/skills)
- 想看 OpenCodeReview 的增量检查点、防死锁调优、`verify-run` 覆盖裁决与二次核验纪律 → 见 [AI 评审闭环](/ai/ai-code-review)
- 想看 Draft 跳过、四项基础门禁与面向 `main` 补跑 E2E 的完整工作流设计 → 见 [CI 并行门禁](/delivery/github-actions)
- 想看完整的 PR 契约、权限矩阵、核实汇总规范与发版 SOP → 见 [CICD.md](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/.github/CICD.md)
