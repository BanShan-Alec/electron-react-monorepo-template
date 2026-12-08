import type { IpcRecord } from '@app/shared/types/ipc-devtools';

const UNITS = ['B', 'KB', 'MB', 'GB'];

/** 字节数 → 人类可读（面板载荷上限 256KB，缓冲上限 16MB） */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = unit === 0 ? 0 : value >= 100 ? 0 : 1;
  return `${value.toFixed(digits)} ${UNITS[unit]}`;
}

/** 耗时：亚毫秒保留两位，其余保留一位；null 表示主进程内无耗时（push） */
export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '—';
  if (ms < 1) return `${ms.toFixed(2)} ms`;
  if (ms < 1000) return `${ms.toFixed(1)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

/** epoch 毫秒 → HH:MM:SS.mmm */
export function formatTime(epochMs: number): string {
  const date = new Date(epochMs);
  const pad = (value: number, length = 2): string => String(value).padStart(length, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(
    date.getMilliseconds(),
    3,
  )}`;
}

/** 载荷文本 → 缩进 JSON；解析失败（截断 / 非 JSON）时原样返回 */
export function prettyJson(text: string | null): string {
  if (text === null) return '';
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

export function recordBytes(record: IpcRecord): number {
  return record.requestBytes + record.responseBytes;
}

export type RecordStatus = 'ok' | 'failed' | 'undelivered' | 'pushed';

export function recordStatus(record: IpcRecord): RecordStatus {
  if (record.kind === 'push') return record.delivered === false ? 'undelivered' : 'pushed';
  return record.ok ? 'ok' : 'failed';
}

export const STATUS_LABEL: Record<RecordStatus, string> = {
  ok: '成功',
  failed: '失败',
  undelivered: '未送达',
  pushed: '已推送',
};

/** 窗口列：优先窗口注册名，退化到 webContents.id */
export function formatWindow(record: IpcRecord): string {
  if (record.windowName) return record.windowName;
  if (record.webContentsId === null) return '未归属';
  return `wc#${record.webContentsId}`;
}
