---

title: 环境变量管理（Env-vars）
description: 梳理环境变量从哪里生成、在哪里消费、固定 EL_ 前缀边界与入口内存回填 process.env 机制。
---

# 环境变量管理（Env-vars）

> **TL;DR**：全仓只在仓库根维护 `.env`（开发编排与构建脚本变量）、`.env.production` / `.env.staging`（运行模式拓扑表，入库）与 `.env.local`（本地覆盖），外部 Shell/CI 始终最高优先；运行模式由 `EL_APP_MODE` 选定，主进程入口将选中模式拓扑投影到 `process.env.EL_*`（仅补空位），dev 与 packed 统一直接读 `process.env.EL_* ?? ''`。

## 1. 为什么要分层管控环境变量

如果各子包私自维护 `.env` 文件，或渲染层直接读取编译期写死的 `import.meta.env.VITE_*`，不仅会导致同一变量多处冲突、测试与生产环境切换必须重新打包，还可能把云端构建密钥意外打进客户端产物。将 `.env` 统一收拢至仓库根目录、用入库的模式表文件承载部署拓扑，既能防配置漂移，又能守住客户端安全边界。

环境变量与拓扑值只允许来自以下 4 层生成源，优先级**自上而下严格递减**（高优先级永远不被低优先级反向覆盖）：

| 优先级 | 生成源（位置）                                   | 入库状态          | 典型变量与用途                                                                                |
| :----- | :----------------------------------------------- | :---------------- | :-------------------------------------------------------------------------------------------- |
| **1**  | 运行期外部注入（启动客户端前的 Shell / OS）      | 不入库            | `EL_APP_MODE`（模式拨钮）与同名 `EL_*` 覆盖（排障逃生口，勿常态化）                           |
| **2**  | 构建 / CI 外部注入（Secrets 与 `cross-env`）     | 仅登记于模板注释  | `MODE`、`VITE_DEV_SERVER_URL`、`SENTRY_AUTH_TOKEN`、`OCR_LLM_*`、签名证书                     |
| **3**  | 本地覆写文件（根 `.env.local` / `.env.*.local`） | `.gitignore` 忽略 | 开发者个人本地覆盖，不污染团队配置                                                            |
| **4**  | 共享默认值（根 `.env` 与模式表 `.env.<mode>`）   | 入库唯一默认真源  | `EL_*` 拓扑默认值（模式表，进客户端）、`DEV_*_PORT` / `MAX_ASAR_SIZE_MB`（仅脚本，根 `.env`） |

