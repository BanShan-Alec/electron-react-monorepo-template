# CI/CD、PR 交付契约与发版 SOP

> 本文是本仓库 PR 交付结构、评审归属、CI 分层门禁与发版流程的**唯一真源**（兼顾开发者与协同编程 AI Agent）。AI 侧快捷命令配方见 [.agents/skills/pr-review/SKILL.md](../.agents/skills/pr-review/SKILL.md)；`implement-spec` 的 PR 模式规则以技能自身的 `PR-MODE.md` 为准，本文负责仓库侧分支命名、命令、评审归属与 CI 适配。

---

## 🚨 0. AI 行为红线与权限边界 (Safety Guardrails)

协同编程 AI 在本仓库执行任何 Git 与 CI/CD 操作时，必须无条件遵守以下安全红线：

1. **“提 PR / 走 PR 流程”严格终止于创建 PR**：
   - 收到“提 PR”、“提交代码并建 PR”、“走 PR 流程”等指令时，AI 的任务**严格终止于成功执行 `gh pr create` 并向用户提供 PR 网页链接**。
   - 🛑 **严禁擅自将任何 PR 合入 `main`**！合并主分支属于不可逆生产环境变更，最终合并决定权完全属于人类。
2. **合并命令的授权边界**：
   - **合入 `main`（Spec PR / 单 PR）**：只有当用户在对话中发出**显式、单独的合并指令**（例如：“确认合并”、“帮我把 PR 合并了”）时，AI 才可以协助执行 `pnpm pr-review merge`。
   - **合入规格分支（`spec/<slug>`）**：在 `implement-spec` 编排流程中，Ticket PR / Closing PR 可在通过基础门禁后经 `pnpm pr-review merge` 合入规格分支；但最终 Spec PR 合入 `main` 仍必须由用户明确下达合并指令。
3. **严禁擅自发版**：
   - 严禁自主执行 `pnpm release:*` 或向远端推送 release tag。发版必须由人类明确下达指令。
4. **禁止直推主干**：
   - `main` 分支受分支保护锁定（仅允许 squash merge），禁止任何形式的 `git push origin main` 或 bypass 尝试。

---

## 1. PR 交付结构、术语与体量约束

### 1.1 交付结构与标准术语（对齐 `implement-spec`）

| 术语 / 类型                 | 分支命名         | 目标分支           | 职责与约定                                                                                                            |
| :-------------------------- | :--------------- | :----------------- | :-------------------------------------------------------------------------------------------------------------------- |
| **规格分支（Spec branch）** | `spec/<slug>`    | —                  | 承载一份 spec 的全部工单（Spec 正文存于 Issue 跟踪器，不入库）                                                        |
| **工单 PR（Ticket PR）**    | `<type>/<topic>` | 规格分支           | 单张工单合入规格分支；**逐行异步评审发生地**；标题末尾带 `（#<工单号>）`                                              |
| **规格 PR（Spec PR）**      | `spec/<slug>`    | 默认分支（`main`） | 唯一交付 PR，同时充当 **Draft 进度看板**；**永不做逐行评审**                                                          |
| **收口 PR（Closing PR）**   | `closing/<slug>` | 规格分支           | 收口修复进入规格分支的唯一非工单路径（再次收口可新开 `closing/<slug>-2` 或复用 `closing/<slug>`）；正文用 `Refs #<n>` |
| **单 PR（single PR）**      | `<type>/<topic>` | 默认分支（`main`） | 直接 `implement` 模式下的唯一 PR，不经过规格分支                                                                      |

常用配套词汇：

- **本地评审**：在本地运行的 `code-review` 检查；**异步远端评审**：由远端平台自动运行、不阻塞合入的评审（如 OpenCodeReview）。
- **基础门禁**：Ticket PR / Closing PR 合入规格分支前必须通过的检查集合（`typecheck / lint / test / docs`）。
- **必需门禁**：默认分支（`main`）保护要求的检查集合（`typecheck / lint / test / e2e / docs`）。
- **就绪工单集（frontier）**：阻塞依赖已合入规格分支、当前可以开工的工单集合。

流程要点：

