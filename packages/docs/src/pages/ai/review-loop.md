---

title: AI 评审闭环（Open-code-review）
description: 解释 PR 分层评审归属、OpenCodeReview 覆盖裁决与防死锁调优，配合原生 gh CLI 与 pr-review 安全护栏形成可靠交付闭环。
---

# AI 评审闭环（Open-code-review）

> **TL;DR**：通过 GitHub Actions 集成 `open-code-review` 实现「Spec PR 分支名跳过 + 每次 push 增量审查 + `verify-run` 覆盖裁决 + 低优分流减噪」；标准 PR CRUD 回归原生 `gh` CLI，确定性合入护栏与单次状态查询统一收敛在 `pnpm pr-review <merge|review-status|verify-run>`。

## 1. 为什么要做评审分层与覆盖裁决

在多 PR 规格交付（`implement-spec`）或日常单 PR 开发中，如果不区分 PR 角色、不对 OCR 覆盖度做机械裁决、或把未验证的 AI 评论当指令直接执行，会遇到三类典型失效：

- **重复评审与预算死锁**：把整份规格汇总 PR（Spec PR）再逐行审一遍既浪费额度又重复报噪音；而 `max_tokens_budget` 设得过紧会导致部分文件未审（`partial`）且无法写入增量检查点，使下一轮被迫回退为全量扫描。
- **「绿灯掩盖部分覆盖」**：上游审查工具在预算耗尽或部分超时后仍可能返回退出码 `0`，如果不结合 `manifest.coverage` 裁决，维护者会把「只审了一小半文件」误当作全量背书。
- **评论刷屏与盲从误报**：低优建议塞满行内讨论会淹没真正的高中危缺陷；同时 OCR 结论默认不可信，必须回到真实代码调用链二次核验后才可采纳。

## 2. 核心机制

### PR 分层与合入护栏链路

```mermaid
flowchart LR
  pr["git push + gh pr create<br/>(Ticket / Closing / Spec / 单 PR)"] --> guard["Actions 同源校验与角色分流<br/>Spec PR 按 spec/* 分支名跳过"]
  guard --> ocr["OpenCodeReview 增量审查<br/>synchronize + sticky_summary + route low"]
  ocr --> verdict["verify-run 覆盖裁决<br/>非全覆盖显式标红并留档 1 天"]
  verdict --> check["单次只读核对（不等待）<br/>pnpm pr-review review-status"]
  check -->|"二次核实评论发现 + 必需门禁全绿"| merge["安全 Squash 合并<br/>pnpm pr-review merge"]
```

- **角色归属（唯一判据看分支名）**：
  - **Ticket PR**（工单分支 → `spec/<slug>`）：逐行 OCR 发生地；采用 `low` effort 增量运行。
  - **Spec PR**（`spec/<slug>` → `main`）：Draft 进度看板与唯一交付 PR，按分支名自动跳过 OCR，永不做逐行评审。
  - **Closing PR**（`closing/<slug>` → `spec/<slug>`）与 **单 PR**（普通特性分支 → `main`）：不阻塞合入；在合并前做一次检查——若 OCR 已跑完则二次核实 PR 评论发现（有真问题先修），未跑完或失败直接抛弃。

### 工作流安全边界与核心治理参数

