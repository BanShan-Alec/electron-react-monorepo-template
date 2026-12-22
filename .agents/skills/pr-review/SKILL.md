---

name: pr-review
description: 当用户要求创建/编辑/查看/合并 PR、处理 OCR 或远端评审发现、收口规格分支（implement-spec）、排查 CI 门禁或执行发版时，必须先读取本技能与 `.github/CICD.md`。标准 PR CRUD 使用原生 `gh` CLI，合入护栏（`merge`）、单次异步评审状态（`review-status`）与覆盖裁决（`verify-run`）使用 `pnpm pr-review`；处理 OCR 发现前必须先经真实代码二次核验，且严禁未经显式授权执行合并或发版。
---

# PR Review 工作流操作指南

> 完整的 PR 分层契约、术语定义、CI 门禁、时间预算与发版 SOP 以唯一真源 [.github/CICD.md](../../../.github/CICD.md) 为准。本文件仅承载面向 AI 代理的命令速查与操作配方。

## 一、命令速查

### 标准 PR 操作（原生 `gh` CLI）

| 意图            | 命令                                                                                          | 说明                                                      |
| :-------------- | :-------------------------------------------------------------------------------------------- | :-------------------------------------------------------- |
| 创建 Ticket PR  | `gh pr create --base spec/<slug> --head <branch> --title "<标题>（#<n>）" --body-file <path>` | 推送工单分支后创建；目标为规格分支，标题末尾带 `（#<n>）` |
| 创建 Spec PR    | `gh pr create --base main --head spec/<slug> --draft --title "<标题>" --body-file <path>`     | 从规格分支指向默认分支，作为 Draft 进度看板               |
| 创建 Closing PR | `gh pr create --base spec/<slug> --head closing/<slug> --title "<标题>" --body-file <path>`   | 收口修复分支指向规格分支；正文使用 `Refs #<n>`            |
| 创建单 PR       | `gh pr create --base main --head <branch> --title "<标题>" --body-file <path>`                | 普通分支直提默认分支                                      |
| 查看状态        | `gh pr status` / `gh pr view [<n>]`                                                           | 查看 PR、检查与冲突状态                                   |
| 更新 PR 正文    | `gh pr edit <n> --body-file <path>`                                                           | Spec PR 进度更新或收口重写正文                            |
| 评论 PR         | `gh pr comment <n> --body-file <path>`                                                        | 发布 `code-review` 报告或 `<!-- ocr-spec-rollup -->`      |
| 手动触发 OCR    | `gh pr comment <n> --body "/review"`                                                          | 仅在确需手动补跑时使用                                    |
| 转 Ready        | `gh pr ready <n>`                                                                             | 仅在 Ready gate 满足时执行                                |
| 误建补救        | `gh pr edit <n> --base <branch>` / `gh pr close <n>`                                          | 修正误填目标分支，或关闭误建 / 作废的 PR                  |

### 仓库专属护栏（`pnpm pr-review`）

| 意图         | 命令                                                            | 说明                                                                                           |
| :----------- | :-------------------------------------------------------------- | :--------------------------------------------------------------------------------------------- |
| 合并 PR      | `pnpm pr-review merge [--required <name,...>] [--yes]`          | 防漏推与冲突预演、合并 Spec PR 前提醒 Closing PR OCR、等待所需检查全绿后 squash 合并并同步分支 |
| 单次评审状态 | `pnpm pr-review review-status --spec-branch <branch> [--json]`  | 分组列出已合入 Ticket PR（Ready gate）与 Closing PR 状态及 OCR 指标，不等待                    |
| OCR 覆盖裁决 | `pnpm pr-review verify-run [--run <RunID>] [--artifact <path>]` | CI 内或本地离线裁决单次 OCR 覆盖完整性                                                         |

## 二、标准执行配方（对齐 `implement-spec`）

1. **创建 PR（AI 终止点 🛑）**：推送分支后按上表调用 `gh pr create`；“提 PR”任务止步于汇报 PR 链接，**严禁擅自合并**。
2. **合入 Ticket PR / Closing PR**（仅获显式授权或按 `implement-spec` 编排合入规格分支时）：
   - 运行 `pnpm pr-review merge`（目标为规格分支时自动只等待基础门禁，不等待异步 OCR）；
   - 合并后用 `gh pr edit <spec-pr> --body-file <path>` 更新 Spec PR 进度看板。
3. **收口与 `review-status`**：
   - 全部工单合入规格分支后，本地运行 `code-review` 并评论到 Spec PR；已验证问题由单个修复子代理经 `closing/<slug>` 开 Closing PR 合入规格分支；
   - 运行一次 `pnpm pr-review review-status --spec-branch spec/<slug>`（**绝不轮询、绝不等待**）；
   - 按 [.github/CICD.md](../../../.github/CICD.md) §2.2 在 Spec PR 维护独立的 `<!-- ocr-spec-rollup -->` 核实汇总评论；
   - 仅当所有已合入 Ticket PR 均为 `finished with full coverage`（Closing PR 不计入）时执行 `gh pr ready <spec-pr>`，否则保持 Draft 并披露未完成项。
4. **合并 Spec PR 前检查 Closing PR**（获用户明确合并指令后）：
   - 运行一次 `pnpm pr-review review-status --spec-branch spec/<slug>`（执行 `pnpm pr-review merge` 合并 Spec PR 时也会自动打印非阻塞提醒）；
   - 若 Closing PR 的 OCR 为 `queued` / `in progress` / `failed` / `partial coverage`，**直接抛弃**，不阻塞合并；
   - 若已完成评审，读取其评论（`gh pr view <n> --comments`）按下方核验纪律二次核实；有真实问题则提示修复（新开 `closing/<slug>-2` 或复用 `closing/<slug>` 合入 `spec/<slug>`，修完不再递归等待新 Closing PR 的 OCR），无真实问题即执行 `pnpm pr-review merge`。
5. **合并单 PR 前检查自身异步 OCR**：
   - 用 `gh pr view <n> --comments` 查看自身异步 OCR 状态；
   - 若已完成评审，经代码二次核实发现，有真实问题则在当前分支修复推送后再合并；
   - 若未跑完或失败，**直接抛弃**，不等待、不阻塞合并。

## 三、核验与合并安全纪律

- **OCR 发现默认不可信**：严禁直接照抄 `Suggested Change`；采纳或驳回都必须回到真实代码调用链给出 `file:line`、可复现实验或规格原文证据（细则见 [.github/CICD.md](../../../.github/CICD.md) §2.3）。
- **Spec PR 永不做逐行评审**：不要为 `spec/*` → 默认分支的 PR 补跑或等待 OCR。
- **合并 `main` 不可逆**：只有用户明确下达合并指令时才能执行 `pnpm pr-review merge`；切勿把 `AI Code Review` 当必需门禁。
