import { t } from '@lingui/core/macro';

/**
 * 品牌主句（应用自述）：主窗口标题栏副标题与更新窗口 tagline 共用这一条 msgid。
 *
 * 为什么不放进 `appInfo`：`appInfo` 是**应用身份元数据**（名称/作者/协议/仓库），
 * 构建期由 `package.json` 定型、随 `window.__APP_ENV__` 快照注入；品牌句是**界面文案**，
 * 单一事实源是 i18n 目录，一旦搬进注入链就再也翻译不了（英文字符串在构建期被内联，lingui 无从生成词条）。
 * 两处在不同尺寸下渲染（主窗口 12px 右对齐可两行、更新窗口 12px 单行），
 * 所以只共享文案、不共享组件。
 *
 * README 无法 import 本文件：README 在模板介绍行复用本句作为副标，改动时须同步
 * （文档站首页独立使用「工程化解法合集」与面向同行的副标题，不强绑本句）。
 */
export function appTagline(): string {
  return t`类型安全 · 契约先行的 Electron 单仓模板`;
}
