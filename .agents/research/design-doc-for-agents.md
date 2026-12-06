# 调研：面向 Agent 的设计规范文档（design.md / AGENTS.md）怎么写

> 调研问题：「成熟项目怎么写给 Agent 看的设计/规范文档？规则多、约束多是否反而损害执行？」
> 结论来源以一手材料为主（官方工程博客、官方文档、规范、benchmark 论文），二手转述单独标注。
> 调研日期：2026-11（仓库当前时点）。适用于本仓 `packages/renderer/docs/DESIGN.md` 的改造决策。

---

## 0. 结论先行

1. **主流形态是「短主文件当索引 + 参考文件按需加载」**（progressive disclosure），主文件负责「什么时候读哪个文件」，不负责穷举规则。
2. **长度有可用的经验值**：AGENTS.md 类常驻文件 **100–150 行**表现最好；Addy Osmani 给的是 ≤150 行，「比 README 还长就是太长」；Ona 给 ≤300 行上限、**60 行理想**；Claude Code 的记忆指引建议 **<200 行**。
3. **约束数量与执行率成反比**，有量化证据：FollowBench 显示约束数增加时所有模型满足率显著下降，GPT-4/GPT-3.5 平均「连续满足约 3 条约束」。
4. **判定一条规则该不该写**，官方给的标准只有一句：_Agent 读代码能不能自己发现？能，就别写。_
5. **确定性要求交给机制**（hook / lint / typecheck / 类型），不要写成文字祈使句。
6. **设计系统侧的分工**：值进 token（DTCG 规范，2025.10 首个稳定版），文档只承载「意图、何时用哪个、为什么」；能自动从代码生成的别手写。
7. **契约优先于描述**：类型枚举 + token 命名承担强制力，文档补意图。`blue-600` 不是契约，`color-action-primary` 才是。

---

## 1. 三份一手材料的长度建议

| 来源                                                | 建议长度                 | 依据原文                                                                                                                                                                                                                                                 |
| --------------------------------------------------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude Code 官方 best practices                     | **< 200 行**             | _"The memory guide recommends staying under 200."_ 并称 `/doctor` 建议删除「Claude 能自己从代码推出来的行」                                                                                                                                              |
| AGENTS.md 生态（Addy Osmani）                       | **≤ 150 行**             | _"Aim for 150 lines or fewer. Long files bury important information and waste agent context window tokens. If your AGENTS.md is longer than your README, it is probably too long."_                                                                      |
| AGENTS.md starter（Ona docs，引 Augment Code 研究） | **≤ 300 上限 / 60 理想** | _"Under 300 lines — the recommended maximum; Under 60 lines — ideal for most projects"_；并引 Augment Code 实测：_"100–150-line files with a few focused reference files did best; architecture sprawl and long warning lists caused over-exploration."_ |

> 注：Augment Code 那项研究是二手转述（Ona 的 AGENTS.md 文档引用），未见原始报告，按「厂商自述级」证据采信。
> 三份材料指向同一区间：**100–150 行主文件 + 少数几个按需读的参考文件**。

---

## 2. 为什么「规则多」会拖垮执行（机制，不是感觉）

### 2.1 注意力预算与 context rot

Anthropic《Effective context engineering for AI agents》（2025-09-29）：

- 核心原则：_"good context engineering means finding the smallest possible set of high-signal tokens that maximize the likelihood of some desired outcome."_
- 机制：LLM 有 _"attention budget"_，_"Every new token introduced depletes this budget by some amount"_；transformer 的 n² 注意力关系使长上下文的精度必然下降。
- 注意别把结论读成「越短越好」：_"minimal does not necessarily mean short; you still need to give the agent sufficient information up front to ensure it adheres to the desired behavior."_

Chroma《Context Rot》（2025-07-14，测 18 个模型含 GPT-4.1 / Claude 4 / Gemini 2.5 / Qwen3）：

