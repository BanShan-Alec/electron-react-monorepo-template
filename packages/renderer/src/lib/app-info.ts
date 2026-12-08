import { PROJECT_DOCS_URL } from '@shared/constants/docs';
import type { AppDisplayInfo } from '@shared/types/env';

/**
 * 应用展示元数据解析器（更新窗口「关于」区消费）。
 *
 * - 身份字段单一读取来源为 `window.__APP_ENV__.appInfo`：构建期由根 `package.json`
 *   经主进程 define 定型，随 AppRuntimeEnv 快照注入，渲染层不再持有独立编译期常量；
 * - 仓库子路径（releases / issues）与文档站地址在此派生，同样随注入值变化；
 * - 版本号不在此处：主进程 `app.getVersion()` 才是运行时真值（经快照透传）；
 * - `appInfo` 缺失（preload 解包失败 / 旧产物）时降级为安全兜底：仓库派生链接
 *   （releases / issues）为空串，消费方按空串隐藏可点元素，不产生死链；`docsUrl`
 *   为项目常量（`PROJECT_DOCS_URL`），兜底形态下仍常驻。
 */
export interface AppInfo extends AppDisplayInfo {
  releasesUrl: string;
  issuesUrl: string;
  docsUrl: string;
}

/** 解包失败等退化形态下的兜底展示元数据：仅保证渲染不炸，展示名与 build/lib/app-identity.ts 兜底保持一致 */
const FALLBACK_APP_INFO: AppDisplayInfo = {
  name: 'Electron React Template',
  author: '',
  authorUrl: '',
  license: '',
  repositoryUrl: '',
};

/** 从运行时快照解析展示元数据并派生资源链接；入参为空时走安全兜底 */
export function resolveAppInfo(display: AppDisplayInfo | undefined): AppInfo {
  const base = display ?? FALLBACK_APP_INFO;
  return {
    ...base,
    releasesUrl: base.repositoryUrl ? `${base.repositoryUrl}/releases` : '',
    issuesUrl: base.repositoryUrl ? `${base.repositoryUrl}/issues` : '',
    docsUrl: PROJECT_DOCS_URL,
  };
}
