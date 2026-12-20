import { APP_ENV } from '@app/shared/constants/env';
import { IPC_CHANNELS } from '@app/shared/constants/ipc-channels';
import { generateTraceId } from '@app/shared/utils/w3c-trace-context';
import { t } from '@lingui/core/macro';
import { App } from 'antd';
import { useState } from 'react';
import { useManualRequest } from '@/hooks/useManualRequest';
import type { IpcApiData } from '@/lib/ipc';
import { callIpc, IpcError } from '@/lib/ipc';
import { formatPayload } from '../format-payload';

/** system:ping 的返回体：演示展示渲染端真正拿到的那份 data */
export type PingData = IpcApiData<typeof IPC_CHANNELS.SYSTEM_PING>;

/** 跨进程调用演示的 ViewModel：四种呈现态共用同一容器，页面不抖动 */
export interface TraceDemoViewModel {
  loading: boolean;
  status: 'idle' | 'success' | 'failure';
  /** 成功侧：渲染端解包后的 data（等宽文本，已降级处理不可序列化返回体） */
  json: string | undefined;
  /** 成败两侧都有：成功侧是调用点自己造的号，失败侧以 IpcError 回传的为准 */
  traceId: string | undefined;
  /** 失败文案：错误消息 + 语义化 code（若主进程给了） */
  failureText: string | undefined;
  /** 渲染端往返耗时（发起前到解包后），本页自己计时 */
  durationMs: number | undefined;
  run: () => void;
  /** 尚未发起过就跑一次，跑过（成功或失败）什么都不做：供视图切换时替用户点首次 */
  runIfIdle: () => void;
}

/**
 * 架构说明域 ViewModel：一次真实 IPC 调用的现场演示 + 文本复制。
 * 页面只做呈现，调用、计时、traceId 生成与日志全部收口在这里。
 */
export function useArchitecture() {
  const { message } = App.useApp();
  const [mintedTraceId, setMintedTraceId] = useState<string>();
  const [durationMs, setDurationMs] = useState<number>();

  // 这一站要实证的是「同一 trace_id 贯穿渲染端→preload→主进程」：id 由调用点自己生成、
  // 发起前就上屏（不必等返回），再经 callIpc 的 options 交给 preload 复用。
  // 一次点击一个 id——复用一个 id 发多次请求会在主进程造出并列的多条根链路。
  const {
    runAsync: runPing,
    loading,
    data,
    error,
  } = useManualRequest(async () => {
    const traceId = generateTraceId();
    setMintedTraceId(traceId);
    // dev 下把号打进 DevTools：页面上的 traceId 可直接拿去检索主进程日志
    if (window.__APP_ENV__?.mode === APP_ENV.DEVELOPMENT) {
      console.info('[trace-demo] system:ping traceId', traceId);
    }
    const startedAt = performance.now();
    try {
      return await callIpc(IPC_CHANNELS.SYSTEM_PING, undefined, { traceId });
    } finally {
      setDurationMs(Math.round((performance.now() - startedAt) * 10) / 10);
    }
  });

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      message.success(t`traceId 已复制`);
    } catch {
      message.error(t`复制失败`);
    }
  };

  // 数据转换 / 派生：呈现态由「抛错优先」裁定——抛错时 ahooks 仍保留上一次成功的 data，必须让路
  const ipcError = error instanceof IpcError ? error : undefined;
  const status: TraceDemoViewModel['status'] =
    error !== undefined ? 'failure' : data !== undefined ? 'success' : 'idle';
  const failureMessage =
    error === undefined ? undefined : error instanceof Error ? error.message : String(error);
  const failureText =
    failureMessage === undefined
      ? undefined
      : `${failureMessage}${ipcError?.code ? `（${ipcError.code}）` : ''}`;
  const traceId = ipcError?.traceId ?? mintedTraceId;

  // ahooks 把错误写进 error 状态后仍会 rethrow：不吞掉就是 unhandledrejection（页面已呈现失败，无需再抛）
  const run = () => {
    runPing().catch(() => undefined);
  };

  const traceDemo: TraceDemoViewModel = {
    loading,
    status,
    // 失败时 ahooks 仍留着上一次成功的 data：不按 status 过滤就会「失败文案 + 上一次成功的 data」同屏
    json: status === 'success' && data !== undefined ? formatPayload(data) : undefined,
    traceId,
    failureText,
    durationMs,
    run,
    runIfIdle: () => {
      if (status === 'idle' && !loading) run();
    },
  };

  return { traceDemo, copyText };
}
