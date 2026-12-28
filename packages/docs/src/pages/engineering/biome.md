---

title: 代码规范与风格（Biome）
description: Biome 统一接管格式化、Lint、导入排序与架构红线，覆盖 TS/JSX/JSON/Markdown/YAML 全格式。
---

# 代码规范与风格（Biome）

> **TL;DR**：全仓用 Biome 单一工具替代 ESLint + Prettier，配置收拢在 `biome.json`；桶文件、`export *`、CommonJS 混编（`main`/`preload` 除外）、循环引用、React Compiler 纯度与裸用 `ahooks` `useRequest` 均升级为 `error` 级门禁。

## 1. 为什么用 Biome 统一治理

在多包 Monorepo 中用传统的「ESLint + Prettier + import-sort 插件」拼装，很快会遇到三类失控问题：**配置文件散落且升级易冲突**、**格式化与 Lint 互相打架**、**全仓检查慢导致提交前跳过检查**；更隐蔽的风险是，桶文件、循环依赖、React Compiler 不纯组件或裸调 `ahooks` `useRequest` 这类架构红线，一旦只靠人工 Code Review 把关，不出几轮迭代就会悄悄腐蚀代码库。

本仓用单一工具与单一配置 [`biome.json`](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/biome.json) 接管全部校验，带来两项直接收益：

- **单工具全格式覆盖**：全仓格式化（TS/JS/JSX、JSON/JSONC、Markdown、YAML）、静态 Lint 与 `organizeImports` 导入排序收敛在一处执行，消除工具链互搏。
- **架构红线升格为编译期阻断**：将 `noBarrelFile`、`noReExportAll`、`noCommonJs`、`noImportCycles`、`useReactCompiler` 与 `style.noRestrictedImports` 全部设为 `error`，本地 `lint-staged` 与 CI 直接拦截越界代码，不再依赖人眼记忆。

关于 Biome 规则分组语义、`overrides` 匹配顺序与文件排除语法，详见 [Biome 配置参考文档](https://biomejs.dev/reference/configuration/)（读它能核对规则所属分组以及 `overrides` 的覆盖优先级）。

## 2. 核心规则与门禁配置

### 架构红线规则与局部豁免

注意 `noCommonJs` 与 `noRestrictedImports` 属于 **`style` 分组**（非 `correctness`），`noFloatingPromises` / `noMisusedPromises` 属于 **`nursery` 分组**（设为 `warn` 在静态阶段先拦掉未 await / 误用 Promise）；`overrides` 对产物输出 `.cjs` 的 `packages/main/**/*` 与 `packages/preload/**/*` 显式豁免 `noCommonJs`，对封装层 `packages/renderer/src/hooks/useManualRequest.ts` 关闭 `noRestrictedImports`，对 `packages/renderer/**/*` 关闭 `noFloatingPromises`（规避 antd `message.*` UI 通知返回值），同时放宽测试文件的部分检查：

→ 源码：[biome.json](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/biome.json)

```json
// 节选：linter 核心架构红线与 overrides 豁免
"linter": {
  "enabled": true,
  "rules": {
    "preset": "recommended",
    "nursery": {
      "noFloatingPromises": "warn",
      "noMisusedPromises": "warn",
      "useReactCompiler": "error"
    },
    "performance": { "noBarrelFile": "error", "noReExportAll": "error" },
    "style": {
      "noCommonJs": "error",
      "noRestrictedImports": {
        "level": "error",
        "options": { "paths": { "ahooks": { "importNames": ["useRequest"] } } }
      }
    },
    "suspicious": { "noImportCycles": "error", "noExplicitAny": "warn" }
  }
},
"overrides": [
  {
    "includes": ["packages/renderer/src/hooks/useManualRequest.ts"],
    "linter": { "rules": { "style": { "noRestrictedImports": "off" } } }
  },
  {
    "includes": ["packages/main/**/*", "packages/preload/**/*"],
    "linter": { "rules": { "style": { "noCommonJs": "off" } } }
  },
  {
    "includes": ["packages/renderer/**/*"],
    "linter": { "rules": { "nursery": { "noFloatingPromises": "off" } } }
  }
]
```

### 命令行入口与 Git 暂存拦截

根 `package.json` 直接调用 `biome`（配置在仓库根 `biome.json`，工具默认发现，无需参数），本地 `husky` + `lint-staged` 在提交前对暂存区受支持文件自动修复，CI 执行全量 `pnpm lint`：

→ 源码：[package.json](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/package.json)

```json
// 节选：lint 脚本与 lint-staged 配置
"lint": "biome check .",
"lint:fix": "biome check --write .",
"format": "biome format --write .",
"lint-staged": {
  "*.{js,ts,cjs,mjs,d.cts,d.mts,jsx,tsx,json,jsonc,md,yml,yaml}": [
    "biome check --write --no-errors-on-unmatched"
  ]
}
```

## 3. 校验判据与避坑清单

- **可执行校验判据**：提交前在仓库根目录运行 `pnpm lint`（只读全量检查）或 `pnpm lint:fix`（自动修复格式与导入排序），退出码为 `0` 且无 `error` 级诊断即通过。
- **格式化基准约定**：全局采用 2 空格缩进、100 列宽、JS 单引号（`quoteStyle: "single"`）、JSX 双引号、强制分号与全尾逗号；Markdown 与 YAML 同样受 `biome check` 与 `lint-staged` 拦截。
- **目录排除与测试豁免**：`files.includes` 显式排除 `dist`、`node_modules`、`build/resources` 与 `public`；测试文件（`e2e/**/*`、`*.spec.ts`、`*.test.ts`）通过 `overrides` 关闭 `useDomNodeTextContent` 与 `noExplicitAny`。
- **桶文件判定边界**：`noBarrelFile` 与 `noReExportAll` 不设全局白名单，个别确需桶走评审 + 单条 override 豁免，禁止新增只做重导出的 `index.ts` 或 `export *`；形如 `Xxx/index.tsx` 的一组件一文件夹本体实现不构成桶文件（详见 [React 组件编写规范](/architecture/react-conventions)）。
- **豁免只加在唯一封装点与指定包**：严禁在业务文件通过 `biome-ignore` 绕过 `noRestrictedImports` 或 `noCommonJs`；仅 `useManualRequest.ts` 豁免 `noRestrictedImports`，仅 `packages/main` 与 `packages/preload` 豁免 `noCommonJs`，仅 `packages/renderer/**/*` 关闭 `noFloatingPromises`（antd `message.*` UI 通知返回值）。

## 延伸阅读

- 想看 React 组件七段式结构与文件夹本体约定 → 见 [React 组件编写规范](/architecture/react-conventions) 与 [packages/renderer/AGENTS.md](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/renderer/AGENTS.md)
- 想看渲染层颜色与字号设计令牌约束 → 见 [设计规范与令牌](/ui/design-tokens)
