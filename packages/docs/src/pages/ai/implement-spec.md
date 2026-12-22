---

title: 多 PR 规格交付（Implement-spec）
description: 以规格分支承接多工单逐行评审、本地收口与非阻塞合并前核实，让大需求交付不再把评审与 CI 拖垮。
---

# 多 PR 规格交付（Implement-spec）

> **TL;DR**：大需求按 `spec/<slug>` 规格分支拆成多张工单 PR 逐行评审，再经单一 Draft 规格 PR 汇总交付；仓库靠分支命名机械联动 CI 分层、OCR 分流与 `@app/pr-review` 护栏，不强绑任何外部技能也能直接跑通。

如果你想了解 OpenCodeReview 的增量检查点、防死锁调参与覆盖裁决机制，直接看 [AI 评审闭环](/ai/review-loop)。

## 1. 为什么大需求不能靠一张巨型 PR 硬扛

一个涉及跨进程契约、主进程服务、渲染层界面与端到端测试的完整特性，如果全塞进一张直接指向 `main` 的大 PR，很快会在三个环节同时失控：**远端 AI 评审超时或漏审**（文件数一多就撞时间预算，漏审文件被绿灯掩盖）、**重型 E2E 反复空烧 CI**（每改一行样式都要重跑真实 Electron 窗口回归）、**人工审阅失去粒度**（上百个文件的 diff 无法按工单追踪进度与回滚）。

本仓库在分支命名、CI 工作流与 `@app/pr-review` 工具链三层原生承接新版 `implement-spec` 规格交付流，带来三项核心收益：

- **分支命名即唯一角色契约**：用 `spec/<slug>` 与 `closing/<slug>` 机械区分四类 PR，不依赖人工打标签或文件数阈值，CI、OCR 与本地 CLI 共享同一套判据。
- **快慢门禁与逐行评审各归其位**：每张工单 PR 只跑轻量的四项基础门禁并接受逐行异步 OCR；汇总用的规格 PR 永不做重复逐行评审，只在面向 `main` 转 Ready 后补跑一次完整 `e2e`。
- **不等待异步评审、不留下追踪烂尾**：收口靠 `pnpm pr-review review-status` 单次查询五态决定 Ready gate；Closing PR 与单 PR 利用合入前的人工验收窗口一次性核实，未跑完或失败直接抛弃，零遗留 Issue 维护负担。

## 2. 核心机制与端到端流转

### 四类 PR 拓扑与收口流转

```mermaid
flowchart LR
  spec["1. 切规格分支 spec/&lt;slug&gt;<br/>首个提交放规格快照并开 Draft Spec PR"] --> ticket["2. 逐工单开 Ticket PR → spec/&lt;slug&gt;<br/>跑基础 4 项 CI + 自动增量 OCR"]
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

- **规格分支与 Draft 进度看板**：从 `main` 切出 `spec/<slug>` 并推首个提交（如 `.agents/specs/<slug>/spec.md` 快照）后，立即用 `gh pr create --draft` 打开面向 `main` 的 Spec PR；该 PR 充当唯一进度看板，且 Draft 期间由 [ci.yml](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/.github/workflows/ci.yml) 跳过全部重型 CI。
- **工单逐行推进与基础门禁合入**：每张工单开 Ticket PR 指向 `spec/<slug>`，CI 仅跑 `typecheck / lint / test / docs` 四项基础门禁，同时由 [open-code-review.yml](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/.github/workflows/open-code-review.yml) 自动增量评审。运行 `pnpm pr-review merge` 时，[workflow-engine.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/pr-review/src/core/workflow-engine.ts) 识别目标非默认分支，自动只等待四项基础门禁全绿即 squash 合入并同步本地规格分支，绝不阻塞在异步 OCR 上。
- **本地收口、单次五态与 Ready gate 隔离**：全部工单入库后在规格分支跑本地 `code-review`，确需修复的问题经 `closing/<slug>` 开 Closing PR 合入规格分支；随后执行一次 `pnpm pr-review review-status --spec-branch spec/<slug>`。[review-status.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/pr-review/src/core/review-status.ts) 中的 `summarizeReviewStatus` 按 `isClosingBranch` 将 Ticket PR 与 Closing PR 分组展示，且 `allFinishedWithFullCoverage`（Ready gate）**仅计算 Ticket PR**；同时 [review-status-query.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/pr-review/src/adapters/review-status-query.ts) 按页早停只检索未过期产物，透出单 PR 与累计 `ticketTotals` 成本指标。
- **合并 Spec PR 前非阻塞提醒**：人工验收通过并下达合并 `main` 指令后，`pnpm pr-review merge` 通过 `isSpecPr` 识别当前为 Spec PR，在交互确认前自动查询已合入 `closing/*` PR 的 OCR 状态并打印提醒——已完成评审则提示核实 PR 评论（有真问题再开新 Closing PR 修复），未跑完或失败则按约定直接抛弃，查询异常仅告警绝不阻断合并。
- **与外部 `implement-spec` 技能对接**：若在派生项目中使用 `implement-spec` 配合 GitHub Sub-issues / `blocked_by` 依赖编排工单，只需按需初始化自己的 Issue 跟踪与标签约定即可；日常命令配方直接复用仓库自带的 [SKILL.md](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/.agents/skills/pr-review/SKILL.md)。

## 3. 校验判据与避坑清单

| 避坑要点                          | 常见失效原因                                                                               | 本仓库对齐方案                                                                                       |
| :-------------------------------- | :----------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------- |
| **Spec PR 意外触发逐行 OCR**      | 规格分支未以 `spec/` 开头，或误把目标分支填成非默认分支，导致跳过判据失效。                | 严格使用 `spec/<slug>` → 默认分支；跳过逻辑只认分支名，不靠人工打标签。                              |
| **Closing PR 混入 Ready gate**    | 收口修复分支未以 `closing/` 开头，导致 `review-status` 把它当 Ticket PR 统计并卡住 Ready。 | 收口分支统一命名为 `closing/<slug>`（再次收口用 `closing/<slug>-2` 或复用），机械隔离出 Ready gate。 |
| **为了凑小 PR 按层横切**          | 把一个功能硬拆成「纯类型 PR + 纯后端 PR + 纯测试 PR」，单张 PR 无法独立验证。              | 坚持垂直切片优先（文件数含测试与胶水）；无法垂直切开的宽重构走 expand-contract 三段式。              |
| **收口时死等或轮询异步 OCR**      | 在工单或 Closing PR 上反复 sleep 等远端模型，遇上游超时直接卡死交付。                      | 用 `review-status` 单次快照判定；Ticket PR 未满覆盖保持 Draft 披露，Closing PR 未完即抛弃。          |
| **AI 擅自把 Spec PR 合入 `main`** | 把规格分支编排权限误用到主干合并，绕过人工最终验收。                                       | `implement-spec` 仅允许按编排合入 `spec/<slug>`；合入 `main` 必须有用户显式、单独的合并指令。        |

## 延伸阅读

- 想看 OpenCodeReview 的增量检查点、防死锁调优、`verify-run` 覆盖裁决与二次核验纪律 → 见 [AI 评审闭环](/ai/review-loop)
- 想看 Draft 跳过、四项基础门禁与面向 `main` 补跑 E2E 的完整工作流设计 → 见 [CI 并行门禁](/delivery/ci-gates)
- 想看完整的 PR 契约、权限矩阵、核实汇总规范与发版 SOP → 见 [CICD.md](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/.github/CICD.md)
