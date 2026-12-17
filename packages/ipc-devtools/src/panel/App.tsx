import { IPC_CHANNELS } from '@app/shared/constants/ipc-channels';
import type { IpcRecord } from '@app/shared/types/ipc-devtools';
import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { DetailPane } from './components/DetailPane';
import { RecordTable } from './components/RecordTable';
import { type KindFilter, type StatusFilter, Toolbar } from './components/Toolbar';
import { useDevtoolsTheme } from './hooks/useDevtoolsTheme';
import { useIpcRecords } from './hooks/useIpcRecords';
import { useStrictModeEnabled } from './hooks/useStrictModeEnabled';
import { formatBytes, recordBytes, recordStatus } from './utils/format';
import {
  loadFlag,
  loadNumber,
  loadStringList,
  saveFlag,
  saveNumber,
  saveStringList,
} from './utils/persist';
import { matchesChannel, matchesSearchTerms, parseSearchTerms } from './utils/search';
import { recordSearchTerm } from './utils/search-history';
import {
  DEFAULT_SORT,
  nextSortState,
  type SortField,
  type SortState,
  sortRecords,
} from './utils/sort';

const DETAIL_WIDTH_DEFAULT = 420;
const DETAIL_WIDTH_MIN = 260;
/** 详情面板最多占窗口宽度的比例，剩余留给表格 */
const DETAIL_WIDTH_MAX_RATIO = 0.7;

function matchesStatus(record: IpcRecord, filter: StatusFilter): boolean {
  if (filter === 'all') return true;
  const status = recordStatus(record);
  return status === 'failed' || status === 'undelivered';
}

/** 焦点在输入控件里时不抢键盘（方向键留给光标 / 下拉） */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName);
}