- 规格分支创建后立即推送；**不向仓库提交 `spec.md` 快照**（Spec 存于 Issue 跟踪器，超长担心截断时可临时落盘到未追踪目录供子代理读取）。**首个 Ticket PR 合入 `spec/<slug>` 后**立即以 Draft 打开 Spec PR 并随工单合入更新正文清单；无须修复项时不开 Closing PR。
- 提交信息须符合 Conventional Commits 且 subject 含简体中文（真源见根目录 `commitlint.config.ts`）。

### 1.2 体量约束口径

单张 PR 建议拆分阈值 `SIZE_OK_MAX_FILES` = **`15`**（仅作拆分提示，不作硬门禁或 OCR 跳过判据）：

1. **文件数包含测试与跨包胶水文件**：把测试或入口文件剔除计数属于自欺欺人。
2. **垂直切片优先，不为凑文件数按层横切**：自检问句——_这个 PR 能用一句话说清它做的一件可验证的事吗？不能就拆。_
3. **宽重构走 expand-contract 三段**：先加新路径并委托（expand）→ 逐处迁移调用方 → 删除旧路径（contract），每段独立可合可回滚。

---

## 2. 评审归属、OCR 覆盖裁决与合并前核实

仓库集成异步远端评审 OpenCodeReview（`.github/workflows/open-code-review.yml`），**分支命名是 PR 角色与 OCR 跳过的唯一判据**（不依赖标签或文件数阈值）：

- **Ticket PR**：非 Draft 时在 `opened / reopened / ready_for_review / synchronize` 自动增量运行 OCR（`low` effort）。
- **Spec PR**（`head.ref` 匹配 `spec/*` 且 `base.ref` 等于默认分支）：按分支名自动跳过 OCR，**永不做逐行评审**，也不等待其异步评审。
- **Closing PR**（`closing/*` → `spec/*`）：只等待基础门禁，不等待其自身异步评审。利用合入规格分支与最终合并 Spec PR 之间的人工验收窗口，在**合并 Spec PR 前**做一次检查：
  - 若此时 OCR 已跑完，经代码二次核实其 PR 评论发现；确认有真实问题则提示修复（沿用新的 Closing PR 如 `closing/<slug>-2` 或复用 `closing/<slug>` 合入 `spec/<slug>`，修完后再合并 Spec PR，不递归等待新 Closing PR 的 OCR）；
  - 若此时 OCR 仍未跑完或已失败（`queued` / `in progress` / `failed` / `partial coverage`），直接抛弃，不等待、不阻塞合并 Spec PR，也不创建遗留 Issue。
- **单 PR**（非 `spec/*` → 默认分支）：本地 `code-review` 与 `main` 五项必需门禁是准入门槛；OCR 自动运行但仅作信息性评审。与 Closing PR 采用同一口径：合并前若 OCR 已跑完就核实其发现（有真问题先修），未跑完或失败直接抛弃，不创建遗留 Issue。

### 2.1 单次远端评审状态（`review-status`）与 Ready gate

收口与合并 Spec PR 前不对异步远端评审做轮询、重试或等待。用一次命令按分支名分组获取已合入 **Ticket PR**（决定 Ready gate）与 **Closing PR**（`closing/*`，不计入 Ready gate，供合并 Spec PR 前核对）的状态：

```bash
pnpm pr-review review-status --spec-branch spec/<slug> [--json]
```

每张已合入 PR 归入五种状态之一：

- `queued`：尚无匹配的远端评审 Check Run；
- `in progress`：Check Run 仍处于排队或运行中；
- `finished with full coverage`：Check Run 成功且 OCR 覆盖完整；
- `failed`：评审任务失败、取消或超时且无可判定覆盖产物；
- `partial coverage`：OCR 产物存在但覆盖不完整（`budget` / `timeout` / `provider` / `unknown`）。

- **Spec PR Ready gate**：所有已合入 Ticket PR 均为 `finished with full coverage`（或仓库未启用异步远端评审）才可 `gh pr ready <n>`（Closing PR 不计入 Ready gate）；否则保持 Draft 并在 Spec PR 正文逐条披露未完成 Ticket PR 与状态。
- **指标透出**：OCR 产物（保留 1 天）未过期时，输出每张已合入 PR 的 `metrics`（`model`、`elapsedMs`、`tokens`、`coverage`、`findingsTotal`、`findingsBySeverity`）以及 Ticket PR 累计指标 `ticketTotals`（文本模式与 `--json` 均包含；过期或缺失降级为 `—` / 省略，不报错）。
- **CI 覆盖裁决**：`verify-run` 在 CI 中零依赖裁决单次 OCR 覆盖完整性（安全 `skipped` 折叠为 `complete`，未完整覆盖时退出码非 0），是 `review-status` 判定 `partial coverage` 的产物来源，但不阻塞合入。

