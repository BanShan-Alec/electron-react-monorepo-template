import { parseLanguageMode, resolveLocale } from '@app/shared/constants/preferences';
import { STARTUP_LANGUAGE_QUERY_KEY } from '@app/shared/constants/windows';
import { dynamicActivate } from '@/locales/i18n';
import { useAppStore } from '@/stores/useAppStore';

/**
 * 首帧语言引导（与主题 query 同源的「范式一：URL 查询参数」）：
 * 主进程创建窗口时把持久化的语言偏好写进 URL query，渲染入口在 React 挂载前同步写入 store
 * 并等待对应语言包 Chunk 激活完毕，确保首帧即为目标语言。
 *
 * 缺了这一步，首帧语言会回落 store 默认值（zh-CN），而真实偏好要等挂载后的
 * `config.get` 异步返回才生效——Source-as-Key 的源文案正是中文，英文模式下会先闪一帧中文。
 */
export async function activateStartupLocale(): Promise<void> {
  const mode = parseLanguageMode(
    new URLSearchParams(window.location.search).get(STARTUP_LANGUAGE_QUERY_KEY),
  );
  useAppStore.getState().setLanguage(mode);
  await dynamicActivate(resolveLocale(mode, navigator.language));
}
