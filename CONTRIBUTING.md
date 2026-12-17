# 项目贡献与工程规范指南 (Engineering Standards)

本文档只写环境里查不到的判据、原因和坑。能直接查到的以环境为准，例如：

- 有哪些命令 → 根 `package.json` 的 `scripts`（如 `build:win`、`docs:build`）
- 校验规则是什么 → 根 `biome.json` / `commitlint.config.ts`

全局红线与任务路由见 [AGENTS.md](AGENTS.md)，包级规则入口见对应 `packages/*/AGENTS.md`；专项细则以这些入口明确链接的文档为真源。

---

## 一、代码风格与工具链 (Biome + Vite 8)

校验规则真源：[`biome.json`](biome.json)，提交时自动执行。

- **桶文件**：只做重导出的 `index.ts` 禁止新增（Biome 硬拦截）。组件目录里的 `Xxx/index.tsx` 是组件本体，不算桶文件；确实需要桶时，走评审 + 单条 override 豁免 + 显式命名导出。
- **构建期转换**（需要自己写转译 / 插件时）：只用 Vite 8 / Rolldown / Oxc 原生 API，不引 esbuild / babel。

## 二、提交与 PR

- **Commit**：Conventional Commits，subject 必须含简体中文；规则真源 [`commitlint.config.ts`](commitlint.config.ts)。提交时 pre-commit（lint-staged + Biome）与 commit-msg（commitlint）自动校验，失败即中断。
- **PR**：所有改动经 PR 合入 `main`（squash-only，required checks 任一失败即阻断）。`main` 上每个提交对应一个完整 PR——回滚以功能为单位，CHANGELOG 按 PR 生成。PR 标题就是 release 条目，写成一句用户能看懂的话；一个 PR 只做一件事。
- **门禁与发版**：见 [.github/CICD.md](.github/CICD.md)；PR 操作统一用 `pnpm pr-review <cmd>`（用法见 `.agents/skills/pr-review/SKILL.md`）。

## 三、配置与依赖归属

新加配置文件或依赖时，按顺序判断放哪：

**配置文件**

1. 工具要求固定位置（tsc 要根 `tsconfig.json`、pnpm 要 `pnpm-workspace.yaml`、husky 要 `.husky/`）→ 放它要求的位置。根目录只允许这些固定项：`package.json`、`tsconfig.json`、`pnpm-workspace.yaml`、`pnpm-lock.yaml`、`biome.json`、`vitest.config.ts`、`commitlint.config.ts`、`changelog.config.ts`、`.npmrc`、`.nvmrc`、`.env` / `.env.example`、`.gitignore`、`.gitattributes`、`.editorconfig`、`.husky/`。其它配置不许放根；新增跨包编排配置须同步登记进本清单。
2. 配置有明确归属包 → 跟着代码进包。例：只服务主进程的工具，配置进 `packages/main/`，生成/校验命令收敛为该包的 `scripts`。

**依赖**

1. 运行时要从 `node_modules` 加载的 → 该包 `dependencies`（例：`electron-updater`）。
2. 故意打进 bundle、运行时不需要外部加载的纯 JS 库 → 该包 `devDependencies`（例：`electron-log`、`electron-store`、`zod`）。判断依据是「打包后运行时要不要从 `node_modules` 解析」，不是「代码里 import 了没有」。
3. 跨包的工具依赖 → 根 `devDependencies`；根 `dependencies` 只允许 `@app/main`。
4. 版本：多个包共用、或必须保持同版本的框架族（React 全家桶）→ 写进 `pnpm-workspace.yaml` 的 `catalog:`；只有一个包用 → 包内写死。

## 四、pnpm 运行时机制

