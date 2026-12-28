import { describe, expect, it } from 'vitest';
import {
  LAST_ACTIVE_TAB_STORAGE_KEY,
  readLastActiveTab,
  resolveHeaderTab,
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

  it('persists valid tabs and rejects unknown values or storage failures', () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value);
      },
    };

    expect(readLastActiveTab(storage)).toBeNull();
    saveLastActiveTab('/architecture', storage);
    expect(values.get(LAST_ACTIVE_TAB_STORAGE_KEY)).toBe('/architecture');
    expect(readLastActiveTab(storage)).toBe('/architecture');

    values.set(LAST_ACTIVE_TAB_STORAGE_KEY, '/unknown');
    expect(readLastActiveTab(storage)).toBeNull();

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
