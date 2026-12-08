import {
  IPC_DEVTOOLS_BUFFER_BYTES_LIMIT,
  IPC_DEVTOOLS_BUFFER_LIMIT,
  IPC_DEVTOOLS_PAYLOAD_LIMIT_BYTES,
} from '@app/shared/constants/ipc-devtools';
import type { IpcRecord } from '@app/shared/types/ipc-devtools';

/** 已序列化的载荷：文本 + 截断前字节数 + 是否被截断 */
export interface SerializedPayload {
  /**
   * null 表示「根本没有载荷」（入参为 undefined，或顶层值无法 JSON 化）。
   * 面板据此显示「无入参 / 无出参」，而不是回填字面量 undefined——后者会被误读成真实数据。
   */
  text: string | null;
  bytes: number;
  truncated: boolean;
}

/** 记录器入参：与 IpcRecord 相同，仅 id 由记录器分配 */
export type IpcRecordInput = Omit<IpcRecord, 'id'>;

export type IpcRecordListener = (record: IpcRecord) => void;

interface Bucket {
  records: IpcRecord[];
  /** 载荷字符数近似值，用于字节上限淘汰 */
  bytes: number;
}

function isBinaryView(value: unknown): value is ArrayBufferView | ArrayBuffer {
  return value instanceof ArrayBuffer || ArrayBuffer.isView(value);
}

/**
 * 循环引用安全的 JSON 序列化：调试面板要能吞下任意业务对象，
 * 因此对 Error / 二进制 / bigint / 函数做形状化降级，循环引用标记为 [Circular]。
 */
function safeStringify(value: unknown): string | undefined {
  const ancestors: object[] = [];
  const text = JSON.stringify(value, function (this: unknown, _key: string, raw: unknown): unknown {
    if (typeof raw === 'bigint') return `${raw}n`;
    if (typeof raw === 'function') return '[Function]';
    if (typeof raw === 'symbol') return String(raw);
    if (raw instanceof Error) {
      return { __type: 'Error', name: raw.name, message: raw.message, stack: raw.stack };
    }
    if (isBinaryView(raw)) {
      return { __type: 'Binary', byteLength: raw.byteLength };
    }
    if (typeof raw === 'object' && raw !== null) {
      // this 为当前持有者：回退到它即可维护「祖先链」，只把真正的环判为 [Circular]
      while (ancestors.length > 0 && ancestors[ancestors.length - 1] !== this) {
        ancestors.pop();
      }
      if (ancestors.includes(raw)) return '[Circular]';
      ancestors.push(raw);
    }
    return raw;
  });
  // JSON.stringify 对 undefined 返回 undefined（不是字符串）；其余形状化降级都产出合法 JSON 文本
  return text;
}

/** 把任意值序列化为面板可展示的文本，超出 limit 字节时截断并标记 */
export function serializePayload(
  value: unknown,
  limit: number = IPC_DEVTOOLS_PAYLOAD_LIMIT_BYTES,
): SerializedPayload {
  let text: string | undefined;
  try {
    text = safeStringify(value);
  } catch (err) {
    text = `[unserializable] ${err instanceof Error ? err.message : String(err)}`;
  }

  // 没有载荷：给面板 null，让它显示「无入参 / 无出参」占位，而不是 9 字节的 "undefined"
  if (text === undefined) {
    return { text: null, bytes: 0, truncated: false };
  }

  const bytes = Buffer.byteLength(text, 'utf8');
  if (bytes <= limit) {
    return { text, bytes, truncated: false };
  }
  return {
    text: Buffer.from(text, 'utf8').subarray(0, limit).toString('utf8'),
    bytes,
    truncated: true,
  };
}

/**
 * IPC 调试记录器（dev-only）
 *
 * 按 webContents.id 分桶的环形缓冲：面板打开时先回放历史，再接实时推送。
 * 未启用时 record() 立即返回，不做任何序列化与内存分配——生产路径零成本。
 */
export class IpcRecorder {
  private enabled = false;
  private seq = 0;
  private readonly buckets = new Map<number | null, Bucket>();
  private readonly listeners = new Set<IpcRecordListener>();

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  /** 记录一条 IPC；未启用时返回 null */
  public record(input: IpcRecordInput): IpcRecord | null {
    if (!this.enabled) return null;

    const record: IpcRecord = { ...input, id: ++this.seq };
    const bucket = this.getBucket(record.webContentsId);
    bucket.records.push(record);
    bucket.bytes += (record.request?.length ?? 0) + (record.response?.length ?? 0);

    while (
      bucket.records.length > IPC_DEVTOOLS_BUFFER_LIMIT ||
      bucket.bytes > IPC_DEVTOOLS_BUFFER_BYTES_LIMIT
    ) {
      const dropped = bucket.records.shift();
      if (!dropped) break;
      bucket.bytes -= (dropped.request?.length ?? 0) + (dropped.response?.length ?? 0);
    }
    if (bucket.bytes < 0) bucket.bytes = 0;

    for (const listener of this.listeners) {
      try {
        listener(record);
      } catch (err) {
        console.error('[IpcRecorder] listener error:', err);
      }
    }
    return record;
  }

  /** 取某个窗口（null 为无法归属的记录）的历史副本 */
  public getHistory(webContentsId: number | null): IpcRecord[] {
    return this.buckets.get(webContentsId)?.records.slice() ?? [];
  }

  public clear(webContentsId: number | null): void {
    this.buckets.delete(webContentsId);
  }

  public clearAll(): void {
    this.buckets.clear();
  }

  public subscribe(listener: IpcRecordListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private getBucket(webContentsId: number | null): Bucket {
    let bucket = this.buckets.get(webContentsId);
    if (!bucket) {
      bucket = { records: [], bytes: 0 };
      this.buckets.set(webContentsId, bucket);
    }
    return bucket;
  }
}

let recorderInstance: IpcRecorder | null = null;

export function getIpcRecorder(): IpcRecorder {
  if (!recorderInstance) {
    recorderInstance = new IpcRecorder();
  }
  return recorderInstance;
}
