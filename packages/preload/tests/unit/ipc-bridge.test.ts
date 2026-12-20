import { beforeEach, describe, expect, it, vi } from 'vitest';

const invoke = vi.fn(async (_channel: string, _payload: unknown) => ({ success: true, data: {} }));
const on = vi.fn((_channel: string, _listener: (...args: unknown[]) => void) => {});
const removeListener = vi.fn((_channel: string, _listener: (...args: unknown[]) => void) => {});

vi.mock('electron', () => ({
  ipcRenderer: {
    invoke: (channel: string, payload: unknown) => invoke(channel, payload),
    on: (channel: string, listener: (...args: unknown[]) => void) => on(channel, listener),
    removeListener: (channel: string, listener: (...args: unknown[]) => void) =>
      removeListener(channel, listener),
  },
}));

interface TracedEnvelope {
  data: unknown;
  callOptions?: { recordSuccess?: boolean; traceId?: string };
}

describe('defineIpcBridge (Preload 通道即键桥接)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('为 invoke 组每个通道生成转发函数，通道名来自键本身', async () => {
    const { defineIpcBridge } = await import('../../src/ipc-bridge');
    const bridge = defineIpcBridge({
      invoke: ['system:ping' as never, 'config:update' as never],
      sticky: [],
      event: [],
    }) as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>;

    await bridge['system:ping'](undefined);
    const [pingChannel, pingRaw] = invoke.mock.calls.at(-1) ?? [];
    expect(pingChannel).toBe('system:ping');
    expect((pingRaw as TracedEnvelope).data).toBeUndefined();

    await bridge['config:update']({ theme: 'dark' }, { recordSuccess: false });
    const [channel, raw] = invoke.mock.calls.at(-1) ?? [];
    expect(channel).toBe('config:update');
    expect((raw as TracedEnvelope).data).toEqual({ theme: 'dark' });
    expect((raw as TracedEnvelope).callOptions).toEqual(
      expect.objectContaining({ recordSuccess: false }),
    );
  });

  it('为 sticky 组按通道建立常驻监听，挂载即得最新缓存', async () => {
    const { defineIpcBridge } = await import('../../src/ipc-bridge');
    const bridge = defineIpcBridge({
      invoke: [],
      sticky: ['config:event:changed' as never],
      event: [],
    }) as unknown as Record<string, (cb: (data: { theme: string }) => void) => () => void>;

    expect(on).toHaveBeenCalledWith('config:event:changed', expect.any(Function));

    const received: string[] = [];
    bridge['config:event:changed']((data) => received.push(data.theme));
    const listener = on.mock.calls.at(-1)?.[1] as (...args: unknown[]) => void;
    listener({}, { theme: 'dark' });

    expect(received).toEqual(['dark']);
  });

  it('为 event 组生成订阅器，取消时释放底层监听', async () => {
    const { defineIpcBridge } = await import('../../src/ipc-bridge');
    const bridge = defineIpcBridge({
      invoke: [],
      sticky: [],
      event: ['window:event:close-requested' as never],
    }) as unknown as Record<string, (cb: () => void) => () => void>;

    const dispose = bridge['window:event:close-requested'](() => {});
    expect(on).toHaveBeenCalledWith('window:event:close-requested', expect.any(Function));

    dispose();
    expect(removeListener).toHaveBeenCalledWith(
      'window:event:close-requested',
      expect.any(Function),
    );
  });
});