- pnpm 12 起，非 auth/registry 的设置只从 `pnpm-workspace.yaml` 读（`.npmrc` 只剩 registry）；构建审批、`minimumReleaseAge` 等机制以该文件内联注释为准。
- **`.npmrc` 的 npmmirror 是区域偏好**：非中国大陆环境可删除该行或换成官方源；`.nvmrc` 钉 Node 主版本供 `nvm use` 等版本管理器读取，与 `engines.node`（可接受范围）职责不同，两者不可互替。
- **electron 镜像**：写在根 `postinstall` 的 `ELECTRON_MIRROR` 里；不要写进 `package.json` 的 `config.electron_mirror`，也不要放 `.npmrc`。

## 五、Node 脚本与构建配置

- 脚本与构建配置统一 ESM（`import` / `export`）：`scripts/*.ts`、`build/*.ts`、各包 `vite.config.ts`。
- 仓库根一律用 `build/lib/repo-paths.ts` 的 `REPO_ROOT` 常量推导，不要用 `process.cwd()`（例外：electron-builder 以 CJS 加载的 `build/electron-builder.ts` 沿用 `__dirname`）；环境变量统一用 `build/lib/env.ts` 的 `ensureRepoEnv()`，不要各自调 `loadEnv`。

## 六、文档同步纪律（架构规约与代码同源）

各包 `AGENTS.md` 是包级规则入口，也是包级架构与日常规则的唯一真源；明确链接的专项文档承载限定范围的细则。规则不得「写着 A、做着 B」：

- 新增 / 删除目录、模块、导出、脚本或依赖时，同一 PR 内更新对应包 `AGENTS.md`；
- 包级 `README.md` 只承载高层定位与导航索引，不要复制 `AGENTS.md` 或其指向的专项文档中的规则细节；
- 规范表述与代码现实冲突时，先改文档使其可执行，再评估是否值得改代码；
- **会变事实只写一处**：实际命令以 `package.json` 为准，校验规则以根 `biome.json` 等配置文件为准；规范性门禁、平台范围与版本事实只在 CONTRIBUTING、根 / 包级 `AGENTS.md` 或其明确链接的专项文档中维护一次，其它文档只写指针。

## 七、分支、工作树与归档

本仓库是**全量 squash 合并**，这一条决定了所有清理判据：

- **合并即删**（本地与远端）：squash 之后原提交不再位于 `main` 的祖先链上，因此 `git branch --no-merged main` 会把已合并分支列出来，不能作为判据；`gh pr list --head <本地分支名>` 同样不可靠（PR 的 head 分支名可能与本地分支名不同，例如 `fix/ocr-review-hardening` 的 PR head 是 `chore/ocr-hardening-pr`）。可靠判据只有两条：`git diff origin/main <branch>` 为空，或「merge-base→分支」的 `--shortstat` 与 `main` 上对应 squash 提交的 `--shortstat` 逐位一致。
- **`main` 工作区必须干净**：未完成的工作一律进分支，不要以未提交状态挂在 `main` 上——它会挡住 `git pull --ff-only`，也会让「哪些改动还在飞」无法从引用里看出。
- **归档统一 `attic/` 前缀，且只在本地**：标签指向的提交可以随时 `git branch <名> attic/<名>` 复活。不要推远端——推上去会让每个 `git fetch --tags` 的人（含 CI）都看到一堆非版本标签，「正式发布了哪些版本」随之模糊。
- **工作树只用于并行长任务**，合并后立即清理；`git worktree list` 里长期挂着条目等同于孤儿分支。
- **Windows 删工作树的坑**：`git worktree remove` 遇到 `node_modules` 长路径会以 `failed to delete: Filename too long` 失败，而它此时**已经注销了元数据**，只留下一个无主目录。可靠做法是先 `node -e "fs.rmSync(path,{recursive:true,force:true})"`（Node 会加 `\\?\` 前缀绕开 MAX_PATH）再 `git worktree prune`。
- **清理后用 `git gc`，不要加 `--prune=now`**：默认行为保留 reflog，它是唯一「不需要任何操作就自动存在」的回滚网；换来的体积收益不值得。
