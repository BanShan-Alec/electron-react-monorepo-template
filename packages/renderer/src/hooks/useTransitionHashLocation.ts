import { useEffect, useState } from 'react';
import type { Path } from 'wouter';
import { navigate } from 'wouter/use-hash-location';

type NavigateOptions = { state?: unknown; replace?: boolean };

function currentHashPath(): string {
  return `/${window.location.hash.replace(/^#?\/?/, '')}`;
}

/**
 * 基于 React state 的 hash location hook。
 * wouter 默认 useHashLocation 走 useSyncExternalStore，更新会被强制为同步 lane，
 * 导致 startTransition 的 transition type 丢失；这里用 setState 承接 hashchange，
 * 使 Header 里的 startTransition + addTransitionType 能驱动 <ViewTransition>。
 */
export function useTransitionHashLocation(): [Path, (to: Path, options?: NavigateOptions) => void] {
  const [location, setLocation] = useState(currentHashPath);

  useEffect(() => {
    const handleLocationChange = () => setLocation(currentHashPath());
    window.addEventListener('hashchange', handleLocationChange);
    window.addEventListener('popstate', handleLocationChange);
    handleLocationChange();
    return () => {
      window.removeEventListener('hashchange', handleLocationChange);
      window.removeEventListener('popstate', handleLocationChange);
    };
  }, []);

  return [
    location,
    (to, options) => {
      navigate(to, options);
      setLocation(currentHashPath());
    },
  ];
}
