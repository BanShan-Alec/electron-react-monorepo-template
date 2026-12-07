/**
 * 应用运行语义环境常量 (App Runtime Environment Constants)
 * 统一跨端 (Main / Preload / Renderer / Shared) 运行环境的事实标准
 */
import type { AppModeConfig } from '../types/env';

export const APP_ENV = {
  DEVELOPMENT: 'development',
  PRODUCTION: 'production',
  TEST: 'test',
} as const;

export type AppEnv = (typeof APP_ENV)[keyof typeof APP_ENV];

/**
 * 应用运行模式枚举（拓扑切换轴）
 *
 * 与 AppEnv 正交：AppEnv 管「语义行为分叉」（开发 / 生产 / 自动化测试），
 * AppMode 只管「部署拓扑」（API 网关、监控、发布通道）。
 * 每个模式对应仓库根一份 `.env.<mode>` 模式拓扑文件（构建期校验并内联），
 * 运行时由 `EL_APP_MODE` 环境变量选定，打包后免重打包切换。
 */
export const APP_MODES = ['production', 'staging'] as const;

export type AppMode = (typeof APP_MODES)[number];

/**
 * AppModeConfig 字段 → EL_* 键的跨端单一事实源（模式表键集校验与主进程投影共用）。
 *
 * 消费方：build/lib/app-mode-configs.ts（模式表文件键集精确校验）、
 * packages/main/src/env.ts（applyModeConfig 投影键）、
 * packages/main/tests/unit/runtime-env.test.ts（投影键全集断言）。
 * 新增拓扑字段只需在此登记一次，漏改会在构建期键集校验处直接失败。
 */
export const APP_MODE_ENV_KEYS = {
  apiBaseUrl: 'EL_API_BASE_URL',
  systemCode: 'EL_SYSTEM_CODE',
  sentryDsn: 'EL_SENTRY_DSN',
  updaterChannel: 'EL_DISTRIBUTION_CHANNEL',
} as const satisfies Record<keyof AppModeConfig, string>;
