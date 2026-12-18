import {
  parseLanguageMode,
  resolveLocale,
  type SupportedLocale,
} from '@app/shared/constants/preferences';
import { STARTUP_LANGUAGE_QUERY_KEY } from '@app/shared/constants/windows';
import type { Messages } from '@lingui/core';
import { activateLocaleSync, dynamicActivate } from '@/locales/i18n';
import { useAppStore } from '@/stores/useAppStore';

/**
 * 读取主进程写入的首帧语言偏好（与主题 query 同源的「范式一：URL 查询参数」），
 * 同步写进 store 并返回解析后的目标语种。
 *
 * 缺了这一步，首帧语言会回落 store 默认值（zh-CN），而真实偏好要等挂载后的
 * `config.get` 异步返回才生效——Source-as-Key 的源文案正是中文，英文模式下会先闪一帧中文。
 */
export function resolveStartupLocale(): SupportedLocale {
  const mode = parseLanguageMode(
    new URLSearchParams(window.location.search).get(STARTUP_LANGUAGE_QUERY_KEY),
  );
  useAppStore.getState().setLanguage(mode);
  return resolveLocale(mode, navigator.language);
}

/**
 * 首帧语言引导（动态 chunk，home 入口）：
 * React 挂载前等待语言包 Chunk 激活；启动壳遮住等待期。
 */
export async function activateStartupLocale(): Promise<void> {
  await dynamicActivate(resolveStartupLocale());
}

/**
 * 首帧语言引导（同步内联，updater 入口）：
 * 语言包已静态打包进入口，调用返回即完成激活，React 挂载即可渲染目标语言文案。
 */
export function activateStartupLocaleSync(
  messagesByLocale: Record<SupportedLocale, Messages>,
): void {
  const locale = resolveStartupLocale();
  activateLocaleSync(locale, messagesByLocale[locale]);
}