- _"model performance varies significantly as input length changes, even on simple tasks"_ —— 输入变长，召回与推理精度下降，不是断崖而是斜坡。

### 2.2 规则堆叠直接降低遵守率

FollowBench（ACL 2024，Zhong et al.）：

- _"the performance of all tested models declines substantially with an increase in difficulty level (the number of constraints in an instruction)"_
- _"closed-source models such as GPT-4 and GPT-3.5 only consecutively satisfy around three constraints on average"_

即：**写 50 条约束，模型大概率只稳定满足前 3 条左右**——约束数量本身就是失败源。

### 2.3 官方明确反对「穷举边界情况」

Anthropic 同上：

- _"teams will often stuff a laundry list of edge cases into a prompt in an attempt to articulate every possible rule the LLM should follow for a particular task. We do not recommend this. Instead, we recommend ... a set of diverse, canonical examples."_
- 高度（altitude）的黄金区间：一端是 _"hardcoding complex, brittle logic in their prompts"_（脆弱、维护成本高），另一端是 _"vague, high-level guidance that fails to give the LLM concrete signals"_。二者之间才是 _"specific enough to guide behavior effectively, yet flexible enough to provide the model with strong heuristics"_。

### 2.4 「写下来」的正确判据

Claude Code best practices：

- _"Only write down what Claude can't find by reading the repo, or what it would otherwise spend time rediscovering every session."_ 并给出二问检验：**① 它能从代码里读出来吗？② 它真的会去读吗？两个都是「是」就别写。**
- _"Almost every guideline has exceptions, and current models are good at reading the code in front of them and judging whether a guideline fits the situation. With the actual code in front of it, Claude is usually better placed to make that call than a rule you wrote in advance."_
- 确定性 vs 非确定性：文字要求是「模型自己看着办」，hook / deny rule / CI 是「harness 必然执行」。_"If you keep adding emphasis to a CLAUDE.md line and Claude still misses it, that's a sign the line belongs in a hook."_

**推论：能被 biome / typecheck / CI 拦住的规则，写进文档是纯浪费**——它既占注意力，又没有强制力。

---

## 3. 成熟项目的组织方式：主文件当目录

### 3.1 Anthropic Agent Skills 的三级加载（最完整的一手范式）

《Agent Skills》overview + 《Equipping agents with Agent Skills》（2025-10-16）：

| 级别            | 何时加载   | 成本             | 内容                                     |
| --------------- | ---------- | ---------------- | ---------------------------------------- |
| L1 Metadata     | 启动时常驻 | ~100 tokens / 个 | 仅 `name` + `description`                |
| L2 Instructions | 命中触发时 | < 5k tokens      | `SKILL.md` 正文                          |
| L3+ Resources   | 按需       | **未读即为 0**   | 参考文件、脚本（脚本只把输出带进上下文） |

原文：_"`SKILL.md` serves as an overview that points Claude to detailed materials as needed, like a table of contents in an onboarding guide."_
但也不放任：_"being concise in `SKILL.md` still matters: once Claude loads it, every token competes with conversation history and other context."_

### 3.2 AGENTS.md：就近优先 + 显式参考文件清单

- 官方（agents.md）：_"Think of AGENTS.md as a README for agents"_；无必填字段，标准 Markdown；monorepo 用嵌套文件，_"the closest one takes precedence"_。
- 模板里普遍带一节：**"Reference files (open only when the task needs them)"**，每行写「路径 + 什么时候读」。
- 反面清单也很一致：_"Leave out: Architecture tours and decision history / Long lists of 'don't' with no matching 'do' / Onboarding prose a README already covers"_。

### 3.3 结论

**主文件 = 路由表 + 少量不可推导的事实；细节 = 同目录参考文件，按需加载。**
本仓的 `AGENTS.md` 已经在做（`packages/*/AGENTS.md` 分片 + 指针），`DESIGN.md` 却仍是「一本手册」。

---

## 4. 设计系统文档的行业惯例（design.md 到底该写什么）