- **固定前缀即防冲突边界**：进客户端运行时的变量统一带 `EL_` 前缀（见 `packages/main/src/env.ts` 的投影键表）防 OS 环境变量撞名；不带前缀只留给构建、开发与 CI 脚本。客户端入包边界由模式表键集（`build/lib/app-mode-configs.ts`）划定：模式表里登记的键才会随产物内联，不在 `.env` 设动态前缀开关（避免「改了前缀但代码键名未变」的假可配陷阱）。
- **模式表文件成对维护**：`.env.production` 与 `.env.staging` 键集必须一致，缺文件 / 缺键 / 空值 / 多余键任一命中即构建失败（见 [build/lib/app-mode-configs.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/build/lib/app-mode-configs.ts)）。注意 `.env.staging` 永远不会被 Vite `loadEnv` 自动加载（无 `staging` 的 Vite mode），只能经该校验器显式解析，不会污染构建机 `process.env`。
- **严禁子包私建 `.env`**：[packages/renderer/vite.config.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/renderer/vite.config.ts) 与构建脚本统一调用 [build/lib/env.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/build/lib/env.ts) 的 `ensureRepoEnv()` 向上锁定仓库根，仅在 `process.env[key] === undefined` 时幂等回填，禁止覆盖外部注入。
- **分层解析参考**：关于 Vite `loadEnv` 对 `.env`、`.env.[mode]` 与 `.local` 文件的合并规则，详见 [Vite 环境变量与模式文档](https://vite.dev/guide/env-and-mode)。

## 2. 哪里消费：四类消费面与流向图

```mermaid
flowchart LR
  S1["1. 运行期外部 EL_APP_MODE / EL_* 覆盖"] --> MRun
  S2["2. CI Secrets / cross-env"] --> Build
  S3["3-4. 根 .env.local / .env / .env.<mode>"] -->|"ensureRepoEnv() + loadAppModeConfigs()"| MBuild["主进程编译期<br/>define __APP_MODE_CONFIGS__"]
  S2 --> Build["构建与开发脚本<br/>process.env.*"]
  MBuild -->|"入口 applyModeConfig()<br/>EL_APP_MODE 选定条目"| MRun["主进程运行时<br/>process.env.EL_*"]
  MRun -->|"--app-meta= 快照"| RRun["渲染进程<br/>只读 window.__APP_ENV__"]
```

环境变量在仓库中落到 4 个明确消费面，各自走独立入口、互不越界：

| 消费面             | 真实消费方                                                                                                                              | 读取入口                                                                                                                                                                              | 消费哪些变量                                                                                          |
| :----------------- | :-------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :---------------------------------------------------------------------------------------------------- |
| **构建与开发脚本** | `scripts/dev.ts`、`scripts/build.ts`、`verify-postbuild.ts`、`sentry-options.ts`                                                        | [build/lib/env.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/build/lib/env.ts) `ensureRepoEnv()` 后读 `process.env`                                  | 无前缀脚本变量（`MODE`、`DEV_*_PORT`、`MAX_ASAR_SIZE_MB`、`SENTRY_ORG`/`PROJECT`/`AUTH_TOKEN`）       |
| **主进程编译期**   | [packages/main/vite.config.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/main/vite.config.ts) | [build/lib/app-mode-configs.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/build/lib/app-mode-configs.ts) 解析校验根 `.env.<mode>` 后 define 全量内联 | 模式表 4 键：`EL_API_BASE_URL`、`EL_SYSTEM_CODE`、`EL_SENTRY_DSN`、`EL_DISTRIBUTION_CHANNEL`          |
| **主进程运行时**   | `csp.ts`、`sentry.module.ts`、`updater.service.ts`、`getRuntimeEnvSnapshot()`                                                           | 直接读取 `process.env.EL_* ?? ''`（dev 与 packed 完全统一）                                                                                                                           | 入口先执行 `applyModeConfig()`：`EL_APP_MODE` 选定模式表条目，仅补 `undefined` 空位，外部注入始终优先 |
| **渲染进程**       | `Header`、`ErrorBoundary`、`ipc.ts`、`lib/sentry.ts`、`useNativeDialogs`                                                                | 只读冻结的 `window.__APP_ENV__`（经 `--app-meta=` 传入 Preload 冻结）                                                                                                                 | `mode`、`appMode`、`appVersion`、`appName`、`apiBaseUrl`、`systemCode`、`sentryDsn`、`releaseName`    |

为什么不把 `.env` 直接放进打包安装目录（`extraResources`）？因为安装在 macOS `.app/Contents/Resources` 或 Windows `Program Files` 下的独立文件脱离 `app.asar` 完整性校验，会同时破坏 Apple 签名、触发无管理员写权限问题并在 OTA 更新时被覆盖；而在主进程入口用内存回填 `process.env` 既受 ASAR 保护、零启动磁盘 I/O，又让业务代码在 dev 与 packed 下保持同一套 `process.env.EL_*` 读法。渲染层仍**严禁读取 `import.meta.env.VITE_*`**，否则打包写死后无法靠外部环境变量切环境（透传细节见 [窗口初始传参](/architecture/window-params)）。

→ 源码：[packages/main/src/env.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/main/src/env.ts)

```ts
// 节选：入口模块最早期把选中模式拓扑投影到 process.env，仅补 undefined 空位
export function resolveAppMode(): AppMode {
  const raw = process.env.EL_APP_MODE?.trim();
  if (!raw) return 'production';
  if ((APP_MODES as readonly string[]).includes(raw)) return raw as AppMode;
  console.warn(`[env] Unknown EL_APP_MODE "${raw}", falling back to "production"...`);
  return 'production';
}

export function applyModeConfig(
  configs = typeof __APP_MODE_CONFIGS__ !== 'undefined' ? __APP_MODE_CONFIGS__ : undefined,
  mode: AppMode = currentAppMode,
): void {
  const config = configs?.[mode];
  if (!config) return;
  for (const [field, envKey] of Object.entries(MODE_ENV_PROJECTION)) {
    const value = config[field as keyof AppModeConfig];
    if (process.env[envKey] === undefined && value) {
      process.env[envKey] = value;
    }
  }
}
```

## 3. 按消费面新增变量清单

- **仅构建 / 开发脚本使用**（不带 `EL_` 前缀）：在 [.env.example](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/.env.example) 与 `.env` 登记键名 → 在脚本入口调 `ensureRepoEnv()` 后直接读 `process.env.<KEY>`，**不要加入模式表文件**。
- **主进程与渲染层运行时共用（新增部署拓扑字段）**：
  1. 在 [packages/shared/src/types/env.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/shared/src/types/env.ts) 的 `AppModeConfig` 补字段，并在 `AppRuntimeEnv` 增加对应透传字段；
  2. 在 `packages/main/src/env.ts` 的 `MODE_ENV_PROJECTION` 加投影键，并同步 [packages/main/src/env.d.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/main/src/env.d.ts) 的 `NodeJS.ProcessEnv`；
  3. 在 `.env.production` 与 `.env.staging` 成对登记非空默认值（键集不一致会直接构建失败）；
  4. 若需暴露给渲染层，在 `getRuntimeEnvSnapshot()` 从 `process.env` 提取该值。
- **CI 机密凭证**：只登记进 `.env.example` 底部注释清单并在 GitHub Repository Secrets 配置，不写入 `.env`。

## 4. 验收与安全红线

- **免重打包验证判据**：`pnpm typecheck` 通过后，设置环境变量 `EL_APP_MODE=staging` 启动应用，在渲染层控制台核验 `Object.isFrozen(window.__APP_ENV__) === true` 且 `window.__APP_ENV__.appMode === 'staging'`、`apiBaseUrl` 为 `.env.staging` 登记值；不设置时默认 `production`。
- **严禁将 Secret 冠以 `EL_` 或写入 `.env`**：`--app-meta=` 位于 `additionalArguments`，在系统任务管理器与进程命令行中明文可见；签名证书、`SENTRY_AUTH_TOKEN`、`OCR_LLM_TOKEN` 与业务密钥严禁进入客户端打包或运行时快照。
- **不该放进 `.env` 的东西**：用户运行时可改偏好归 `userData/config.json`（见 [配置持久化](/main/config-persistence)），随代码库走的产品身份与发布源归根 `package.json`（见 [配置项归属](/dx/configuration-map)）。

## 延伸阅读

- 想看应用身份、构建脚本与用户偏好分别该改哪份文件 → 见 [配置项归属](/dx/configuration-map)
- 想看主进程如何在创建窗口时把运行快照只读传给渲染层 → 见 [窗口初始传参](/architecture/window-params)
- 想看自动发版时云端如何注入签名证书与发布密钥 → 见 [发版流水线](/delivery/release-pipeline)
