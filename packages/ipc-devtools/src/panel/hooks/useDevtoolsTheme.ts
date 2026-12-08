import { useEffect, useState } from 'react';

export type PanelTheme = 'light' | 'dark';

function readThemeName(): string | null {
  try {
    return typeof chrome === 'undefined' ? null : (chrome.devtools?.panels?.themeName ?? null);
  } catch {
    return null;
  }
}

function resolve(name: string | null): PanelTheme {
  if (name === 'dark') return 'dark';
  if (name) return 'light';
  if (typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

/**
 * 跟随 DevTools 主题。
 *
 * 面板 iframe 拿不到 DevTools 自己的主题 CSS，只能自己出两套 token：
 * 这里读 `chrome.devtools.panels.themeName`（default / dark）并订阅切换，
 * 扩展 API 不可用时退回系统 `prefers-color-scheme`。结果写到 `<html data-theme>`。
 */
export function useDevtoolsTheme(): PanelTheme {
  const [theme, setTheme] = useState<PanelTheme>(() => resolve(readThemeName()));

  useEffect(() => {
    const panels = typeof chrome === 'undefined' ? undefined : chrome.devtools?.panels;
    const handler = panels?.setThemeChangeHandler;
    const media =
      typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;

    handler?.call(panels, (name) => setTheme(resolve(name)));
    const onMediaChange = (): void => {
      if (!handler) setTheme(resolve(null));
    };
    media?.addEventListener('change', onMediaChange);

    return () => {
      media?.removeEventListener('change', onMediaChange);
      try {
        handler?.call(panels, null);
      } catch {
        /* 面板卸载时忽略 */
      }
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  return theme;
}
