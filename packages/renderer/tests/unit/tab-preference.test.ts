import { describe, expect, it } from 'vitest';
import {
  getTabTransitionType,
  LAST_ACTIVE_TAB_STORAGE_KEY,
  parseHeaderTab,
  readLastActiveTab,
  resolveHeaderTab,
  resolveRestoredHash,
  saveLastActiveTab,
} from '../../src/lib/tab-preference';

describe('tab preference', () => {
  it('resolves header tab from nested locations', () => {
    expect(resolveHeaderTab('/')).toBe('/dashboard');
    expect(resolveHeaderTab('/dashboard')).toBe('/dashboard');
    expect(resolveHeaderTab('/architecture')).toBe('/architecture');
    expect(resolveHeaderTab('/architecture/demo')).toBe('/architecture');
    expect(resolveHeaderTab('/docs/guide')).toBe('/docs');
  });

  it('maps forward/backward movement to transition types', () => {
    expect(getTabTransitionType('/dashboard', '/architecture')).toBe('tab-forward');
    expect(getTabTransitionType('/architecture', '/docs')).toBe('tab-forward');
    expect(getTabTransitionType('/docs', '/dashboard')).toBe('tab-backward');
  });

  it('only restores last tab when startup hash is empty', () => {
    expect(resolveRestoredHash('', '/docs')).toBe('/docs');
    expect(resolveRestoredHash('#/', '/architecture')).toBe('/architecture');
    expect(resolveRestoredHash('#/dashboard', '/docs')).toBeNull();
    expect(resolveRestoredHash('', null)).toBe('/dashboard');
  });

  it('validates stored values and tolerates storage failures', () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value);
      },
    };

    expect(parseHeaderTab('/unknown')).toBeNull();
    expect(readLastActiveTab(storage)).toBeNull();

    saveLastActiveTab('/architecture', storage);
    expect(values.get(LAST_ACTIVE_TAB_STORAGE_KEY)).toBe('/architecture');
    expect(readLastActiveTab(storage)).toBe('/architecture');

    const throwingStorage = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    expect(readLastActiveTab(throwingStorage)).toBeNull();
    expect(() => saveLastActiveTab('/docs', throwingStorage)).not.toThrow();
  });
});
