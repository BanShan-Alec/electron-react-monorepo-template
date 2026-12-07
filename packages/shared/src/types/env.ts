import type { AppEnv, AppMode } from '../constants/env';

export type { AppEnv, AppMode };

export interface EnvFlags {
  readonly isDev: boolean;
  readonly isProd: boolean;
  readonly isTest: boolean;
  readonly isPackaged: boolean;
  readonly env: AppEnv;
}

/**
 * 应用展示元数据（更新窗口「关于」区消费）。
 *
 * 身份字段（名称 / 作者 / 协议 / 仓库）单一事实源为根 `package.json`：构建期由
 * `build/lib/app-identity.ts` 解析（缺字段构建即报错），经主进程 vite `define`
 * (`__APP_DISPLAY__`) 内联进主进程 bundle，再随 `AppRuntimeEnv.appInfo` 快照
 * 经 preload 注入渲染层——渲染层环境读取只有 `window.__APP_ENV__` 一个来源。
 */
export interface AppDisplayInfo {
  /** 展示名（取 productName） */
  readonly name: string;
  /** 作者名（author.name） */
  readonly author: string;
  /** 作者主页（author.url） */
  readonly authorUrl: string;
  /** 开源协议（license） */
  readonly license: string;
  /** 仓库地址（repository.url 去 .git 后缀） */
  readonly repositoryUrl: string;
}

/**
 * 单一运行模式的拓扑配置（模式表条目）。
 *
 * 单一事实源为仓库根 `.env.<mode>` 文件（入库）：构建期由
 * `build/lib/app-mode-configs.ts` 解析校验（缺文件 / 键集不一致 / 必填空值即构建失败），
 * 经主进程 vite `define`（`__APP_MODE_CONFIGS__`）全量内联进主进程 bundle，
 * 运行时按 `EL_APP_MODE` 选定条目投影至 `process.env.EL_*`（仅补空位）。
 */
export interface AppModeConfig {
  /** 基础 API 网关 URL（投影键 EL_API_BASE_URL） */
  readonly apiBaseUrl: string;
  /** 系统编号 / 业务标识（投影键 EL_SYSTEM_CODE） */
  readonly systemCode: string;
  /** 监控 Sentry DSN（投影键 EL_SENTRY_DSN；跨模式共用同 DSN，靠 environment 区分） */
  readonly sentryDsn: string;
  /** OTA 发布通道（投影键 EL_DISTRIBUTION_CHANNEL；当前两模式同为 latest，留作未来开关） */
  readonly updaterChannel: string;
}

/**
 * 注入到渲染进程的全局只读运行时环境基座
 */
export interface AppRuntimeEnv {
  /** 应用运行语义模式 ('development' | 'production' | 'test')，对齐 APP_ENV 枚举 */
  readonly mode: AppEnv;
  /** 应用部署拓扑模式 ('production' | 'staging')，对齐 APP_MODES 枚举 */
  readonly appMode: AppMode;
  /** 应用语义版本号 */
  readonly appVersion: string;
  /** 应用显示名称 */
  readonly appName: string;
  /** 发布与分发渠道 (如 'stable' | 'beta') */
  readonly channel?: string;
  /** 基础 API 网关 URL */
  readonly apiBaseUrl?: string;
  /** 系统编号 / 业务标识 */
  readonly systemCode?: string;
  /** 生产监控 Sentry DSN (若已配置) */
  readonly sentryDsn?: string;
  /** 生产监控 Sentry Release 标识名称 */
  readonly releaseName?: string;
  /** 应用展示元数据（构建期从根 package.json 定型，缺 define 时为 undefined） */
  readonly appInfo?: AppDisplayInfo;
}
