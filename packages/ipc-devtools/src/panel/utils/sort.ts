import type { IpcRecord } from '@app/shared/types/ipc-devtools';

export type SortField = 'time' | 'duration';
export type SortDirection = 'asc' | 'desc';

export interface SortState {
  field: SortField;
  direction: SortDirection;
}

export const DEFAULT_SORT: SortState = { field: 'time', direction: 'asc' };

/** 切换排序列：点当前列反转方向；切到「耗时」默认降序（最慢优先），切回「时间」默认升序 */
export function nextSortState(current: SortState, field: SortField): SortState {
  if (current.field === field) {
    return { field, direction: current.direction === 'asc' ? 'desc' : 'asc' };
  }
  return { field, direction: field === 'duration' ? 'desc' : 'asc' };
}

/** 按时间或耗时排序；没有耗时的记录（如 push）在耗时排序下始终沉底 */
export function sortRecords(records: readonly IpcRecord[], sort: SortState): IpcRecord[] {
  const factor = sort.direction === 'asc' ? 1 : -1;

  return [...records].sort((a, b) => {
    if (sort.field === 'duration') {
      const da = a.durationMs;
      const db = b.durationMs;
      const aMissing = da === null || da === undefined;
      const bMissing = db === null || db === undefined;
      if (aMissing && bMissing) return a.id - b.id;
      if (aMissing) return 1;
      if (bMissing) return -1;
      if (da !== db) return (da - db) * factor;
      return a.id - b.id;
    }

    if (a.startedAt !== b.startedAt) {
      return (a.startedAt - b.startedAt) * factor;
    }
    return (a.id - b.id) * factor;
  });
}
