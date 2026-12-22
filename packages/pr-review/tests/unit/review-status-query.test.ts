import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildLatestOcrRunIdMap,
  queryClosingPrsReviewStatus,
  querySpecBranchReviewStatus,
} from '../../src/adapters/review-status-query.ts';
import * as ocrModule from '../../src/core/ocr.ts';
import * as processUtils from '../../src/utils/process.ts';

describe('buildLatestOcrRunIdMap', () => {
  it('picks the latest created_at run id per PR and ignores malformed rows', () => {
    const raw = [
      'ocr-review-result-159-1001\t2026-12-22T06:00:00Z\t1001',
      'ocr-review-result-159-1002\t2026-12-22T07:00:00Z\t1002',
      'ocr-review-result-165-2001\t2026-12-22T07:30:00Z\t2001',
      'unrelated-artifact\t2026-12-22T08:00:00Z\t9999',
      'ocr-review-result-170-bad\t2026-12-22T08:00:00Z\tnot-a-number',
    ].join('\n');

    const map = buildLatestOcrRunIdMap(raw);
    expect(map.get(159)).toBe('1002');
    expect(map.get(165)).toBe('2001');
    expect(map.has(170)).toBe(false);
    expect(map.size).toBe(2);
  });
});

describe('queryClosingPrsReviewStatus', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('skips ownerRepo and artifacts queries when no closing/* PR exists', () => {
    const probeSpy = vi.spyOn(processUtils, 'probe').mockImplementation((cmd, args) => {
      if (cmd === 'gh' && args[0] === 'pr' && args[1] === 'list') {
        return JSON.stringify([
          {
            number: 101,
            title: 'ticket 1',
            url: 'https://example.com/101',
            headRefName: 'feat/ticket-1',
            statusCheckRollup: [
              { name: 'AI Code Review', status: 'COMPLETED', conclusion: 'SUCCESS' },
            ],
          },
        ]);
      }
      throw new Error(`Unexpected command: ${cmd} ${args.join(' ')}`);
    });

    const result = queryClosingPrsReviewStatus('spec/demo');
    expect(result).toEqual([]);
    expect(probeSpy).toHaveBeenCalledTimes(1);
  });

  it('skips ownerRepo and artifacts queries when closing PR review is still pending', () => {
    const probeSpy = vi.spyOn(processUtils, 'probe').mockImplementation((cmd, args) => {
      if (cmd === 'gh' && args[0] === 'pr' && args[1] === 'list') {
        return JSON.stringify([
          {
            number: 102,
            title: 'closing fix',
            url: 'https://example.com/102',
            headRefName: 'closing/demo',
            statusCheckRollup: [{ name: 'AI Code Review', status: 'IN_PROGRESS' }],
          },
        ]);
      }
      throw new Error(`Unexpected command: ${cmd} ${args.join(' ')}`);
    });

    const result = queryClosingPrsReviewStatus('spec/demo');
    expect(result).toHaveLength(1);
    expect(result[0]?.state).toBe('in progress');
    expect(probeSpy).toHaveBeenCalledTimes(1);
  });

  it('throws an Error instead of calling process.exit when ownerRepo cannot be resolved', () => {
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('process.exit should not be called');
    }) as never);

    vi.spyOn(processUtils, 'probe').mockImplementation((cmd, args) => {
      if (cmd === 'gh' && args[0] === 'pr' && args[1] === 'list') {
        return JSON.stringify([
          {
            number: 102,
            title: 'closing fix',
            url: 'https://example.com/102',
            headRefName: 'closing/demo',
            statusCheckRollup: [
              { name: 'AI Code Review', status: 'COMPLETED', conclusion: 'SUCCESS' },
            ],
          },
        ]);
      }
      return null;
    });

    expect(() => queryClosingPrsReviewStatus('spec/demo')).toThrow('无法解析当前 Git 仓库信息');
    expect(exitSpy).not.toHaveBeenCalled();
  });
});

describe('querySpecBranchReviewStatus batching and early stop', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('fetches active artifacts once with expired filter and stops early once all PRs match', () => {
    let artifactApiCalls = 0;
    let prViewCalls = 0;
    let lastJq = '';

    vi.spyOn(processUtils, 'probe').mockImplementation((cmd, args) => {
      if (cmd === 'gh' && args[0] === '--version') return 'gh version 2.80.0';
      if (cmd === 'gh' && args[0] === 'pr' && args[1] === 'list') {
        return JSON.stringify([
          {
            number: 10,
            title: 't1',
            url: 'https://example.com/10',
            headRefName: 'feat/t1',
            statusCheckRollup: [
              { name: 'AI Code Review', status: 'COMPLETED', conclusion: 'SUCCESS' },
            ],
          },
          {
            number: 11,
            title: 'closing',
            url: 'https://example.com/11',
            headRefName: 'closing/demo',
            statusCheckRollup: [
              { name: 'AI Code Review', status: 'COMPLETED', conclusion: 'SUCCESS' },
            ],
          },
        ]);
      }
      if (cmd === 'gh' && args[0] === 'pr' && args[1] === 'view') {
        prViewCalls += 1;
        return null;
      }
      if (cmd === 'gh' && args[0] === 'repo' && args[1] === 'view') {
        return 'owner/repo';
      }
      if (cmd === 'gh' && args[0] === 'api') {
        artifactApiCalls += 1;
        lastJq = args[args.indexOf('--jq') + 1] ?? '';
        return JSON.stringify({
          count: 100,
          hasActive: true,
          lines: [
            'ocr-review-result-10-5001\t2026-12-22T06:00:00Z\t5001',
            'ocr-review-result-11-5002\t2026-12-22T06:30:00Z\t5002',
          ],
        });
      }
      return null;
    });

    vi.spyOn(ocrModule, 'fetchOcrResult').mockReturnValue({
      summary: { files_reviewed: 1, comments: 0 },
      comments: [],
    });

    const statuses = querySpecBranchReviewStatus('spec/demo');
    expect(statuses).toHaveLength(2);
    expect(prViewCalls).toBe(0);
    expect(artifactApiCalls).toBe(1);
    expect(lastJq).toContain('.expired != true');
  });

  it('stops paginating immediately when current page has no active (non-expired) artifacts', () => {
    let artifactApiCalls = 0;
    const fetchSpy = vi.spyOn(ocrModule, 'fetchOcrResult');

    vi.spyOn(processUtils, 'probe').mockImplementation((cmd, args) => {
      if (cmd === 'gh' && args[0] === '--version') return 'gh version 2.80.0';
      if (cmd === 'gh' && args[0] === 'pr' && args[1] === 'list') {
        return JSON.stringify([
          {
            number: 10,
            title: 'expired pr',
            url: 'https://example.com/10',
            headRefName: 'feat/t1',
            statusCheckRollup: [
              { name: 'AI Code Review', status: 'COMPLETED', conclusion: 'SUCCESS' },
            ],
          },
        ]);
      }
      if (cmd === 'gh' && args[0] === 'repo' && args[1] === 'view') return 'owner/repo';
      if (cmd === 'gh' && args[0] === 'api') {
        artifactApiCalls += 1;
        return JSON.stringify({ count: 100, hasActive: false, lines: [] });
      }
      return null;
    });

    const statuses = querySpecBranchReviewStatus('spec/demo');
    expect(statuses).toHaveLength(1);
    expect(statuses[0]?.state).toBe('finished with full coverage');
    expect(statuses[0]?.metrics).toBeUndefined();
    expect(artifactApiCalls).toBe(1);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
