import {
  IpcRecorder,
  type IpcRecordInput,
  type SerializedPayload,
  serializePayload,
} from '@app/main/telemetry/ipc-recorder';
import {
  IPC_DEVTOOLS_BUFFER_BYTES_LIMIT,
  IPC_DEVTOOLS_BUFFER_LIMIT,
} from '@app/shared/constants/ipc-devtools';
import type { IpcRecord } from '@app/shared/types/ipc-devtools';
import { describe, expect, it, vi } from 'vitest';

function makeInput(overrides: Partial<IpcRecordInput> = {}): IpcRecordInput {
  return {
    kind: 'invoke',
    channel: 'demo:ping',
    webContentsId: 1,
    startedAt: 1_700_000_000_000,
    durationMs: 3,
    ok: true,
    request: '{"a":1}',
    response: '{"ok":true}',
    requestTruncated: false,
    responseTruncated: false,
    requestBytes: 7,
    responseBytes: 11,
    ...overrides,
  };
}

describe('IpcRecorder', () => {
  it('未启用时不记录、不分配序号（生产路径零成本）', () => {
    const recorder = new IpcRecorder();

    expect(recorder.isEnabled()).toBe(false);
    expect(recorder.record(makeInput())).toBeNull();
    expect(recorder.getHistory(1)).toEqual([]);
  });

  it('启用后按窗口分桶并分配全局自增序号', () => {
    const recorder = new IpcRecorder();
    recorder.setEnabled(true);

    const first = recorder.record(makeInput({ webContentsId: 1 }));
    const second = recorder.record(makeInput({ webContentsId: 2 }));
    const third = recorder.record(makeInput({ webContentsId: 1, channel: 'demo:pong' }));

    expect([first?.id, second?.id, third?.id]).toEqual([1, 2, 3]);
    expect(recorder.getHistory(1).map((record) => record.channel)).toEqual([
      'demo:ping',
      'demo:pong',
    ]);
    expect(recorder.getHistory(2)).toHaveLength(1);
    expect(recorder.getHistory(null)).toEqual([]);
  });

  it('getHistory 返回副本，外部改动不影响缓冲', () => {
    const recorder = new IpcRecorder();
    recorder.setEnabled(true);
    recorder.record(makeInput());

    const history = recorder.getHistory(1);
    history.length = 0;

    expect(recorder.getHistory(1)).toHaveLength(1);
  });

  it('超出条数上限时丢弃最旧记录', () => {
    const recorder = new IpcRecorder();
    recorder.setEnabled(true);

    for (let index = 0; index < IPC_DEVTOOLS_BUFFER_LIMIT + 5; index += 1) {
      recorder.record(makeInput({ request: null, response: null, channel: `ch:${index}` }));
    }

    const history = recorder.getHistory(1);
    expect(history).toHaveLength(IPC_DEVTOOLS_BUFFER_LIMIT);
    expect(history[0]?.channel).toBe('ch:5');
    expect(history.at(-1)?.channel).toBe(`ch:${IPC_DEVTOOLS_BUFFER_LIMIT + 4}`);
  });

  it('超出载荷字节上限时丢弃最旧记录', () => {
    const recorder = new IpcRecorder();
    recorder.setEnabled(true);

    // 每条 1MB 载荷：16MB 字节上限约保留 16 条
    const payload = 'x'.repeat(1024 * 1024);
    for (let index = 0; index < 20; index += 1) {
      recorder.record(makeInput({ request: payload, response: null, channel: `big:${index}` }));
    }

    const history = recorder.getHistory(1);
    const bytes = history.reduce((sum, record) => sum + (record.request?.length ?? 0), 0);
    expect(bytes).toBeLessThanOrEqual(IPC_DEVTOOLS_BUFFER_BYTES_LIMIT);
    expect(history.length).toBeLessThan(20);
    expect(history[0]?.channel).not.toBe('big:0');
  });

  it('subscribe 收到新记录，取消后不再收到；监听器抛错不影响后续记录', () => {
    const recorder = new IpcRecorder();
    recorder.setEnabled(true);

    const failing = vi.fn(() => {
      throw new Error('listener boom');
    });
    const seen: IpcRecord[] = [];
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    const unsubscribeFailing = recorder.subscribe(failing);
    const unsubscribe = recorder.subscribe((record) => seen.push(record));

    recorder.record(makeInput());
    unsubscribe();
    recorder.record(makeInput());

    expect(failing).toHaveBeenCalledTimes(2);
    expect(seen).toHaveLength(1);
    expect(consoleError).toHaveBeenCalled();

    unsubscribeFailing();
    consoleError.mockRestore();
  });

  it('clear 只清指定桶，clearAll 清空全部', () => {
    const recorder = new IpcRecorder();
    recorder.setEnabled(true);
    recorder.record(makeInput({ webContentsId: 1 }));
    recorder.record(makeInput({ webContentsId: null }));

    recorder.clear(1);
    expect(recorder.getHistory(1)).toEqual([]);
    expect(recorder.getHistory(null)).toHaveLength(1);

    recorder.clearAll();
    expect(recorder.getHistory(null)).toEqual([]);
  });
});

