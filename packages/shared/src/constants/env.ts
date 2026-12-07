/**
 * 应用运行语义环境常量 (App Runtime Environment Constants)
 * 统一跨端 (Main / Preload / Renderer / Shared) 运行环境的事实标准
 */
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
