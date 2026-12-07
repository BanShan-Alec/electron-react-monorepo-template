import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import { useIpc } from '../../src/hooks/useIpc';
import { callIpc, IpcError, subscribeIpc } from '../../src/lib/ipc';

let consoleInfo: MockInstance<typeof console.info>;
let consoleError: MockInstance<typeof console.error>;
let loggerWarn: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.stubGlobal('window', {
    __APP_ENV__: { mode: 'test' },
    api: {},
  });
  loggerWarn = vi.fn();
  vi.stubGlobal('logger', {
    error: vi.fn(),
    warn: loggerWarn,
    withTrace: vi.fn(() => ({ error: vi.fn() })),
  });
  consoleInfo = vi.spyOn(console, 'info').mockImplementation(() => {});
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  consoleInfo.mockRestore();
  consoleError.mockRestore();
  vi.unstubAllGlobals();
});

describe('callIpc payload seam', () => {
  it('passes a flattened payload as the single business argument', async () => {
    const windowState = window as unknown as { api: Record<string, unknown> };
    const service = vi.fn(async (_url: string) => ({
      success: true as const,
      data: { success: true },
    }));
    windowState.api = { shell: { openExternal: service } };

    await expect(callIpc('shell.openExternal', 'https://example.com')).resolves.toEqual({
      success: true,
    });
    expect(service).toHaveBeenCalledWith('https://example.com');
  });

  it('calls a payload-less channel with no argument at all', async () => {
    const windowState = window as unknown as { api: Record<string, unknown> };
    const service = vi.fn(async () => ({
      success: true as const,
      data: { count: 1 },
    }));
    windowState.api = { counter: { reset: service } };

    await expect(callIpc('counter.reset')).resolves.toEqual({ count: 1 });
    expect(service).toHaveBeenCalledWith(undefined);
  });

  it('keeps the dev success log when logging is not quieted', async () => {
    const windowState = window as unknown as {
      __APP_ENV__: { mode: string };
      api: Record<string, unknown>;
    };
    windowState.__APP_ENV__.mode = 'development';
    const service = vi.fn(async (_url: string) => ({
      success: true as const,
      data: { success: true },
    }));
    windowState.api = { shell: { openExternal: service } };

    await expect(callIpc('shell.openExternal', 'https://example.com')).resolves.toEqual({
      success: true,
    });
    expect(consoleInfo).toHaveBeenCalledWith(
      expect.stringContaining('[ipc] shell.openExternal ok'),
    );
  });

  it('throws an error when IPC API path format is invalid', async () => {
    await expect(callIpc('invalidPath' as never)).rejects.toThrow(
      '[callIpc] Invalid IPC API path format: "invalidPath". Expected "domain.method"',
    );
    await expect(callIpc('a.b.c' as never)).rejects.toThrow(
      '[callIpc] Invalid IPC API path format: "a.b.c". Expected "domain.method"',
    );
  });

  it('throws an error when IPC API method is not found on window.api', async () => {
    const windowState = window as unknown as { api: Record<string, unknown> };
    windowState.api = {};

    await expect(callIpc('counter.reset')).rejects.toThrow(
      '[callIpc] Unknown IPC API method for path: "counter.reset"',
    );
  });
});

describe('callIpc options seam', () => {
  it('passes recordSuccess to the service and skips the dev success log', async () => {
    const windowState = window as unknown as {
      __APP_ENV__: { mode: string };
      api: Record<string, unknown>;
    };
    windowState.__APP_ENV__.mode = 'development';
    const result = {
      platform: 'win32',
      arch: 'x64',
      cpus: [],
      totalMemory: 100,
      freeMemory: 50,
    };
    const service = vi.fn(async (_payload: unknown, options?: { recordSuccess?: boolean }) => {
      expect(options).toEqual({ recordSuccess: false });
      return { success: true as const, data: result };
    });
    windowState.api = { system: { getSystemInfo: service } };

    await expect(
      callIpc('system.getSystemInfo', undefined, { recordSuccess: false }),
    ).resolves.toBe(result);
    expect(service).toHaveBeenCalledTimes(1);
    expect(consoleInfo).not.toHaveBeenCalled();
  });

  it('pads the omitted payload so options still lands in the options slot', async () => {
    const windowState = window as unknown as { api: Record<string, unknown> };
    const received: unknown[][] = [];
    const service = (input?: { step: number }, options?: { recordSuccess?: boolean }) => {
      received.push([input, options]);
      return Promise.resolve({ success: true as const, data: { count: 7 } });
    };
    // vi.fn 包装后 length 会变成 0，这里用真实函数才能覆盖 contextBridge 包装函数的行为
    expect(service.length).toBe(2);

    windowState.api = { counter: { increment: service } };

    await expect(
      callIpc('counter.increment', undefined, { recordSuccess: false }),
    ).resolves.toEqual({ count: 7 });
    expect(received).toEqual([[undefined, { recordSuccess: false }]]);
  });

  it('omits the options slot when every option value is undefined', async () => {
    const windowState = window as unknown as { api: Record<string, unknown> };
    const service = vi.fn(async () => ({
      success: true as const,
      data: { count: 1 },
    }));
    windowState.api = { counter: { reset: service } };

    await callIpc('counter.reset', undefined, { recordSuccess: undefined });
    expect(service).toHaveBeenLastCalledWith(undefined);
  });

  it('still rejects failures when quiet-success logging is requested', async () => {
    const windowState = window as unknown as { api: Record<string, unknown> };
    const service = vi.fn(async () => ({
      success: false as const,
      error: 'not available',
      code: 'INTERNAL_ERROR',
    }));
    windowState.api = { counter: { reset: service } };

    await expect(callIpc('counter.reset', undefined, { recordSuccess: false })).rejects.toThrow(
      'not available',
    );
  });
});

