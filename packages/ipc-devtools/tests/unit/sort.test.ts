import type { IpcRecord } from '@app/shared/types/ipc-devtools';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SORT, nextSortState, sortRecords } from '../../src/panel/utils/sort';

function makeRecord(overrides: Partial<IpcRecord>): IpcRecord {
  return {
    id: 1,
    kind: 'invoke',
    channel: 'system:ping',
    webContentsId: 1,
    startedAt: 1_700_000_000_000,
    durationMs: 1,
    ok: true,
    request: null,
    response: null,
    requestTruncated: false,
    responseTruncated: false,
    requestBytes: 0,
    responseBytes: 0,
    ...overrides,
  };
}

describe('nextSortState', () => {
  it('同列点击反转方向，切到耗时默认降序，切回时间默认升序', () => {
    expect(nextSortState(DEFAULT_SORT, 'time')).toEqual({ field: 'time', direction: 'desc' });
    expect(nextSortState(DEFAULT_SORT, 'duration')).toEqual({
      field: 'duration',
      direction: 'desc',
    });
    expect(nextSortState({ field: 'duration', direction: 'desc' }, 'duration')).toEqual({
      field: 'duration',
      direction: 'asc',
    });
    expect(nextSortState({ field: 'duration', direction: 'asc' }, 'time')).toEqual({
      field: 'time',
      direction: 'asc',
    });
  });
});

describe('sortRecords', () => {
  const r1 = makeRecord({ id: 1, startedAt: 100, durationMs: 5 });
  const r2 = makeRecord({ id: 2, startedAt: 200, durationMs: 20 });
  const r3 = makeRecord({ id: 3, startedAt: 200, durationMs: 2 });
  const push = makeRecord({ id: 4, kind: 'push', startedAt: 150, durationMs: null });

  it('按时间升序：同毫秒按 id 升序稳定排列', () => {
    expect(
      sortRecords([r3, r1, push, r2], { field: 'time', direction: 'asc' }).map((r) => r.id),
    ).toEqual([1, 4, 2, 3]);
  });

  it('按时间降序：最新在前，同毫秒逆序', () => {
    expect(
      sortRecords([r1, r2, r3, push], { field: 'time', direction: 'desc' }).map((r) => r.id),
    ).toEqual([3, 2, 4, 1]);
  });

  it('按耗时降序：最慢在前，无耗时的 push 始终沉底', () => {
    expect(
      sortRecords([r1, push, r2, r3], { field: 'duration', direction: 'desc' }).map((r) => r.id),
    ).toEqual([2, 1, 3, 4]);
  });

  it('按耗时升序：最快在前，无耗时的 push 依然沉底', () => {
    expect(
      sortRecords([push, r2, r1, r3], { field: 'duration', direction: 'asc' }).map((r) => r.id),
    ).toEqual([3, 1, 2, 4]);
  });
});
