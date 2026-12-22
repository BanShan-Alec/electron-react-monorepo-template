# @app/pr-review

> OpenCodeReview (OCR) 覆盖裁决与安全合入护栏工具（零运行时依赖）。

常规 PR CRUD（创建 / 查看 / 编辑 / 评论 / 转 Ready / 关闭）直接使用原生 `gh` CLI；仓库侧流程契约见 [docs/contracts/pr-workflow.md](../../docs/contracts/pr-workflow.md)，命令配方见 [.agents/skills/pr-review/SKILL.md](../../.agents/skills/pr-review/SKILL.md)。

**环境前置**：本地使用 `merge` 与 `review-status` 需预装系统级 `gh`（GitHub CLI）并完成 `gh auth login`（`verify-run --artifact` 在 CI 中零依赖运行，不依赖 `gh`）。

## 命令速查

在项目根目录通过 `pnpm pr-review <command>` 调用（均支持 `--help` / `-h`）：

| 命令                                                            | 说明                                                                                        |
| :-------------------------------------------------------------- | :------------------------------------------------------------------------------------------ |
| `pnpm pr-review merge [--required <name,...>] [--yes]`          | 冲突预演、合并 Spec PR 前提醒 Closing PR OCR 状态、等待检查后 squash 合并并同步本地目标分支 |
| `pnpm pr-review review-status --spec-branch <branch> [--json]`  | 单次分组列出规格分支下已合入 Ticket PR（Ready gate）与 Closing PR 的异步评审状态            |
| `pnpm pr-review verify-run [--run <RunID>] [--artifact <path>]` | CI 侧裁决单次 OCR 运行是否完整覆盖                                                          |

## 架构要点

- `merge` 合并前先拦截本地未推送提交、预演与目标分支的合并冲突，并要求全部所需检查均已上报且严格为 `SUCCESS`：目标为规格分支时默认等待基础门禁 `typecheck / lint / test / docs`（不等待异步 `AI Code Review`）；目标为默认分支时读取分支保护五项必需门禁（`typecheck / lint / test / e2e / docs`）；合并 Spec PR（`spec/*` → 默认分支）前自动打印已合入 Closing PR 的异步 OCR 状态非阻塞提醒。
- `review-status` 按 `closing/*` 分支名分组展示 Ticket PR 与 Closing PR，将每张 PR 归入五态：`queued`、`in progress`、`finished with full coverage`、`failed`、`partial coverage`；Closing PR 不计入 Ready gate。
- Closing PR（`closing/*`）与单 PR 均采用「合并前跑完就核实，未跑完或失败直接抛弃」策略，不创建遗留 Issue（见 [pr-workflow.md](../../docs/contracts/pr-workflow.md) §2）。
- `verify-run` 在 GitHub Actions 中以 `npx --yes tsx packages/pr-review/src/cli.ts verify-run --artifact ... --run ...` 零依赖直接运行（含安全 `skipped` 折叠）。
- 分支命名是 PR 角色与 OCR 跳过的唯一判据；`SIZE_OK_MAX_FILES`（15）只作拆分提示，真源见 [docs/contracts/pr-workflow.md](../../docs/contracts/pr-workflow.md)。
