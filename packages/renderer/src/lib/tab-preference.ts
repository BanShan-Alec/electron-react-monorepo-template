export const HEADER_TABS = ['/dashboard', '/architecture', '/docs'] as const;

export type HeaderTab = (typeof HEADER_TABS)[number];
export type TabTransitionType = 'tab-forward' | 'tab-backward';

export const LAST_ACTIVE_TAB_STORAGE_KEY = 'app:last-active-tab';

export function resolveHeaderTab(location: string): HeaderTab {
  if (location.startsWith('/architecture')) return '/architecture';
  if (location.startsWith('/docs')) return '/docs';
  return '/dashboard';
}

export function getTabTransitionType(from: HeaderTab, to: HeaderTab): TabTransitionType {
  return HEADER_TABS.indexOf(to) >= HEADER_TABS.indexOf(from) ? 'tab-forward' : 'tab-backward';
}

export function parseHeaderTab(value: string | null): HeaderTab | null {
  return HEADER_TABS.find((tab) => tab === value) ?? null;
}

export function resolveRestoredHash(
  currentHash: string,
  storedTab: HeaderTab | null,
): string | null {
  if (currentHash !== '' && currentHash !== '#' && currentHash !== '#/') {
    return null;
  }
  return storedTab ?? '/dashboard';
}

function getLocalStorage(): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

export function readLastActiveTab(
  storage: Pick<Storage, 'getItem'> | undefined = getLocalStorage(),
): HeaderTab | null {
  if (!storage) return null;
  try {
    return parseHeaderTab(storage.getItem(LAST_ACTIVE_TAB_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function saveLastActiveTab(
  tab: HeaderTab,
  storage: Pick<Storage, 'setItem'> | undefined = getLocalStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(LAST_ACTIVE_TAB_STORAGE_KEY, tab);
  } catch {
    // localStorage 被禁用或配额满时不阻断 Tab 切换
  }
}

/**
 * 托盘关闭会销毁主窗口，重建后 URL 不携带 hash。
 * 在 React 挂载前把上次停留的 Tab（首次启动则为 /dashboard）写回 hash，避免首帧先闪空路由再重定向。
 * 显式携带 hash 的启动 URL 优先，不覆盖深链。
 */
export function restoreLastActiveTabHash(): void {
  if (typeof window === 'undefined') return;

  const restoredHash = resolveRestoredHash(window.location.hash, readLastActiveTab());
  if (!restoredHash) return;

  const url = new URL(window.location.href);
  url.hash = restoredHash;
  window.history.replaceState(window.history.state, '', url.href);
}