### 4.1 值进 token，文档写意图

- DTCG《Design Tokens Format Module》2025.10（首个稳定版，2025-10-28）：token 是 JSON，目标是 _"Maintaining a 'single source of truth' for design tokens"_，跨工具/平台消费。
- Storybook 官方《How to document your design system》给五要素：Components / Tokens / Usage examples / …；关键一句：**"Be sure to document intent in addition to values so developers know when to choose one over the other."**
- 同文给出文档漂移的判决：_"Documentation that drifts from the actual components is worse than none, because it actively misleads... the most reliable approach is to generate documentation from the components themselves."_

→ **凡是从 `design-tokens.ts` / 组件实现里能读出来的（字号档、间距阶、圆角、投影值、层序），都不该在文档里重抄一遍。** 抄了必然漂移，且漂移的文档比没有更有害。

### 4.2 契约 vs 文档

《Every component in your design system is a promise》：

- _"Documentation describes. A contract specifies."_ 枚举类型 `appearance: "warning" | "critical" | "info" | "success"` 是契约（编译期拒绝），Storybook 页面是文档（给人读）。
- token 命名即契约：_"A token named `blue-600` is not a contract."_；DTCG 的三级（primitive → semantic → component）就是「逐级更强的承诺」。
- 落点：_"The JSDoc comment sits directly above `variant`, carrying the usage guideline into the context an agent actually reads — the type definition, not the Storybook page."_

→ **能用类型 / token 名表达的规则，写到代码里（类型、枚举、`@deprecated`、JSDoc）；文档只补「为什么这样定」。**

### 4.3 「何时用 A 而不是 B」是文档的核心价值

Storybook 五要素里的 Usage examples 明说这一层是 _"where you encode decisions that span components like layout conventions, responsive behavior, accessibility requirements, and content guidelines, so teams don't have to re-litigate them for each feature."_

→ 一段「只读数值用 span 不用 disabled 按钮」比 10 条「禁止 X」更有价值，因为它携带了**判断依据**，Agent 能泛化。

---

## 5. 对本仓 `packages/renderer/docs/DESIGN.md` 的对照诊断

现状（改造前）：232 行；§5 组件 recipes 98 行；§2 十二个系统表 + 13 个 recipe 小节 + 约 21 处「禁止/不得/不要」。

| 诊断项                       | 证据                                                                                                                                                   | 判定                                                      |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------- |
| 超出常驻文件建议区间         | 232 行 vs 100–150 行最佳                                                                                                                               | 需拆分                                                    |
| 大量「代码可自行发现」的内容 | 字号五档、间距 4px 阶、圆角 4/6/8、border-width 1px、z-index 30/50、opacity 档                                                                         | **应删**（tokens / Tailwind 类本身就是真源）              |
| 与源码重复的取值             | 5 个 hex 色值（抄自 `CANVAS_TOKENS`）、层序 5 个名字（抄自 `index.css:1`）、`BRAND_PRIMARY` 链路                                                       | 删值留名，指向源码（§4.1 漂移风险）                       |
| 规则性质混杂                 | 一部分是机制（可被 biome / typecheck 拦）、一部分是契约（类型/token）、一部分才是意图                                                                  | 三分后各归其位（§4.2）                                    |
| 示例代码占比高               | `DeviceList` 20 行、只读 span 11 行、`StatusTag` 7 行                                                                                                  | 压成 3–10 行形态或删除                                    |
| 否定式规则密集               | 21 处禁令                                                                                                                                              | FollowBench 式风险：约束越多遵守越差；改成「正向 + 依据」 |
| 外部文档站引用               | DESIGN.md 原 3 处指向 `packages/docs/src/pages/*`，现已自包含（0 处）；全仓仅余 2 处：`packages/renderer/README.md` 与根 `README.md`，均已改为仓内指针 | 模板删站即悬空，需自包含                                  |
| 真正无法从代码推导的知识     | §0 偏离登记（为什么改画布色、对比度例外）、「禁用按钮承载读数读不清」、「整窗空态用 hero 不用卡」、「日志卡只在放得下的状态渲染」                      | **这部分才是该留的**                                      |