describe('serializePayload', () => {
  /** 这些用例都传可序列化对象，text 必为字符串；用一个窄化函数让 JSON.parse 通过类型检查 */
  function textOf(result: SerializedPayload): string {
    if (result.text === null) throw new Error('expected payload text, got null');
    return result.text;
  }

  it('常规对象按 JSON 序列化并给出字节数', () => {
    const result = serializePayload({ a: 1, b: '中文' });

    expect(result.truncated).toBe(false);
    expect(JSON.parse(textOf(result))).toEqual({ a: 1, b: '中文' });
    expect(result.bytes).toBe(Buffer.byteLength(textOf(result), 'utf8'));
  });

  it('超出上限时截断并保留截断前的字节数', () => {
    const result = serializePayload({ payload: 'x'.repeat(100) }, 20);

    expect(result.truncated).toBe(true);
    expect(result.bytes).toBeGreaterThan(20);
    expect(Buffer.byteLength(textOf(result), 'utf8')).toBeLessThanOrEqual(20);
  });

  it('循环引用标记为 [Circular] 而不抛错', () => {
    const node: Record<string, unknown> = { name: 'root' };
    node.self = node;
    node.children = [{ parent: node }];

    const result = serializePayload(node);

    expect(textOf(result)).toContain('[Circular]');
    expect(textOf(result)).toContain('root');
  });

  it('Error / bigint / 函数 / 二进制做形状化降级', () => {
    const result = serializePayload({
      err: new TypeError('bad input'),
      big: 10n,
      fn: () => 1,
      buf: new Uint8Array(8),
    });
    const parsed = JSON.parse(textOf(result)) as Record<string, Record<string, unknown>>;

    expect(parsed.err?.__type).toBe('Error');
    expect(parsed.err?.name).toBe('TypeError');
    expect(parsed.err?.message).toBe('bad input');
    expect(parsed.big).toBe('10n');
    expect(parsed.fn).toBe('[Function]');
    expect(parsed.buf?.__type).toBe('Binary');
    expect(parsed.buf?.byteLength).toBe(8);
  });

  it('无载荷（undefined）返回 null 而不是字面量 "undefined"', () => {
    const result = serializePayload(undefined);

    expect(result).toEqual({ text: null, bytes: 0, truncated: false });
  });

  it('显式 null 与「无载荷」可区分', () => {
    const result = serializePayload(null);

    expect(result.text).toBe('null');
    expect(result.bytes).toBe(4);
    expect(result.truncated).toBe(false);
  });

  it('顶层函数 / symbol 仍降级为可展示文本', () => {
    expect(serializePayload(() => 1).text).toBe('"[Function]"');
    expect(serializePayload(Symbol('x')).text).toBe('"Symbol(x)"');
  });
});