/** 面板主体：两行工具栏 + 可排序请求列表 + 按需展开详情 + 底部状态栏 */
export function App(): React.JSX.Element {
  useDevtoolsTheme();
  const strictMode = useStrictModeEnabled();

  const { records, status, webContentsId, identityError, loading, paused, setPaused, clear } =
    useIpcRecords();

  const [search, setSearch] = useState('');
  const [invertSearch, setInvertSearchState] = useState(() => loadFlag('invertSearch', false));
  const [filterOpen, setFilterOpenState] = useState(() => loadFlag('filterOpen', true));
  const [selectedChannels, setSelectedChannelsState] = useState<string[]>(() =>
    loadStringList('selectedChannels'),
  );
  const [blockedChannels, setBlockedChannelsState] = useState<string[]>(() =>
    loadStringList('blockedChannels'),
  );
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [hidePayloads, setHidePayloadsState] = useState(() => loadFlag('hidePayloads', false));
  const [showLogs, setShowLogsState] = useState(() => loadFlag('showLogs', false));
  const [showUnattributed, setShowUnattributedState] = useState(() =>
    loadFlag('showUnattributed', true),
  );
  const [hideUnrecordedSuccess, setHideUnrecordedSuccessState] = useState(() =>
    loadFlag('hideUnrecordedSuccess', false),
  );
  const [searchHistory, setSearchHistory] = useState<string[]>(() =>
    loadStringList('searchHistory'),
  );
  const [sort, setSort] = useState<SortState>(DEFAULT_SORT);
  const [detailWidth, setDetailWidthState] = useState(() =>
    loadNumber('detailWidth', DETAIL_WIDTH_DEFAULT),
  );
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const setInvertSearch = useCallback((value: boolean) => {
    setInvertSearchState(value);
    saveFlag('invertSearch', value);
  }, []);
  const setFilterOpen = useCallback((value: boolean) => {
    setFilterOpenState(value);
    saveFlag('filterOpen', value);
  }, []);
  const setSelectedChannels = useCallback((updater: (prev: string[]) => string[]) => {
    setSelectedChannelsState((prev) => {
      const next = updater(prev);
      saveStringList('selectedChannels', next);
      return next;
    });
  }, []);
  const setBlockedChannels = useCallback((updater: (prev: string[]) => string[]) => {
    setBlockedChannelsState((prev) => {
      const next = updater(prev);
      saveStringList('blockedChannels', next);
      return next;
    });
  }, []);
  const setHidePayloads = useCallback((value: boolean) => {
    setHidePayloadsState(value);
    saveFlag('hidePayloads', value);
  }, []);
  const setShowLogs = useCallback((value: boolean) => {
    setShowLogsState(value);
    saveFlag('showLogs', value);
  }, []);
  const setShowUnattributed = useCallback((value: boolean) => {
    setShowUnattributedState(value);
    saveFlag('showUnattributed', value);
  }, []);
  const setHideUnrecordedSuccess = useCallback((value: boolean) => {
    setHideUnrecordedSuccessState(value);
    saveFlag('hideUnrecordedSuccess', value);
  }, []);
  const commitSearch = useCallback((term: string) => {
    setSearchHistory((prev) => {
      const next = recordSearchTerm(prev, term);
      if (next.length === prev.length && next.every((item, index) => item === prev[index])) {
        return prev;
      }
      return next;
    });
  }, []);

  useEffect(() => {
    saveStringList('searchHistory', searchHistory);
  }, [searchHistory]);
  const setDetailWidth = useCallback((value: number) => {
    setDetailWidthState(value);
    saveNumber('detailWidth', value);
  }, []);

  const blockedSet = useMemo(() => new Set(blockedChannels), [blockedChannels]);
  const selectedChannelSet = useMemo(() => new Set(selectedChannels), [selectedChannels]);

  const toggleChannel = useCallback(
    (target: string) => {
      setSelectedChannels((prev) =>
        prev.includes(target) ? prev.filter((item) => item !== target) : [...prev, target].sort(),
      );
    },
    [setSelectedChannels],
  );

  const clearChannels = useCallback(() => {
    setSelectedChannels(() => []);
  }, [setSelectedChannels]);

  const blockChannel = useCallback(
    (target: string) => {
      setBlockedChannels((prev) => (prev.includes(target) ? prev : [...prev, target].sort()));
      setSelectedChannels((prev) => prev.filter((item) => item !== target));
    },
    [setBlockedChannels, setSelectedChannels],
  );

  const unblockChannel = useCallback(
    (target: string) => {
      setBlockedChannels((prev) => prev.filter((item) => item !== target));
    },
    [setBlockedChannels],
  );

  const focusChannel = useCallback(
    (target: string) => {
      unblockChannel(target);
      setSelectedChannels(() => [target]);
      setFilterOpen(true);
    },
    [setFilterOpen, setSelectedChannels, unblockChannel],
  );

  const channels = useMemo(() => {
    const set = new Set<string>();
    for (const record of records) {
      if (!blockedSet.has(record.channel)) set.add(record.channel);
    }
    for (const ch of selectedChannels) {
      if (!blockedSet.has(ch)) set.add(ch);
    }
    return Array.from(set).sort();
  }, [records, selectedChannels, blockedSet]);

  // 输入框本身跟高优先级的 search 即时回显；过滤/排序/渲染降级为可打断的过渡更新，
  // 快速输入或 ↑/↓ 快切历史时 React 会丢弃中间结果，只渲染最后一次。
  const deferredSearch = useDeferredValue(search);
  const filtering = search !== deferredSearch;
  const terms = useMemo(() => parseSearchTerms(deferredSearch), [deferredSearch]);

  const filtered = useMemo(
    () =>
      records.filter((record) => {
        if (!showLogs && record.channel === IPC_CHANNELS.DIAGNOSTICS_LOG) return false;
        if (!showUnattributed && record.webContentsId === null) return false;
        if (hideUnrecordedSuccess && record.recordSuccess === false) return false;
        if (!matchesChannel(record, selectedChannelSet, blockedSet)) return false;
        if (kindFilter !== 'all' && record.kind !== kindFilter) return false;
        if (!matchesStatus(record, statusFilter)) return false;
        return matchesSearchTerms(record, terms, invertSearch);
      }),
    [
      records,
      terms,
      invertSearch,
      selectedChannelSet,
      blockedSet,
      statusFilter,
      kindFilter,
      showLogs,
      showUnattributed,
      hideUnrecordedSuccess,
    ],
  );

  const sorted = useMemo(() => sortRecords(filtered, sort), [filtered, sort]);

  const handleSortChange = useCallback((field: SortField) => {
    setSort((prev) => nextSortState(prev, field));
  }, []);

  const totalFilteredBytes = useMemo(() => {
    let sum = 0;
    for (const record of sorted) sum += recordBytes(record);
    return sum;
  }, [sorted]);

  const selected = useMemo(
    () =>
      selectedId === null ? null : (sorted.find((record) => record.id === selectedId) ?? null),
    [sorted, selectedId],
  );

  const selectRelative = useCallback(
    (delta: number) => {
      if (sorted.length === 0) return;
      const index = sorted.findIndex((record) => record.id === selectedId);
      const next =
        index === -1
          ? delta > 0
            ? 0
            : sorted.length - 1
          : Math.min(sorted.length - 1, Math.max(0, index + delta));
      const target = sorted[next];
      if (target) setSelectedId(target.id);
    },
    [sorted, selectedId],
  );

  useEffect(() => {
    if (selectedId === null) return;
    const row = document.querySelector<HTMLElement>(`tr[data-record-id="${selectedId}"]`);
    row?.scrollIntoView({ block: 'nearest' });
  }, [selectedId]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTypingTarget(event.target)) {
        if (event.key === 'Escape' && event.target instanceof HTMLElement) event.target.blur();
        return;
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        selectRelative(1);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        selectRelative(-1);
      } else if (event.key === 'Escape') {
        setSelectedId(null);
      } else if (event.key === '/') {
        event.preventDefault();
        setFilterOpen(true);
        requestAnimationFrame(() => {
          document.querySelector<HTMLInputElement>('input.search')?.focus();
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectRelative, setFilterOpen]);

  const clampDetailWidth = useCallback((value: number): number => {
    const maxWidth = Math.max(
      DETAIL_WIDTH_MIN,
      Math.floor(window.innerWidth * DETAIL_WIDTH_MAX_RATIO),
    );
    return Math.min(maxWidth, Math.max(DETAIL_WIDTH_MIN, value));
  }, []);

  const startResize = useCallback(
    (event: React.PointerEvent<HTMLButtonElement>) => {
      event.preventDefault();
      const startX = event.clientX;
      const startWidth = detailWidth;
      let latest = startWidth;

      const onMove = (move: PointerEvent): void => {
        latest = clampDetailWidth(startWidth + (startX - move.clientX));
        setDetailWidthState(latest);
      };
      const controller = new AbortController();
      const onUp = (): void => {
        controller.abort();
        saveNumber('detailWidth', latest);
      };
      window.addEventListener('pointermove', onMove, {
        signal: controller.signal,
      });
      window.addEventListener('pointerup', onUp, { signal: controller.signal });
      window.addEventListener('pointercancel', onUp, {
        signal: controller.signal,
      });
    },
    [clampDetailWidth, detailWidth],
  );

  const resetDetailWidth = useCallback(
    () => setDetailWidth(DETAIL_WIDTH_DEFAULT),
    [setDetailWidth],
  );

  const resizeByKey = useCallback(
    (event: React.KeyboardEvent<HTMLButtonElement>) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      setDetailWidth(clampDetailWidth(detailWidth + (event.key === 'ArrowLeft' ? 16 : -16)));
    },
    [clampDetailWidth, detailWidth, setDetailWidth],
  );

  const filterTrace = useCallback(
    (traceId: string) => {
      setSearch(traceId);
      setInvertSearch(false);
      setFilterOpen(true);
    },
    [setFilterOpen, setInvertSearch],
  );

  return (
    <div className="app">
      <Toolbar
        search={search}
        onSearchChange={setSearch}
        invertSearch={invertSearch}
        onInvertSearchChange={setInvertSearch}
        filterOpen={filterOpen}
        onToggleFilterOpen={() => setFilterOpen(!filterOpen)}
        selectedChannels={selectedChannels}
        onToggleChannel={toggleChannel}
        onClearChannels={clearChannels}
        channels={channels}
        blockedChannels={blockedChannels}
        onUnblockChannel={unblockChannel}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        kindFilter={kindFilter}
        onKindFilterChange={setKindFilter}
        hidePayloads={hidePayloads}
        onHidePayloadsChange={setHidePayloads}
        showLogs={showLogs}
        onShowLogsChange={setShowLogs}
        showUnattributed={showUnattributed}
        onShowUnattributedChange={setShowUnattributed}
        hideUnrecordedSuccess={hideUnrecordedSuccess}
        onHideUnrecordedSuccessChange={setHideUnrecordedSuccess}
        searchHistory={searchHistory}
        onSearchCommit={commitSearch}
        strictMode={strictMode}
        paused={paused}
        onTogglePause={() => setPaused(!paused)}
        onClear={() => {
          setSelectedId(null);
          clear();
        }}
        status={status}
        loading={loading}
      />

      {identityError ? <div className="banner">{identityError}</div> : null}

      <div className="body">
        <RecordTable
          records={sorted}
          totalCount={records.length}
          paused={paused}
          selectedId={selected?.id ?? null}
          hidePayloads={hidePayloads}
          sort={sort}
          onSortChange={handleSortChange}
          onSelect={setSelectedId}
          onFilterTrace={filterTrace}
          onBlockChannel={blockChannel}
          onFocusChannel={focusChannel}
        />
        {selected ? (
          <>
            <button
              type="button"
              className="detail-resizer"
              aria-label="调整详情面板宽度"
              title="拖拽调整宽度，双击恢复默认（聚焦后可用 ←/→ 微调）"
              onPointerDown={startResize}
              onDoubleClick={resetDetailWidth}
              onKeyDown={resizeByKey}
            />
            <DetailPane
              key={selected.id}
              record={selected}
              hidePayloads={hidePayloads}
              width={detailWidth}
              onClose={() => setSelectedId(null)}
            />
          </>
        ) : null}
      </div>

      <footer className="footer">
        <span className="footer-stats">
          显示 {sorted.length} / {records.length} 条{filtering ? ' · 过滤中…' : ''} ·{' '}
          {hidePayloads ? '载荷已隐藏' : formatBytes(totalFilteredBytes)} ·{' '}
          {webContentsId === null ? '窗口身份未知' : `webContents #${webContentsId}`} ·
          载荷仅驻留内存
        </span>
        <span className="shortcuts">↑/↓ 切换 · / 过滤 · 右键屏蔽通道 · Esc 关闭详情</span>
      </footer>
    </div>
  );
}