---

## 6. 推荐形态

`DESIGN.md`（索引，目标 ~60–80 行）+ `docs/design/*.md`（按需读的参考文件）：

```text
DESIGN.md                    # 常驻：60–80 行
├─ 改样式的三步流程（查组件 → 定层级 → 过门禁）
├─ 唯一入口清单：AppCard / StatusTag / EllipsisText / AppLoadingIcon / statusBoxClass / CodeHighlight
├─ 12–16 条「意图型」决策（含偏离登记表：为什么这样改、例外在哪）
├─ 一份「何时读哪个文件」的参考文件路由
└─ 门禁命令（或直接指向根 AGENTS.md §5）

docs/design/recipes.md       # 组件级用法，按需读
docs/design/scroll-model.md  # 内容列与滚动模型
docs/design/a11y.md          # 无障碍基线与例外明细
```

对应的删减判据（按 §2.4 二问检验逐条过）：

1. 能从 `design-tokens.ts` / Tailwind / `antd-theme.ts` 读出来的 → 删。
2. 能被 `pnpm typecheck` / `biome` / CI 拦住的 → 删，交给机制。
3. 能用类型 / token 命名表达的 → 移进代码注释或改名。
4. 剩下的（意图、例外、坑、判据）→ 留，且写成「正向 + 依据」。

预计：常驻文件从 232 行降到 70 行左右，细节不丢（下沉为按需参考文件），且删掉的全是「漂移就会误导」的部分。

---

## 7. 引用清单

一手：

1. Anthropic — Effective context engineering for AI agents（2025-09-29）<https://www.anthropic.com/research/effective-context-engineering-for-ai-agents>
2. Anthropic — Equipping agents with Agent Skills（2025-10-16）<https://www.anthropic.com/research/equipping-agents-for-the-real-world-with-agent-skills>
3. Claude Platform Docs — Agent Skills overview（三级加载与 token 成本表）<https://platform.claude.com/docs/en/agents-and-tools/agent-skills/overview>
4. Claude Platform Docs — Skill authoring best practices <https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices>
5. Claude Code Docs — Best practices（`CLAUDE.md` 长度、确定性 vs 非确定性、二问检验）<https://docs.claude.com/en/docs/claude-code/best-practices>
6. AGENTS.md 官方站 <https://agents.md/>
7. Chroma — Context Rot: How Increasing Input Tokens Impacts LLM Performance（2025-07-14）<https://www.trychroma.com/research/context-rot>
8. FollowBench（ACL 2024, Zhong et al.）<https://aclanthology.org/2024.acl-long.257/>
9. W3C DTCG — Design Tokens Format Module 2025.10 <https://www.designtokens.org/tr/2025.10/format/>
10. Storybook Blog — How to document your design system（2026-08-31）<https://storybook.js.org/blog/how-to-document-your-design-system-best-practices-tools/>

二手（转述他人研究，按厂商自述级采信）：

11. Addy Osmani — Lesson 15: AGENTS.md（≤150 行）<https://addyosmani.com/agents/15-agents-md/>
12. Ona Docs — Teach agents your codebase（≤300 / 60 行；转述 Augment Code 的 100–150 行实测）<https://ona.com/docs/ona/agents-md>
13. Murphy Trueman — Every component in your design system is a promise（契约 vs 文档、token 命名）<https://blog.murphytrueman.com/every-component-in-your-design-system-is-a-promise/>

未采用/存疑：Exa 检索接口在研究过程中多次 429 限流，`fetch_content` 直连被本机 TUN 伪 IP（198.18.0.0/15）SSRF 防护拦截，故正文引文均取自搜索引擎侧抓取到的原文片段；需要逐字复核时按上述 URL 打开原文。
