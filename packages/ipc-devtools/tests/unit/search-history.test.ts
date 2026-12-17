import { describe, expect, it } from 'vitest';
import {
  IDLE_CURSOR,
  navigateHistory,
  recordSearchTerm,
} from '../../src/panel/utils/search-history';

describe('recordSearchTerm', () => {
  it('去首尾空白、忽略空串、去重并把最新放最前', () => {
    expect(recordSearchTerm(['system', 'updater'], '  updater  ')).toEqual(['updater', 'system']);
    expect(recordSearchTerm(['system'], '   ')).toEqual(['system']);
    expect(recordSearchTerm([], '')).toEqual([]);
  });

  it('超出上限时截断最旧的记录', () => {
    const history = Array.from({ length: 20 }, (_, i) => `term-${i}`);
    const next = recordSearchTerm(history, 'latest');
    expect(next).toHaveLength(20);
    expect(next[0]).toBe('latest');
    expect(next.at(-1)).toBe('term-18');
  });
});

describe('navigateHistory', () => {
  const history = ['newest', 'middle', 'oldest'];

  it('↑ 从草稿进入历史并保存草稿，到最旧后停住', () => {
    const step1 = navigateHistory(history, IDLE_CURSOR, 'draft', 'up');
    expect(step1).toEqual({
      cursor: { index: 0, draft: 'draft' },
      value: 'newest',
    });

    const step2 = navigateHistory(history, step1.cursor, 'newest', 'up');
    expect(step2.value).toBe('middle');

    const step3 = navigateHistory(history, step2.cursor, 'middle', 'up');
    expect(step3.value).toBe('oldest');

    const step4 = navigateHistory(history, step3.cursor, 'oldest', 'up');
    expect(step4.value).toBe('oldest');
    expect(step4.cursor.index).toBe(2);
  });

  it('↓ 回退到更新记录，回到最新后再按一次恢复草稿', () => {
    const browsing = { index: 2, draft: 'draft' };

    const step1 = navigateHistory(history, browsing, 'oldest', 'down');
    expect(step1.value).toBe('middle');

    const step2 = navigateHistory(history, step1.cursor, 'middle', 'down');
    expect(step2.value).toBe('newest');

    const step3 = navigateHistory(history, step2.cursor, 'newest', 'down');
    expect(step3).toEqual({ cursor: IDLE_CURSOR, value: 'draft' });
  });

  it('非浏览状态下按 ↓ 不改变输入', () => {
    expect(navigateHistory(history, IDLE_CURSOR, 'draft', 'down')).toEqual({
      cursor: IDLE_CURSOR,
      value: 'draft',
    });
  });

  it('空历史时 ↑/↓ 都不改变输入', () => {
    expect(navigateHistory([], IDLE_CURSOR, 'draft', 'up')).toEqual({
      cursor: IDLE_CURSOR,
      value: 'draft',
    });
    expect(navigateHistory([], { index: 0, draft: 'draft' }, 'x', 'down')).toEqual({
      cursor: { index: 0, draft: 'draft' },
      value: 'x',
    });
  });
});
