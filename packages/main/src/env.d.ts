/// <reference types="vite/client" />

import type { AppDisplayInfo, AppMode, AppModeConfig } from '@app/shared/types/env';

/**
 * Describes all existing environment variables and their types for Main Process.
 */
interface ImportMetaEnv {
  /**
   * URL where `renderer` web page is running in dev mode.
   */
  readonly VITE_DEV_SERVER_URL: undefined | string;
}

// biome-ignore lint/correctness/noUnusedVariables: Vite ImportMeta augmentation
interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare global {
  const __APP_VERSION__: string;
  const __RELEASE_NAME__: string;
  /** 编译期从根 package.json 的 repository.url 解析出的 GitHub 发布源 owner */
  const __GITHUB_OWNER__: string;
  /** 编译期从根 package.json 的 repository.url 解析出的 GitHub 发布源 repo */
  const __GITHUB_REPO__: string;
  /** 编译期注入的仓库根目录（仅主进程），用于识别未安装到系统位置的就地副本 */
  const __BUILD_REPO_ROOT__: string;
  /** 编译期从根 package.json 解析的展示元数据（构建期校验缺字段即报错），随快照透传渲染层 */
  const __APP_DISPLAY__: AppDisplayInfo;
  /** 编译期从根 .env.<mode> 解析校验的运行模式拓扑表（全量内联，运行时按 EL_APP_MODE 选定投影） */
  const __APP_MODE_CONFIGS__: Record<AppMode, AppModeConfig>;

  namespace NodeJS {
    interface ProcessEnv {
      /** 运行模式拨钮（'production' | 'staging'，缺省/非法值回退 production；不内联、不入模式表） */
      EL_APP_MODE?: string;
      EL_API_BASE_URL?: string;
      EL_SYSTEM_CODE?: string;
      EL_DISTRIBUTION_CHANNEL?: string;
      EL_SENTRY_DSN?: string;
    }
  }
}
