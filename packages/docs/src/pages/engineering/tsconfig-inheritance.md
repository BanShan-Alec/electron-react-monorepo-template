---

title: 编译配置继承（Tsconfig）
description: "@app/tsconfig 提供 base/node/react 三档模板，根 tsconfig 通过 Project References 串联全仓类型检查。"
---

# 编译配置继承（Tsconfig）

> **TL;DR**：全仓通过 `@app/tsconfig` 私有包集中维护 `base.json`、`node.json`、`react.json` 三档基座，根 `tsconfig.json` 以 `references` 串联 12 个工程配置，路径别名统一指向源码 `src/*` 并被 Vite / Vitest 原生复用。

## 1. 为什么需要集中继承与源码级引用

多包项目如果各自手写 `tsconfig.json` 并在 Vite、Vitest 中重复维护路径别名，很快会出现编译严格度不一、修改共享包后必须先重编 `dist` 类型才生效，甚至把 Node 或 DOM 全局类型误漏进错误进程。通过三档基座集中继承、根 `references` 串联校验以及源码级 `paths` 别名复用，可以让全仓一次扫描到底并实时同步跨端类型。

根 `tsconfig.json` 配置 `"files": []` 与 `references` 数组驱动全仓增量校验，其机制与 `tsc -b` 行为可参考 [TypeScript Project References 官方文档](https://www.typescriptlang.org/docs/handbook/project-references.html)。

| 继承基座                       | 核心增量选项                                                                           | 实际消费工程（`extends`）                                                       |
| :----------------------------- | :------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------ |
| **`@app/tsconfig/base.json`**  | `strict`、`isolatedModules`、`verbatimModuleSyntax`、`Bundler` 解析、全仓 `paths` 别名 | 根 `tsconfig.json`、`shared`、`scripts`、`build`、`e2e`                         |
| **`@app/tsconfig/node.json`**  | 继承 `base.json`，追加 `"types": ["node", "vite/client"]`                              | `packages/main`、`packages/preload`、`packages/pr-review`、`renderer` Node 节点 |
| **`@app/tsconfig/react.json`** | 继承 `base.json`，启用 `react-jsx`、`DOM` lib、`noUnusedLocals`                        | `packages/renderer`、`packages/ipc-devtools`、`packages/docs`                   |

> 注：`scripts`、`build`、`e2e` 直接继承 `base.json` 并显式声明 `"types": ["node"]`；`renderer` 与 `ipc-devtools` 将各自 `vite*.config.ts` / `plugins` / `tests` 拆分至 `tsconfig.node.json`，`tsconfig.json` 仅包含 `src/` 且不含 `"node"` 类型，从编译期隔离 Node 全局对象；`packages/shared` 保持无平台全局类型，确保主进程与渲染层同构。

## 2. 核心配置清单

### 基础配置与跨包路径别名（单一真源）

→ 源码：[packages/tsconfig/base.json](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/tsconfig/base.json)

```json
{
  "$schema": "https://json.schemastore.org/tsconfig",
  "compilerOptions": {
    "target": "ESNext",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "skipLibCheck": true,
    "isolatedModules": true,
    "verbatimModuleSyntax": true,
    "resolveJsonModule": true,
    "allowSyntheticDefaultImports": true,
    "ignoreDeprecations": "6.0",
    "paths": {
      "@app/main/*": ["../main/src/*"],
      "@app/preload/*": ["../preload/src/*"],
      "@app/renderer/*": ["../renderer/src/*"],
      "@app/shared/*": ["../shared/src/*"],
      "@shared/*": ["../shared/src/*"],
      "@/*": ["../renderer/src/*"]
    }
  }
}
```

### 根 Project References 与子包极简配置

根 `tsconfig.json` 汇总全部 12 个工程子配置，`pnpm typecheck` 通过 `tsc -b --noEmit` 一次性扫描全仓：

→ 源码：[tsconfig.json](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/tsconfig.json)

```json
{
  "$schema": "https://json.schemastore.org/tsconfig",
  "extends": "@app/tsconfig/base.json",
  "files": [],
  "references": [
    { "path": "./packages/main" },
    { "path": "./packages/preload" },
    { "path": "./packages/renderer" },
    { "path": "./packages/renderer/tsconfig.node.json" },
    { "path": "./packages/shared" },
    { "path": "./packages/ipc-devtools" },
    { "path": "./packages/ipc-devtools/tsconfig.node.json" },
    { "path": "./packages/pr-review" },
    { "path": "./packages/docs" },
    { "path": "./scripts" },
    { "path": "./build" },
    { "path": "./e2e" }
  ]
}
```

业务子包仅声明继承档位、局部编译差异（如 `noEmit`）与扫描范围：

→ 源码：[packages/main/tsconfig.json](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/main/tsconfig.json)

```json
{
  "extends": "@app/tsconfig/node.json",
  "compilerOptions": {
    "allowImportingTsExtensions": true,
    "noEmit": true
  },
  "include": ["src/**/*", "tests/**/*", "vite.config.ts"]
}
```

## 3. 校验判据与桌面端避坑清单

- **可执行校验判据**：新增或修改任意 `tsconfig.json` 后，在根目录执行 `pnpm typecheck`（即 `tsc -b --noEmit`），命令退出码为 `0` 且无类型错误；新增独立子包或顶层 TS 目录时，必须在根 `tsconfig.json` 的 `references` 登记，否则会被全局门禁漏检。
- **全局 `verbatimModuleSyntax` 与分级 `erasableSyntaxOnly`**：`verbatimModuleSyntax: true` 在 `base.json` 全局启用，强制纯类型导入显式使用 `import type`；`erasableSyntaxOnly: true`（配合 `noUncheckedSideEffectImports` 等）仅在 `shared`、`renderer`（`src`）、`ipc-devtools`（`src`）与 `docs` 启用，禁止 `enum` 等运行时生成语法，而打包输出 `.cjs` 的 `main`/`preload` 及脚本/测试配置保持放宽。
- **子包与脚本类型隔离**：`packages/pr-review` 继承 `node.json` 并开启 `composite: true`（`ES2022`），而 `scripts/`、`build/`、`e2e/` 直接继承 `base.json` 并按需补充 `node` / `DOM` 类型，避免把 Vite 客户端全局类型带入非 Vite 脚本。
- **别名直指源码且 Vite 原生同源**：`paths` 统一映射至 `../<pkg>/src/*` 而非 `dist/`，修改 `@app/shared` 后类型变更实时跨包生效；[packages/renderer/vite.config.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/renderer/vite.config.ts) 与 [vitest.config.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/vitest.config.ts) 已通过原生 `resolve: { tsconfigPaths: true }` 直接读取根 `tsconfig.json`，切勿再手工维护第二份 Vite `resolve.alias`。
- **渲染层与扩展面板的 Node 类型机械隔离**：`packages/renderer/tsconfig.json` 与 `packages/ipc-devtools/tsconfig.json` 仅包含 `src` 且 `types` 不含 `"node"`（`vite*.config.ts`、`plugins/` 与 `tests/` 拆分至各自 `tsconfig.node.json`）；在 `src/` 内误用 `node:fs`、`__dirname` 或 `process` 会被 `pnpm typecheck` 直接拦截。

## 延伸阅读

- 想看代码格式化、导入排序与禁止桶文件等静态检查规则 → 见 [代码规范与风格](/engineering/code-style)
- 想看渲染进程在运行期如何隔离系统原生权限与访问边界 → 见 [渲染进程沙箱](/security/sandbox)
