import {
  chunkRecords,
  IpcDevtoolsBridge,
  mergeHistory,
} from '@app/main/modules/ipc-devtools/bridge';
import { IpcRecorder } from '@app/main/telemetry/ipc-recorder';
import type { IpcRecord } from '@app/shared/types/ipc-devtools';
import type { ServiceWorkerMain, Session } from 'electron';
import { describe, expect, it, vi } from 'vitest';

function record(id: number, payloadSize = 0): IpcRecord {
  const payload = payloadSize > 0 ? 'x'.repeat(payloadSize) : null;
  return {
    id,
    kind: 'invoke',
    channel: `ch:${id}`,
    webContentsId: 1,
    startedAt: id,
    durationMs: 1,
    ok: true,
    request: payload,
    response: null,
    requestTruncated: false,
    responseTruncated: false,
    requestBytes: payloadSize,
    responseBytes: 0,
  };
}

describe('mergeHistory', () => {
  it('合并本窗口与未归属两桶并按序号升序', () => {
    const own = [record(1), record(4)];
    const unattributed = [record(2), record(3)];

    expect(mergeHistory(own, unattributed).map((item) => item.id)).toEqual([1, 2, 3, 4]);
  });

  it('空输入返回空数组', () => {
    expect(mergeHistory([], [])).toEqual([]);
  });
});

describe('chunkRecords', () => {
  it('按条数上限切分', () => {
    const records = Array.from({ length: 5 }, (_, index) => record(index + 1));

    const chunks = chunkRecords(records, 2);

    expect(chunks.map((chunk) => chunk.length)).toEqual([2, 2, 1]);
  });

  it('按字节上限切分', () => {
    const records = [record(1, 10), record(2, 10), record(3, 10)];

    const chunks = chunkRecords(records, 100, 25);

    expect(chunks.map((chunk) => chunk.map((item) => item.id))).toEqual([[1, 2], [3]]);
  });

  it('单条超字节上限也独占一批（至少 1 条一批）', () => {
    const chunks = chunkRecords([record(1, 100), record(2, 1)], 100, 10);

    expect(chunks.map((chunk) => chunk.map((item) => item.id))).toEqual([[1], [2]]);
  });

  it('空输入不产生批次', () => {
    expect(chunkRecords([])).toEqual([]);
  });
});

const SCOPE = 'chrome-extension://abc/';

function makeWorker(): ServiceWorkerMain {
  return {
    scope: SCOPE,
    startTask: () => ({ end: () => {} }),
    ipc: { on: vi.fn() },
    send: vi.fn(),
  } as unknown as ServiceWorkerMain;
}

function makeSession(overrides: {
  startWorkerForScope: () => Promise<ServiceWorkerMain | null>;
  getAllRunning?: () => Record<string, { scope: string; versionId?: string }>;
  getWorkerFromVersionID?: (versionId: string) => ServiceWorkerMain | undefined;
  on?: (event: string, listener: () => void) => void;
}): Session {
  return {
    registerPreloadScript: vi.fn(),
    extensions: {
      loadExtension: vi.fn(async () => ({ name: 'IPC Inspector', url: SCOPE })),
    },
    serviceWorkers: {
      on: overrides.on ?? vi.fn(),
      startWorkerForScope: vi.fn(overrides.startWorkerForScope),
      getAllRunning: vi.fn(overrides.getAllRunning ?? (() => ({}))),
      getWorkerFromVersionID: vi.fn(overrides.getWorkerFromVersionID ?? (() => undefined)),
    },
  } as unknown as Session;
}

describe('IpcDevtoolsBridge.start', () => {
  it('worker 直接启动成功：启用记录器并开始轮询', async () => {
    const recorder = new IpcRecorder();
    const worker = makeWorker();
    const session = makeSession({ startWorkerForScope: async () => worker });

    const bridge = new IpcDevtoolsBridge({
      session,
      extensionPath: '/ext',
      extensionBridgePath: '/ext/extension-bridge.cjs',
      recorder,
      pollIntervalMs: 60_000,
    });

    await expect(bridge.start()).resolves.toBe(true);
    expect(recorder.isEnabled()).toBe(true);
    bridge.stop();
    expect(recorder.isEnabled()).toBe(false);
  });

  it('registration-completed 抢先接上 worker 时，重试循环复用它而不重复探测', async () => {
    const recorder = new IpcRecorder();
    const worker = makeWorker();
    let onRegistration: (() => void) | null = null;
    let calls = 0;

    const session = makeSession({
      on: (_event, listener) => {
        onRegistration = listener;
      },
      startWorkerForScope: async () => {
        calls += 1;
        if (calls === 1) {
          // 首启失败，但注册完成事件同步把 worker 接上
          queueMicrotask(() => onRegistration?.());
          return null;
        }
        return worker;
      },
      getAllRunning: () => ({ '1': { scope: SCOPE } }),
      getWorkerFromVersionID: () => {
        throw new TypeError(
          'Error processing argument at index 0, conversion failure from undefined',
        );
      },
    });

    const bridge = new IpcDevtoolsBridge({
      session,
      extensionPath: '/ext',
      extensionBridgePath: '/ext/extension-bridge.cjs',
      recorder,
      pollIntervalMs: 60_000,
      retryDelayMs: 5,
    });

    // 回归：旧实现在重试里对 versionId 为 undefined 的条目调 getWorkerFromVersionID，抛错后整个桥降级
    await expect(bridge.start()).resolves.toBe(true);
    expect(recorder.isEnabled()).toBe(true);
    bridge.stop();
  });

  it('worker 始终起不来：返回 false 且不启用记录器，不抛错', async () => {
    const recorder = new IpcRecorder();
    const session = makeSession({
      startWorkerForScope: async () => null,
      getAllRunning: () => ({ '1': { scope: SCOPE } }),
      getWorkerFromVersionID: () => {
        throw new TypeError('conversion failure from undefined');
      },
    });

    const bridge = new IpcDevtoolsBridge({
      session,
      extensionPath: '/ext',
      extensionBridgePath: '/ext/extension-bridge.cjs',
      recorder,
      pollIntervalMs: 60_000,
      startRetries: 1,
      retryDelayMs: 1,
    });

    await expect(bridge.start()).resolves.toBe(false);
    expect(recorder.isEnabled()).toBe(false);
    bridge.stop();
  });
});
