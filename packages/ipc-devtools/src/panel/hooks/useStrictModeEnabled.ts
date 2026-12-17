import { APP_ENV } from '@app/shared/constants/env';
import { useEffect, useState } from 'react';

/**
 * 判定被检查页面是否处于「React StrictMode 生效」的开发构建。
 *
 * StrictMode 只在开发构建下产生双调用行为（生产构建里包不包都是 no-op），
 * 所以直接读取被检查页面的运行模式 `window.__APP_ENV__.mode`，等于 development 才视为开启。
 * 读不到（about:blank / eval 异常 / 非 DevTools 上下文）一律按未开启处理；
 * 页面导航（DevTools 先停在空白页再跳转）时重读一次。
 */
export function useStrictModeEnabled(): boolean {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    const devtools = typeof chrome === 'undefined' ? undefined : chrome.devtools;
    const inspected = devtools?.inspectedWindow;
    if (!inspected) return;

    let cancelled = false;
    const read = (): void => {
      inspected.eval('window.__APP_ENV__?.mode ?? null', (result, exceptionInfo) => {
        if (cancelled) return;
        if (exceptionInfo?.isException || exceptionInfo?.isError) {
          setEnabled(false);
          return;
        }
        setEnabled(result === APP_ENV.DEVELOPMENT);
      });
    };

    read();
    const onNavigated = devtools.network?.onNavigated;
    if (!onNavigated) {
      return () => {
        cancelled = true;
      };
    }
    const listener = (): void => read();
    onNavigated.addListener(listener);
    return () => {
      cancelled = true;
      onNavigated.removeListener(listener);
    };
  }, []);

  return enabled;
}
