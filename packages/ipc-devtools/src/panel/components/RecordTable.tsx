import type { IpcRecord } from '@app/shared/types/ipc-devtools';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { copyText } from '../utils/clipboard';
import {
  formatBytes,
  formatDuration,
  formatTime,
  formatWindow,
  recordBytes,
  recordStatus,
  STATUS_LABEL,
} from '../utils/format';
import type { SortField, SortState } from '../utils/sort';

interface ContextMenuState {
  x: number;
  y: number;
  record: IpcRecord;
}

interface DurationCellProps {
  record: IpcRecord;
  maxDurationMs: number;
}

function DurationCell({ record, maxDurationMs }: DurationCellProps): React.JSX.Element {
  if (record.durationMs === null || record.durationMs === undefined) {
    return <td className="num duration-cell">—</td>;
  }

  const total = Math.max(0, record.durationMs);
  const scale = maxDurationMs > 0 ? Math.min(100, (total / maxDurationMs) * 100) : 0;
  const barPct = total > 0 ? Math.max(3, scale) : 0;

  let validatePct = 0;
  let handlerPct = barPct;
  let tooltip = `总耗时 ${formatDuration(total)}`;

  if (record.timings && record.timings.totalMs > 0) {
    const vRatio = Math.max(0, Math.min(1, record.timings.validateMs / record.timings.totalMs));
    const hRatio = Math.max(
      0,
      Math.min(1 - vRatio, record.timings.handlerMs / record.timings.totalMs),
    );
    validatePct = barPct * vRatio;
    handlerPct = Math.max(0, barPct * hRatio);
    tooltip = `总耗时 ${formatDuration(record.timings.totalMs)}（校验 ${formatDuration(
      record.timings.validateMs,
    )} · handler ${formatDuration(record.timings.handlerMs)}）`;
  }

  return (
    <td className="num duration-cell" title={tooltip}>
      <span className="duration-wrap">
        <span className="duration-text">{formatDuration(total)}</span>
        <span className="waterfall-track" aria-hidden="true">
          {validatePct > 0 ? (
            <span className="waterfall-validate" style={{ width: `${validatePct.toFixed(1)}%` }} />
          ) : null}
          {handlerPct > 0 ? (
            <span
              className={
                record.ok ? 'waterfall-handler' : 'waterfall-handler waterfall-handler-fail'
              }
              style={{ width: `${handlerPct.toFixed(1)}%` }}
            />
          ) : null}
        </span>
      </span>
    </td>
  );
}

interface RowProps {
  record: IpcRecord;
  selected: boolean;
  hidePayloads: boolean;
  maxDurationMs: number;
  onSelect: (id: number) => void;
  onFilterTrace: (traceId: string) => void;
  onContextMenu: (event: React.MouseEvent<HTMLTableRowElement>, record: IpcRecord) => void;
}

const Row = memo(function Row({
  record,
  selected,
  hidePayloads,
  maxDurationMs,
  onSelect,
  onFilterTrace,
  onContextMenu,
}: RowProps): React.JSX.Element {
  const status = recordStatus(record);

  return (
    <tr
      className={selected ? 'row selected' : 'row'}
      data-record-id={record.id}
      onClick={() => onSelect(record.id)}
      onContextMenu={(event) => onContextMenu(event, record)}
      aria-selected={selected}
    >
      <td className="num">{record.id}</td>
      <td className="mono">{formatTime(record.startedAt)}</td>
      <td>
        <span className={`kind kind-${record.kind}`}>{record.kind}</span>
      </td>
      <td className="channel" title={record.channel}>
        <span className="channel-name">{record.channel}</span>
        {record.recordSuccess === false ? (
          <span className="badge" title="成功响应未记录（recordSuccess: false）">
            ⊘
          </span>
        ) : null}
        {record.callerTraceId ? (
          <span className="badge" title="调用方主动传入 traceId（callOptions.traceId）">
            T
          </span>
        ) : null}
        {record.traced === false ? (
          <span className="badge" title="该通道未创建 span">
            ∅
          </span>
        ) : null}
      </td>
      <td>{formatWindow(record)}</td>
      <td>
        <span className={`state state-${status}`}>{STATUS_LABEL[status]}</span>
      </td>
      <DurationCell record={record} maxDurationMs={maxDurationMs} />
      {hidePayloads ? null : <td className="num">{formatBytes(recordBytes(record))}</td>}
      <td className="mono trace">
        {record.traceId ? (
          <button
            type="button"
            className="link"
            title={`按该 traceId 过滤：${record.traceId}`}
            onClick={(event) => {
              event.stopPropagation();
              onFilterTrace(record.traceId as string);
            }}
          >
            {record.traceId.slice(0, 6)}
          </button>
        ) : (
          '—'
        )}
      </td>
    </tr>
  );
});

export interface RecordTableProps {
  records: IpcRecord[];
  totalCount: number;
  paused: boolean;
  selectedId: number | null;
  hidePayloads: boolean;
  sort: SortState;
  onSortChange: (field: SortField) => void;
  onSelect: (id: number) => void;
  onFilterTrace: (traceId: string) => void;
  onBlockChannel: (channel: string) => void;
  onFocusChannel: (channel: string) => void;
}

