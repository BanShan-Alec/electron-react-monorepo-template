import {
  IPC_DEVTOOLS_PANEL_PORT,
  IPC_DEVTOOLS_WC_ID_GLOBAL,
} from '@app/shared/constants/ipc-devtools';
import type {
  IpcRecord,
  MainToPanelMessage,
  PanelToMainMessage,
} from '@app/shared/types/ipc-devtools';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ExtensionPort } from '../../chrome';

/** 面板侧最多保留的记录数（主进程缓冲上限 1000，面板留一点余量） */
const PANEL_RECORD_LIMIT = 2000;
const RECONNECT_DELAY_MS = 1000;

export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting';

export interface IpcRecordsState {
  records: IpcRecord[];
  status: ConnectionStatus;
  /** 被检查窗口的 webContents.id；读不到时为 null（只显示未归属记录） */
  webContentsId: number | null;
  identityError: string | null;
  loading: boolean;
  paused: boolean;
  setPaused: (paused: boolean) => void;
  clear: () => void;
}

/**
 * 面板数据源：身份识别 → 连 service worker → 回放历史 → 接实时推送。
 *
 * 暂停只停面板刷新（丢弃实时记录），主进程缓冲照常写；恢复时重新 hello 拉全量历史。
 */
export function useIpcRecords(): IpcRecordsState {
  const [records, setRecords] = useState<IpcRecord[]>([]);
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [webContentsId, setWebContentsId] = useState<number | null>(null);
  const [identityError, setIdentityError] = useState<string | null>(() =>
    typeof chrome === 'undefined' || !chrome.devtools?.inspectedWindow
      ? '当前页面不是 DevTools 面板上下文，无法识别被检查窗口'
      : null,
  );
  const [loading, setLoading] = useState(true);
  const [paused, setPausedState] = useState(false);

  const portRef = useRef<ExtensionPort | null>(null);
  const mapRef = useRef(new Map<number, IpcRecord>());
  const flushScheduledRef = useRef(false);
  const pausedRef = useRef(false);
  const webContentsIdRef = useRef<number | null>(null);
  const readyRef = useRef(false);

  const flush = useCallback(() => {
    flushScheduledRef.current = false;
    const all = Array.from(mapRef.current.values()).sort((a, b) => a.id - b.id);
    const trimmed =
      all.length > PANEL_RECORD_LIMIT ? all.slice(all.length - PANEL_RECORD_LIMIT) : all;
    if (trimmed.length !== all.length) {
      mapRef.current = new Map(trimmed.map((record) => [record.id, record]));
    }
    setRecords(trimmed);
  }, []);

  const scheduleFlush = useCallback(() => {
    if (flushScheduledRef.current) return;
    flushScheduledRef.current = true;
    // 高频 IPC 下合并成一帧一次渲染，避免每条记录触发整表重排
    requestAnimationFrame(flush);
  }, [flush]);

  const send = useCallback((message: PanelToMainMessage) => {
    try {
      portRef.current?.postMessage(message);
    } catch {
      /* 端口已断开：重连后由 hello 重新同步 */
    }
  }, []);

  const handleMessage = useCallback(
    (message: MainToPanelMessage) => {
      if (!message || typeof message !== 'object') return;
      const own = webContentsIdRef.current;

      switch (message.type) {
        case 'record': {
          if (pausedRef.current) return;
          const { record } = message;
          if (record.webContentsId !== own && record.webContentsId !== null) return;
          mapRef.current.set(record.id, record);
          scheduleFlush();
          return;
        }
        case 'history-begin': {
          if (message.webContentsId !== own) return;
          mapRef.current.clear();
          setLoading(true);
          scheduleFlush();
          return;
        }
        case 'history-chunk': {
          if (message.webContentsId !== own) return;
          for (const record of message.records) mapRef.current.set(record.id, record);
          scheduleFlush();
          return;
        }
        case 'history-end': {
          if (message.webContentsId !== own) return;
          setLoading(false);
          scheduleFlush();
          return;
        }
        case 'cleared': {
          if (message.webContentsId !== own) return;
          mapRef.current.clear();
          setLoading(false);
          scheduleFlush();
          return;
        }
      }
    },
    [scheduleFlush],
  );

  // 1) 读被检查窗口身份
  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.devtools?.inspectedWindow) {
      readyRef.current = true;
      return;
    }

    chrome.devtools.inspectedWindow.eval(
      `window.${IPC_DEVTOOLS_WC_ID_GLOBAL} ?? null`,
      (result, exceptionInfo) => {
        if (exceptionInfo?.isException || exceptionInfo?.isError) {
          setIdentityError(
            `读取窗口身份失败：${exceptionInfo.description ?? 'unknown'}（仅显示未归属记录）`,
          );
          webContentsIdRef.current = null;
        } else {
          webContentsIdRef.current = typeof result === 'number' ? result : null;
          if (typeof result !== 'number') {
            setIdentityError('被检查页面未注入窗口身份（仅显示未归属记录）');
          }
        }
        setWebContentsId(webContentsIdRef.current);
        readyRef.current = true;
      },
    );
  }, []);

  // 2) 连 service worker（断开后自动重连）
  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.runtime?.connect) return;

    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const connect = (): void => {
      if (disposed) return;
      const port = chrome.runtime.connect({ name: IPC_DEVTOOLS_PANEL_PORT });
      portRef.current = port;
      port.onMessage.addListener((message) => handleMessage(message as MainToPanelMessage));
      port.onDisconnect.addListener(() => {
        if (portRef.current === port) portRef.current = null;
        if (disposed) return;
        setStatus('reconnecting');
        timer = setTimeout(connect, RECONNECT_DELAY_MS);
      });
      setStatus('connected');
      send({ type: 'hello', webContentsId: webContentsIdRef.current });
    };

    const waitIdentity = (): void => {
      if (disposed) return;
      if (readyRef.current) {
        connect();
        return;
      }
      timer = setTimeout(waitIdentity, 50);
    };

    waitIdentity();

    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      portRef.current?.disconnect();
      portRef.current = null;
    };
  }, [handleMessage, send]);

  const setPaused = useCallback(
    (next: boolean) => {
      pausedRef.current = next;
      setPausedState(next);
      // 恢复时重新拉全量历史：暂停期间丢弃的实时记录仍在主进程缓冲里
      if (!next) send({ type: 'hello', webContentsId: webContentsIdRef.current });
    },
    [send],
  );

  const clear = useCallback(() => {
    mapRef.current.clear();
    setLoading(false);
    scheduleFlush();
    send({ type: 'clear', webContentsId: webContentsIdRef.current });
  }, [scheduleFlush, send]);

  return { records, status, webContentsId, identityError, loading, paused, setPaused, clear };
}
