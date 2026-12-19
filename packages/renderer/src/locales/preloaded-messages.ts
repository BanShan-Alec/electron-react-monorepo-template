import type { SupportedLocale } from '@app/shared/constants/preferences';
import type { Messages } from '@lingui/core';
// @ts-expect-error .po format is transformed by @lingui/vite-plugin at build time
import { messages as enUSMessages } from './en-US/messages.po';
// @ts-expect-error .po format is transformed by @lingui/vite-plugin at build time
import { messages as zhCNMessages } from './zh-CN/messages.po';

/**
 * 同步内联语言包（仅 updater 入口消费）。
 *
 * 更新窗口体量小、语言包各约 10KB，静态打进入口后可在 React 挂载前同步激活：
 * 窗口 ready-to-show 即带完整目标语言文案，连主题底色空白帧也不暴露。
 * home 入口有启动壳遮挡，继续走 locales/i18n.ts 的动态 chunk 按需加载。
 */
export const PRELOADED_MESSAGES: Record<SupportedLocale, Messages> = {
  'en-US': enUSMessages,
  'zh-CN': zhCNMessages,
};