describe('callIpc traceId seam', () => {
  const traceId = 'a'.repeat(32);

  it('forwards the pre-generated traceId to preload in the options slot', async () => {
    const windowState = window as unknown as { api: Record<string, unknown> };
    const service = vi.fn(
      async (_payload: unknown, options?: { traceId?: string; recordSuccess?: boolean }) => {
        expect(options).toEqual({ traceId });
        return { success: true as const, data: { message: 'pong' }, traceId };
      },
    );
    windowState.api = { system: { ping: service } };

    await expect(callIpc('system.ping', undefined, { traceId })).resolves.toEqual({
      message: 'pong',
    });
    expect(service).toHaveBeenCalledTimes(1);
  });

  it('stays quiet when the main process reuses the same trace id', async () => {
    const windowState = window as unknown as { api: Record<string, unknown> };
    const service = vi.fn(async () => ({
      success: true as const,
      data: { message: 'pong' },
      traceId,
    }));
    windowState.api = { system: { ping: service } };

    await callIpc('system.ping', undefined, { traceId });

    expect(loggerWarn).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('normalizes uppercase input instead of reporting a false drift', async () => {
    const windowState = window as unknown as { api: Record<string, unknown> };
    const service = vi.fn(async () => ({
      success: true as const,
      data: { message: 'pong' },
      traceId,
    }));
    windowState.api = { system: { ping: service } };

    await callIpc('system.ping', undefined, { traceId: traceId.toUpperCase() });

    expect(loggerWarn).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('reports a broken chain when the main process answers with another trace id', async () => {
    const windowState = window as unknown as { api: Record<string, unknown> };
    const actual = 'b'.repeat(32);
    const service = vi.fn(async () => ({
      success: true as const,
      data: { message: 'pong' },
      traceId: actual,
    }));
    windowState.api = { system: { ping: service } };

    await callIpc('system.ping', undefined, { traceId });

    expect(loggerWarn).toHaveBeenCalledTimes(1);
    expect(loggerWarn).toHaveBeenCalledWith(
      `[ipc] system.ping trace_id broken: expected ${traceId}, got ${actual}`,
      { __trace_id: actual },
    );
  });

  it('reports a broken chain on the failure envelope too', async () => {
    const windowState = window as unknown as { api: Record<string, unknown> };
    const service = vi.fn(async () => ({
      success: false as const,
      error: 'boom',
      code: 'DIVIDE_BY_ZERO',
      traceId: 'c'.repeat(32),
    }));
    windowState.api = { calculator: { calculate: service } };

    const failure = await callIpc('calculator.calculate', undefined, {
      traceId,
    }).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(IpcError);
    expect((failure as IpcError).traceId).toBe('c'.repeat(32));
    expect(loggerWarn).toHaveBeenCalledWith(expect.stringContaining('trace_id broken'), {
      __trace_id: 'c'.repeat(32),
    });
  });

  it('falls back to console.error when the logger bridge is not available', async () => {
    vi.stubGlobal('logger', undefined);
    const windowState = window as unknown as { api: Record<string, unknown> };
    const service = vi.fn(async () => ({
      success: true as const,
      data: { message: 'pong' },
      traceId: 'd'.repeat(32),
    }));
    windowState.api = { system: { ping: service } };

    await callIpc('system.ping', undefined, { traceId });

    expect(consoleError).toHaveBeenCalledWith(
      `[ipc] system.ping trace_id broken: expected ${traceId}, got ${'d'.repeat(32)}`,
    );
  });

  it('does not police the trace id when the caller did not pre-generate one', async () => {
    const windowState = window as unknown as { api: Record<string, unknown> };
    const service = vi.fn(async () => ({
      success: true as const,
      data: { message: 'pong' },
      traceId,
    }));
    windowState.api = { system: { ping: service } };

    await callIpc('system.ping');

    expect(loggerWarn).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
  });
  it('reports a broken chain when the main process answers without any trace id', async () => {
    const windowState = window as unknown as { api: Record<string, unknown> };
    const service = vi.fn(async () => ({ success: true as const, data: { message: 'pong' } }));
    windowState.api = { system: { ping: service } };

    await callIpc('system.ping', undefined, { traceId });

    expect(loggerWarn).toHaveBeenCalledWith(
      `[ipc] system.ping trace_id broken: expected ${traceId}, got <none>`,
      { __trace_id: traceId },
    );
  });

  it('logs normalized lowercase traceId when preload throws on an uppercase pre-generated id', async () => {
    const windowState = window as unknown as {
      __APP_ENV__: { mode: string };
      api: Record<string, unknown>;
    };
    windowState.__APP_ENV__.mode = 'production';
    const traceError = vi.fn();
    const withTrace = vi.fn(() => ({ error: traceError }));
    vi.stubGlobal('logger', {
      error: vi.fn(),
      warn: loggerWarn,
      withTrace,
    });
    const service = vi.fn(async () => {
      throw new Error('preload failure');
    });
    windowState.api = { system: { ping: service } };

    await expect(
      callIpc('system.ping', undefined, { traceId: traceId.toUpperCase() }),
    ).rejects.toThrow('preload failure');
    expect(withTrace).toHaveBeenCalledWith(traceId);
    expect(traceError).toHaveBeenCalledWith(expect.stringContaining('[ipc] system.ping failed'), {
      __trace_id: traceId,
    });
  });

  it('preserves required vs optional payload constraints on useIpc at compile time', () => {
    const verifyTypes = () => {
      const configGet = useIpc('config.get');
      void configGet.run();

      const configUpdate = useIpc('config.update', { recordSuccess: false });
      void configUpdate.run({ theme: 'dark' });
      // @ts-expect-error config.update 入参为必填，漏传必须在编译期报错
      void configUpdate.run();

      const openFile = useIpc('dialog.openFile');
      void openFile.run();
      void openFile.run({ title: 'Pick' });

      // @ts-expect-error hook options 严禁透传 traceId
      useIpc('system.ping', { traceId });
    };
    expect(typeof verifyTypes).toBe('function');
  });
});

describe('subscribeIpc event seam', () => {
  it('subscribes through window.api dot path and returns its unsubscribe function', () => {
    const windowState = window as unknown as { api: Record<string, unknown> };
    const unsub = vi.fn();
    let capturedCb: ((config: { theme: string }) => void) | undefined;
    windowState.api = {
      config: {
        onChanged: vi.fn((cb: (config: { theme: string }) => void) => {
          capturedCb = cb;
          return unsub;
        }),
      },
    };

    const listener = vi.fn();
    const dispose = subscribeIpc('config.onChanged', listener);
    capturedCb?.({ theme: 'dark' });

    expect(listener).toHaveBeenCalledWith({ theme: 'dark' });
    dispose();
    expect(unsub).toHaveBeenCalledTimes(1);
  });

  it('warns and returns a safe no-op unsubscribe when window.api is absent (non-Electron preview)', () => {
    const windowState = window as unknown as { api?: Record<string, unknown> };
    windowState.api = undefined;
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const dispose = subscribeIpc('config.onChanged', vi.fn());
    expect(warnSpy).toHaveBeenCalledWith(
      '[subscribeIpc] window.api not available, subscription for "config.onChanged" will be a no-op',
    );
    expect(() => dispose()).not.toThrow();
    warnSpy.mockRestore();
  });

  it('throws when path format is invalid or subscriber is missing on window.api', () => {
    const windowState = window as unknown as { api: Record<string, unknown> };
    windowState.api = { config: {} };

    expect(() => subscribeIpc('badPath' as never, vi.fn())).toThrow(
      '[subscribeIpc] Invalid IPC event path format: "badPath". Expected "domain.method"',
    );
    expect(() => subscribeIpc('config.onChanged', vi.fn())).toThrow(
      '[subscribeIpc] Unknown IPC event subscriber for path: "config.onChanged"',
    );
  });
});