工作流定义在 [.github/workflows/open-code-review.yml](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/.github/workflows/open-code-review.yml)，在 `opened / reopened / ready_for_review / synchronize` 自动触发非 Draft PR 的增量审查，同时支持协作者在 open PR 评论 `/review` 或 `/ocr` 手动补跑。关于 `pull_request` / `issue_comment` 在权限与 Secrets 上的安全边界，可查阅 [GitHub Actions 事件触发文档](https://docs.github.com/en/actions/writing-workflows/choosing-when-your-workflow-runs/events-that-trigger-workflows#pull_request)（读它能确认为何 Fork PR 无法访问仓库密钥以及 `permissions` 最小授权原则）。

→ 源码：[.github/workflows/open-code-review.yml](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/.github/workflows/open-code-review.yml)（节选）

```yaml
on:
  pull_request:
    types: [opened, reopened, ready_for_review, synchronize]
  issue_comment:
    types: [created]

jobs:
  review:
    timeout-minutes: 90
    env:
      LLM_USE_ANTHROPIC: "false"
```

在 `alibaba/open-code-review@main` 与后续裁决步骤中，关键策略围绕防死锁、减噪与覆盖自证设置：

- **分支名跳过与背景注入**：`Resolve PR Info` 在 `head.ref.startsWith('spec/') && base.ref === defaultBranch` 时跳过评审；其余 PR 将标题注入 `background` 参数减少意图误判。
- **增量审查与防死锁护栏**：`checkpoint_range: "true"` + `incremental: "true"` 配合 `synchronize` 推进检查点；`review_concurrency: "2"`、`effort: "low"`（1 轮复核）、`review_task_timeout: "30"`（远小于 job `90min` 上限）与 `max_tokens_budget: "20000000"` 防止预算截断导致检查点无法写入。
- **低优分流与线程自净**：`sticky_summary: "true"` 原地更新置顶看板，`route_severity_below: "medium"` 让 `low` 仅进汇总不刷屏行内评论，`resolve_outdated: "true"` 在修复后自动关闭旧线程。
- **零依赖覆盖裁决**：审查后以 `npx --yes tsx packages/pr-review/src/cli.ts verify-run --artifact ... --run ...` 校验 `manifest.coverage`（安全 `skipped` 折叠为 `complete`，其余非全覆盖均使步骤显式失败），并将产物保留 1 天供 `review-status` 读取耗时、token 与分级发现统计。

### 本地工具分工（原生 `gh` + `@app/pr-review`）

标准 PR CRUD（`create / status / view / edit / comment / ready / close`）直接使用原生 `gh` CLI；`@app/pr-review` 保持零运行时依赖，只承担三项确定性护栏：

- **`pnpm pr-review merge [--required <name,...>] [--yes]`**：防漏推校验（拦截未 `git push` 的本地提交）、`git merge-tree` 冲突预演、合并 Spec PR 前自动非阻塞提醒已合入 Closing PR 的异步 OCR 状态、严格等待所有所需检查上报且为 `SUCCESS` 后 squash 合并并自动同步多 worktree 下的本地目标分支。
- **`pnpm pr-review review-status --spec-branch spec/<slug> [--json]`**：单次分组列出已合入 Ticket PR（决定 Spec PR Ready gate）与 Closing PR（不计入 Ready gate）的五态评审状态及耗时 / token / 分级发现指标，不轮询、不等待。
- **`pnpm pr-review verify-run [--run <RunID>] [--artifact <path>]`**：CI 侧或本地单次覆盖裁决。

完整命令配方、核实汇总规范及 AI 红线见 [pr-workflow.md](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/docs/contracts/pr-workflow.md)、[SKILL.md](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/.agents/skills/pr-review/SKILL.md) 与 [CICD.md](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/.github/CICD.md)。

## 3. 避坑注意事项与失败排查

| 故障症状 / 避坑要点             | 原因分析                                                                                                    | 仓库对齐方案与排查手段                                                                                |
| :------------------------------ | :---------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------- |
| **工作流报 HTTP 403 权限不足**  | 未声明写权限时，`resolve_outdated` 或发表行内评论会被 `GITHUB_TOKEN` 拒绝。                                 | 在工作流顶部显式授予 `permissions: contents: write`、`pull-requests: write` 与 `issues: write`。      |
| **Actions 跑出红叉或缺少密钥**  | 仓库未配置 `OCR_LLM_URL` / `OCR_LLM_TOKEN` / `OCR_LLM_MODEL`，或外部 Fork PR 无密钥。                       | 通过 `if` 跳过 Fork PR；未启用 AI 评审时删该 workflow 文件，且 `AI Code Review` 始终保持非 required。 |
| **API 报 400 协议不匹配**       | `LLM_USE_ANTHROPIC` 与所用 provider 协议不符（OpenAI `/v1/chat/completions` vs Anthropic `/v1/messages`）。 | 在工作流 job 级 `env.LLM_USE_ANTHROPIC` 单一开关切换，归一化脚本自动补全或剥离 `/v1`。                |
| **Verify Review Coverage 变红** | 本轮触发了超时、限流或部分文件未审（`partial coverage`），`verify-run` 拒绝伪绿灯。                         | 查看 job summary 中的未覆盖原因与指标；`AI Code Review` 非必需门禁，不阻塞合入，按需 `/review` 补跑。 |
| **`pr-review merge` 被拒绝**    | 本地存在未推送提交、分支落后于 `main`（`strict: true`），或必需门禁尚未全部上报为 `SUCCESS`。               | 先 `git push` 或同步 `origin/main` 并推送，等必需门禁全部通过后再执行合并。                           |

## 延伸阅读

- 想看 PR 分层门禁与五项并发检查详情 → 见 [CI 并行门禁](/delivery/ci-gates)
- 想看提交信息中文校验与自动生成更新日志的格式规范 → 见 [提交信息规范](/engineering/commit-convention)
- 想看本地 PR 命令配方与二次核验纪律 → 见 [pr-review SKILL.md](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/.agents/skills/pr-review/SKILL.md)