### 2.2 Spec PR 上的 `<!-- ocr-spec-rollup -->` 核实汇总评论

因原始 OCR 发现未经代码核实不可直接信任，不由 CI 自动向 Spec PR 转发原始 `<!-- ocr-summary -->`。由收口人或代理在 Spec PR 独立维护一条带隐藏标记 `<!-- ocr-spec-rollup -->` 的评论（原地更新，与本地 `code-review` 报告并存）：

- **触发时机**：有 Closing PR 时在合入后执行当次 `review-status` 后写入；无 Closing PR 时在单次 `review-status` 与核实后直接写入；收口时未完成的 Ticket PR 先注明状态与链接，跑完并二次核验后原地更新。
- **范围与统计**：主统计表仅统计 **Ticket PR**（若合并 Spec PR 前已核实 Closing PR，可在末尾附一句简短结论）；逐 PR 与汇总行同时列 **OCR 发现总数（`C / H / M / L`）** 与 **最终采纳数（`X / Y`，含 `已修改` / `已缓解` / `未采纳`）**，并记录当次 `review-status` 的模型、耗时、token、覆盖文件数与累计合计。
- **准入**：明细仅列经代码与规格核实为「已修改」或「核实成立/已缓解（附理由）」项，不贴未核实的原始发现。

### 2.3 第三方评审（OCR）发现的处理纪律与时间预算

OCR 发现只是**调查线索**，不是变更指令（`AI Code Review` 非必需检查）：

1. **采纳前必须给证据**：先回到真实代码调用链核实，写清 `file:line` 或可复现命令 / 单测证据；严禁直接照抄 `Suggested Change`。
2. **驳回必须给依据**：给出代码事实（`file:line`）或规格 / 契约原文，禁止自造量级（如「亚毫秒窗口不可能触发」）。
3. **禁止向子代理下发未验证结论**：给子代理的输入必须区分「已验证（附证据）」与「推断」。
4. **先看覆盖裁决，再看内容**：`verify-run` 非全覆盖时，不得据此宣布某模块没问题。
5. **不为了消警偏离规格**：评审建议与规格冲突时以规格为准。

**OCR 时间预算算术（改 workflow 配置前必看）**：
`review_task_timeout` 是单个子任务分钟数，内部预算按 effort 轮数线性缩放：`内部预算 = review_task_timeout × 轮数（low=1 / medium=2 / high=3）`。必须保证 `内部预算 < job timeout-minutes`，否则撞上限被 cancel 会导致无法写入检查点、下轮退化为全量。当前具体参数取值以 `.github/workflows/open-code-review.yml` 为准；要更严复核靠拆分小 PR（≤15 文件），不靠加轮数。

---

## 3. CI 分层门禁体系

GitHub Actions 流水线（`.github/workflows/ci.yml`）按 PR 状态与目标分支分层执行：

- **Draft PR**：跳过全部重型 CI（`typecheck / lint / test / docs / e2e`），转 Ready 后触发。
- **Ticket PR / Closing PR**（非 Draft，目标为 `spec/<slug>`）：运行四项**基础门禁**：
  - `typecheck`（TypeScript 全局类型检查）
  - `lint`（Biome 规范扫描 + `verify:prebuild` + `i18n:check`）
  - `test`（Vitest 单元测试）
  - `docs`（Vocs 文档站静态构建与死链检测）
- **Spec PR / 单 PR**（非 Draft，目标为 `main`）与 **`main` push**：运行五项**必需门禁**（以上四项 + `e2e` Playwright 真实 Electron 窗口回归测试）。
- _CodeQL_ 与 _OpenCodeReview_ 为信息性检查，不阻塞合入。

> [!NOTE]
> **严格最新合入机制**：`main` 分支保护仅允许 squash merge 且启用 `strict: true`。合入 `main` 前要求 PR 分支已同步最新 `main`，且五项必需门禁全部通过。

---

## 4. 命令契约与 AI 权限矩阵