function ariaSortFor(sort: SortState, field: SortField): 'ascending' | 'descending' | 'none' {
  if (sort.field !== field) return 'none';
  return sort.direction === 'asc' ? 'ascending' : 'descending';
}

function SortIndicator({ sort, field }: { sort: SortState; field: SortField }): React.JSX.Element {
  const active = sort.field === field;
  const upActive = active && sort.direction === 'asc';
  const downActive = active && sort.direction === 'desc';

  return (
    <svg
      className={active ? 'sort-icon active' : 'sort-icon'}
      width="8"
      height="10"
      viewBox="0 0 8 10"
      aria-hidden="true"
    >
      <path d="M4 0.5L7.2 4H0.8L4 0.5Z" className={upActive ? 'sort-tri on' : 'sort-tri'} />
      <path d="M4 9.5L0.8 6H7.2L4 9.5Z" className={downActive ? 'sort-tri on' : 'sort-tri'} />
    </svg>
  );
}

/** 请求列表：列对齐 Network 面板（序号 / 时间 / 类型 / 通道 / 窗口 / 状态 / 耗时瀑布 / 载荷 / traceId） */
export const RecordTable = memo(function RecordTable(props: RecordTableProps): React.JSX.Element {
  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const maxDurationMs = useMemo(() => {
    let max = 0;
    for (const record of props.records) {
      if (record.durationMs && record.durationMs > max) max = record.durationMs;
    }
    return max;
  }, [props.records]);

  useEffect(() => {
    if (!menu) return;
    const onPointerDown = (event: MouseEvent): void => {
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) return;
      setMenu(null);
    };
    const close = (): void => setMenu(null);
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('blur', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('blur', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  const openContextMenu = useCallback(
    (event: React.MouseEvent<HTMLTableRowElement>, record: IpcRecord): void => {
      event.preventDefault();
      const x = Math.min(event.clientX, Math.max(8, window.innerWidth - 220));
      const y = Math.min(event.clientY, Math.max(8, window.innerHeight - 110));
      setMenu({ x, y, record });
    },
    [],
  );

  if (props.records.length === 0) {
    return (
      <div className="empty-state">
        {props.totalCount === 0 ? (
          <>
            <p className="empty-title">
              {props.paused ? '已暂停记录 IPC 活动' : '正在记录 IPC 活动'}
            </p>
            <p className="empty-sub">
              {props.paused
                ? '点击左上角录制圆点恢复刷新，并从主进程缓冲补齐历史记录。'
                : '在应用内触发一次 IPC 调用，即可在此查看入参、出参、耗时瀑布与 traceId。'}
            </p>
          </>
        ) : (
          <>
            <p className="empty-title">当前过滤条件下无匹配记录</p>
            <p className="empty-sub">
              已采集 {props.totalCount} 条记录；请调整过滤框、反转开关、类型胶囊或已屏蔽通道。
            </p>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="table-wrap">
      <table className="records">
        <thead>
          <tr>
            <th className="num col-id">#</th>
            <th className="col-time" aria-sort={ariaSortFor(props.sort, 'time')}>
              <button
                type="button"
                className={props.sort.field === 'time' ? 'sort-btn active' : 'sort-btn'}
                onClick={() => props.onSortChange('time')}
                title="按触发时间排序"
              >
                时间
                <SortIndicator sort={props.sort} field="time" />
              </button>
            </th>
            <th className="col-kind">类型</th>
            <th className="col-channel">通道</th>
            <th className="col-window">窗口</th>
            <th className="col-status">状态</th>
            <th className="num col-duration" aria-sort={ariaSortFor(props.sort, 'duration')}>
              <button
                type="button"
                className={
                  props.sort.field === 'duration'
                    ? 'sort-btn sort-btn-right active'
                    : 'sort-btn sort-btn-right'
                }
                onClick={() => props.onSortChange('duration')}
                title="按耗时排序（无耗时的 push 记录始终沉底）"
              >
                耗时
                <SortIndicator sort={props.sort} field="duration" />
              </button>
            </th>
            {props.hidePayloads ? null : <th className="num col-bytes">载荷</th>}
            <th className="col-trace">traceId</th>
          </tr>
        </thead>
        <tbody>
          {props.records.map((record) => (
            <Row
              key={record.id}
              record={record}
              selected={record.id === props.selectedId}
              hidePayloads={props.hidePayloads}
              maxDurationMs={maxDurationMs}
              onSelect={props.onSelect}
              onFilterTrace={props.onFilterTrace}
              onContextMenu={openContextMenu}
            />
          ))}
        </tbody>
      </table>

      {menu ? (
        <div
          ref={menuRef}
          className="context-menu"
          role="menu"
          style={{ left: `${menu.x}px`, top: `${menu.y}px` }}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              props.onBlockChannel(menu.record.channel);
              setMenu(null);
            }}
          >
            屏蔽通道 “{menu.record.channel}”
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              props.onFocusChannel(menu.record.channel);
              setMenu(null);
            }}
          >
            仅看通道 “{menu.record.channel}”
          </button>
          {menu.record.traceId ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                void copyText(menu.record.traceId as string);
                setMenu(null);
              }}
            >
              复制 traceId
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
});
