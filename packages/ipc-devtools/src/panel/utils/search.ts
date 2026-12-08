import type { IpcRecord } from '@app/shared/types/ipc-devtools';

export interface SearchTerms {
  include: string[];
  exclude: string[];
}

/**
 * 解析搜索框：空格分词，`-term` 为排除项（Chrome Network 惯例），其余为包含项。
 * 多个包含项是「与」关系；单独一个 `-` 忽略。
 */
export function parseSearchTerms(search: string): SearchTerms {
  const include: string[] = [];
  const exclude: string[] = [];

  for (const raw of search.trim().toLowerCase().split(/\s+/)) {
    if (!raw) continue;
    if (raw.startsWith('-')) {
      const term = raw.slice(1);
      if (term) exclude.push(term);
      continue;
    }
    include.push(raw);
  }

  return { include, exclude };
}

/** 单个词命中：通道 / traceId / 错误信息任一包含即可 */
export function matchesTerm(record: IpcRecord, term: string): boolean {
  return (
    record.channel.toLowerCase().includes(term) ||
    (record.traceId?.toLowerCase().includes(term) ?? false) ||
    (record.error?.message.toLowerCase().includes(term) ?? false)
  );
}

/** 全部包含项命中且没有排除项命中；invert 为 true 时反转整个搜索表达式结果 */
export function matchesSearchTerms(record: IpcRecord, terms: SearchTerms, invert = false): boolean {
  const hasTerms = terms.include.length > 0 || terms.exclude.length > 0;
  if (!hasTerms) return true;
  const hit =
    terms.include.every((term) => matchesTerm(record, term)) &&
    !terms.exclude.some((term) => matchesTerm(record, term));
  return invert ? !hit : hit;
}

/** 通道过滤：被屏蔽列表优先排除；selectedChannels 非空时仅保留其中任一通道 */
export function matchesChannel(
  record: IpcRecord,
  selectedChannels: ReadonlySet<string>,
  blockedChannels: ReadonlySet<string>,
): boolean {
  if (blockedChannels.has(record.channel)) return false;
  if (selectedChannels.size === 0) return true;
  return selectedChannels.has(record.channel);
}
