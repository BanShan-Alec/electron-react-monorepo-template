import type { IpcRecord } from '@app/shared/types/ipc-devtools';
import { describe, expect, it } from 'vitest';
import { matchesChannel, matchesSearchTerms, parseSearchTerms } from '../../src/panel/utils/search';

function makeRecord(overrides: Partial<IpcRecord> = {}): IpcRecord {
  return {
    id: 1,
    kind: 'invoke',
    channel: 'system:info',
    webContentsId: 1,
    startedAt: 1_700_000_000_000,
    durationMs: 1,
    ok: true,
    request: null,
    response: '{"ok":true}',
    requestTruncated: false,
    responseTruncated: false,
    requestBytes: 0,
    responseBytes: 11,
    ...overrides,
  };
}

describe('parseSearchTerms', () => {
  it('空格分词，`-` 前缀为排除项', () => {
    expect(parseSearchTerms('system -info counter')).toEqual({
      include: ['system', 'counter'],
      exclude: ['info'],
    });
  });

  it('大小写不敏感，单独一个 `-` 忽略', () => {
    expect(parseSearchTerms('  -SYSTEM  -  ')).toEqual({ include: [], exclude: ['system'] });
  });

  it('空输入得到空数组', () => {
    expect(parseSearchTerms('   ')).toEqual({ include: [], exclude: [] });
  });
});

describe('matchesSearchTerms', () => {
  const polling = makeRecord({ channel: 'system:info' });
  const other = makeRecord({ id: 2, channel: 'counter:get', traceId: 'abc123' });
  const failed = makeRecord({
    id: 3,
    channel: 'counter:add',
    ok: false,
    error: { message: 'Validation failed' },
  });

  it('无词时全部命中', () => {
    expect(matchesSearchTerms(polling, parseSearchTerms(''))).toBe(true);
  });

  it('包含项是「与」关系', () => {
    const terms = parseSearchTerms('system info');
    expect(matchesSearchTerms(polling, terms)).toBe(true);
    expect(matchesSearchTerms(other, terms)).toBe(false);
  });

  it('排除项命中即淘汰（反向筛选）', () => {
    const terms = parseSearchTerms('-info');
    expect(matchesSearchTerms(polling, terms)).toBe(false);
    expect(matchesSearchTerms(other, terms)).toBe(true);
  });

  it('排除项也匹配 traceId 与错误信息', () => {
    expect(matchesSearchTerms(other, parseSearchTerms('-abc'))).toBe(false);
    expect(matchesSearchTerms(failed, parseSearchTerms('-validation'))).toBe(false);
    expect(matchesSearchTerms(failed, parseSearchTerms('validation'))).toBe(true);
  });

  it('包含与排除同时存在时两者都要满足', () => {
    const terms = parseSearchTerms('system -info');
    expect(matchesSearchTerms(polling, terms)).toBe(false);
    expect(matchesSearchTerms(makeRecord({ channel: 'system:ping' }), terms)).toBe(true);
  });

  it('invert=true 时反转搜索条件（空搜索不反转）', () => {
    expect(matchesSearchTerms(polling, parseSearchTerms(''), true)).toBe(true);
    const terms = parseSearchTerms('system:info');
    expect(matchesSearchTerms(polling, terms, true)).toBe(false);
    expect(matchesSearchTerms(other, terms, true)).toBe(true);
  });
});

describe('matchesChannel', () => {
  const record = makeRecord({ channel: 'system:info' });
  const emptyBlocked = new Set<string>();

  it('未选通道且无屏蔽时不过滤', () => {
    expect(matchesChannel(record, new Set(), emptyBlocked)).toBe(true);
  });

  it('多选通道：命中任一已选通道即保留', () => {
    expect(matchesChannel(record, new Set(['system:info', 'system:ping']), emptyBlocked)).toBe(
      true,
    );
    expect(matchesChannel(record, new Set(['system:ping', 'counter:get']), emptyBlocked)).toBe(
      false,
    );
  });

  it('屏蔽列表：命中的通道被排除（优先于已选通道）', () => {
    const blocked = new Set(['system:info']);
    expect(matchesChannel(record, new Set(), blocked)).toBe(false);
    expect(matchesChannel(record, new Set(['system:info', 'system:ping']), blocked)).toBe(false);
    expect(
      matchesChannel(
        makeRecord({ channel: 'system:ping' }),
        new Set(['system:info', 'system:ping']),
        blocked,
      ),
    ).toBe(true);
  });
});