常规 PR CRUD（创建 / 查看 / 编辑 / 评论 / 转 Ready / 关闭）统一使用原生 `gh` CLI；仓库专属的确定性校验与合入护栏由 `@app/pr-review`（`pnpm pr-review`）承担。所有子命令均支持 `--help` / `-h` 并严格校验参数。

| 命令                                                            | 作用                                                                                                         | AI 权限级别     | 触发前提                                                                      |
| :-------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------- | :-------------- | :---------------------------------------------------------------------------- |
| `pnpm lint` / `typecheck` / `test` / `docs:build`               | 本地质量、单测与文档构建自检（改 `packages/pr-review` 须额外跑 `pnpm test:pr-review`）                       | ✅ **自主允许** | 随时自检                                                                      |
| `pnpm test:e2e`                                                 | Playwright + Electron 端到端测试                                                                             | ✅ **自主允许** | 提交面向 `main` 的 PR 前验证                                                  |
| `git commit`                                                    | 规范提交代码（Conventional Commits + 中文说明）                                                              | ✅ **自主允许** | 本地自检通过后                                                                |
| `gh pr create`                                                  | 创建 Ticket PR / Spec PR / Closing PR / 单 PR（先 `git push -u origin <branch>`；参数模板见 `SKILL.md` §一） | ✅ **自主允许** | 收到用户提 PR / 走 PR 流程意图                                                |
| `gh pr status` / `view`                                         | 查看 PR、检查与冲突状态                                                                                      | ✅ **自主允许** | 随时查询状态                                                                  |
| `gh pr edit` / `comment` / `ready` / `close`                    | 更新 Spec PR 正文、评论报告、转 Ready、误建补救                                                              | ✅ **自主允许** | 收口或误建修正                                                                |
| `pnpm pr-review review-status --spec-branch <branch> [--json]`  | 单次分组列出已合入 Ticket PR（Ready gate）与 Closing PR 的异步评审状态与指标                                 | ✅ **自主允许** | 收口 / 合并 Spec PR 前检查                                                    |
| `pnpm pr-review verify-run [--run <RunID>] [--artifact <path>]` | CI 侧或本地离线裁决单次 OCR 运行是否完整覆盖                                                                 | ✅ **自主允许** | CI 或本地排查                                                                 |
| `pnpm pr-review merge [--required <name,...>] [--yes]`          | 防漏推校验、冲突预演、合并 Spec PR 前非阻塞提醒 Closing PR OCR、等待所需检查全绿后 squash 合并并同步分支     | ⛔ **主干受限** | 合入 `main` 必须用户显式指令；`implement-spec` 编排合入 `spec/<slug>` 见 §0.2 |
| `pnpm release:*`                                                | 版本升级与打 tag                                                                                             | ⛔ **严格受限** | **必须有用户显式下达的发版指令**                                              |

`pnpm pr-review merge` 的所需检查解析顺序：显式 `--required` > 目标分支为默认分支时读取保护（不可读则回退五项 `typecheck / lint / test / e2e / docs`）> 目标为规格分支时的基础门禁四项（`typecheck / lint / test / docs`）；要求所有所需检查均已上报且严格为 `SUCCESS`。

---

## 5. 发版 SOP（changelogen + tag 驱动）

发版命令与版本推导规则以根 `package.json` scripts 与 `changelog.config.ts` 为准。流程：

1. 从 `main` 切 `chore/release-vX.Y.Z` 分支；确认 lint / typecheck 为 0 错误后运行 Release 命令（如 `pnpm release:minor`，生成版本号与 CHANGELOG 提交）；
2. `git push -u origin chore/release-vX.Y.Z && gh pr create --base main --head chore/release-vX.Y.Z --title "<标题>" --body-file <path>` 开 PR；**删除分支上的本地 tag**（`git tag -d vX.Y.Z`，squash 合并会改变提交 SHA，旧 tag 作废）；
3. PR 合并后在 `main` 上重新打 tag 并推送：

   ```bash
   git pull && git tag vX.Y.Z && git push origin vX.Y.Z
   ```

4. Actions 监听 tag 推送（`.github/workflows/release.yml`），构建三平台原生安装包并发布 GitHub Release（标题 = productName + tag；正文首行 CHANGELOG 导航，其余由 GitHub 按本版合并的 PR 自动生成）。
