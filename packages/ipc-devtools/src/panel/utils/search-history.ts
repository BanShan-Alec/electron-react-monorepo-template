/**
 * 过滤框的搜索历史（shell 风格 ↑/↓ 浏览）。
 *
 * 纯函数层：只处理「提交后怎么记」「上下键怎么移动游标与草稿」，
 * 持久化与输入框焦点由面板层负责。
 */

/** 历史保留条数上限 */
export const SEARCH_HISTORY_LIMIT = 20;

/** 记录一条已提交的搜索词：去首尾空白、忽略空串、去重（旧位置移除）、最新在前、截断上限 */
export function recordSearchTerm(
  history: readonly string[],
  term: string,
  limit: number = SEARCH_HISTORY_LIMIT,
): string[] {
  const normalized = term.trim();
  if (!normalized) return history.slice();
  const next = [normalized, ...history.filter((item) => item !== normalized)];
  return next.slice(0, limit);
}

export interface HistoryCursor {
  /** 当前浏览到的历史下标；null 表示不在浏览状态（正在编辑草稿） */
  index: number | null;
  /** 进入历史浏览前保存的输入草稿 */
  draft: string;
}

export const IDLE_CURSOR: HistoryCursor = { index: null, draft: '' };

export interface HistoryStep {
  cursor: HistoryCursor;
  /** 应当写回输入框的文本 */
  value: string;
}

/**
 * 按 ↑（更旧）/ ↓（更新）移动历史游标。
 *
 * - 非浏览状态按 ↑：保存当前输入为草稿，跳到最新一条（下标 0）
 * - 到最旧/最新后停住，不循环
 * - 浏览状态按 ↓ 回到最新一条再按一次：恢复草稿并退出浏览状态
 */
export function navigateHistory(
  history: readonly string[],
  cursor: HistoryCursor,
  current: string,
  direction: 'up' | 'down',
): HistoryStep {
  if (history.length === 0) return { cursor, value: current };

  if (direction === 'up') {
    if (cursor.index === null) {
      return { cursor: { index: 0, draft: current }, value: history[0] };
    }
    const index = Math.min(cursor.index + 1, history.length - 1);
    return { cursor: { ...cursor, index }, value: history[index] };
  }

  if (cursor.index === null) return { cursor, value: current };
  if (cursor.index === 0) return { cursor: IDLE_CURSOR, value: cursor.draft };
  const index = cursor.index - 1;
  return { cursor: { ...cursor, index }, value: history[index] };
}
