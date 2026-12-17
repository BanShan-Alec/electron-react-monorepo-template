import { useEffect, useMemo, useRef, useState } from 'react';
import type { ConnectionStatus } from '../hooks/useIpcRecords';
import { type HistoryCursor, IDLE_CURSOR, navigateHistory } from '../utils/search-history';

export type StatusFilter = 'all' | 'failed';
export type KindFilter = 'all' | 'invoke' | 'push';

export interface ToolbarProps {
  search: string;
  onSearchChange: (value: string) => void;
  invertSearch: boolean;
  onInvertSearchChange: (value: boolean) => void;
  filterOpen: boolean;
  onToggleFilterOpen: () => void;
  selectedChannels: string[];
  onToggleChannel: (channel: string) => void;
  onClearChannels: () => void;
  channels: string[];
  blockedChannels: string[];
  onUnblockChannel: (channel: string) => void;
  statusFilter: StatusFilter;
  onStatusFilterChange: (value: StatusFilter) => void;
  kindFilter: KindFilter;
  onKindFilterChange: (value: KindFilter) => void;
  hidePayloads: boolean;
  onHidePayloadsChange: (value: boolean) => void;
  showLogs: boolean;
  onShowLogsChange: (value: boolean) => void;
  showUnattributed: boolean;
  onShowUnattributedChange: (value: boolean) => void;
  hideUnrecordedSuccess: boolean;
  onHideUnrecordedSuccessChange: (value: boolean) => void;
  searchHistory: string[];
  onSearchCommit: (value: string) => void;
  strictMode: boolean;
  paused: boolean;
  onTogglePause: () => void;
  onClear: () => void;
  status: ConnectionStatus;
  loading: boolean;
}

const STATUS_LABEL: Record<ConnectionStatus, string> = {
  connecting: '连接中',
  connected: '已连接',
  reconnecting: '重连中',
};

function RecordIcon({ recording }: { recording: boolean }): React.JSX.Element {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      {recording ? (
        <>
          <circle cx="8" cy="8" r="5.5" fill="currentColor" opacity="0.22" />
          <circle cx="8" cy="8" r="4" fill="currentColor" />
        </>
      ) : (
        <circle cx="8" cy="8" r="4.2" fill="none" stroke="currentColor" strokeWidth="1.5" />
      )}
    </svg>
  );
}

function ClearIcon(): React.JSX.Element {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <line x1="4.3" y1="4.3" x2="11.7" y2="11.7" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

function FunnelIcon(): React.JSX.Element {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M2.5 3.5h11l-4.2 5v4.2l-2.6-1.3V8.5l-4.2-5Z" fill="currentColor" />
    </svg>
  );
}

interface ChannelMultiSelectProps {
  channels: string[];
  selectedChannels: string[];
  onToggleChannel: (channel: string) => void;
  onClearChannels: () => void;
}

function ChannelMultiSelect({
  channels,
  selectedChannels,
  onToggleChannel,
  onClearChannels,
}: ChannelMultiSelectProps): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const selectedSet = useMemo(() => new Set(selectedChannels), [selectedChannels]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent): void => {
      if (event.target instanceof Node && rootRef.current?.contains(event.target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setOpen(false);
    };
    const onBlur = (): void => setOpen(false);

    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('blur', onBlur);
    };
  }, [open]);

  const label =
    selectedChannels.length === 0
      ? '全部通道'
      : selectedChannels.length === 1
        ? selectedChannels[0]
        : `已选 ${selectedChannels.length} 个通道`;

  return (
    <div className="channel-dropdown" ref={rootRef}>
      <button
        type="button"
        className={selectedChannels.length > 0 ? 'channel-trigger active' : 'channel-trigger'}
        aria-label="通道过滤（支持多选）"
        aria-expanded={open}
        aria-haspopup="listbox"
        title={
          selectedChannels.length > 0
            ? `已选通道：${selectedChannels.join(', ')}`
            : '选择要保留的通道（可多选，不选则显示全部）'
        }
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="channel-trigger-label">{label}</span>
        <span className="channel-caret" aria-hidden="true">
          ▾
        </span>
      </button>

      {open ? (
        <div className="channel-popover" role="listbox" aria-multiselectable="true">
          <div className="channel-popover-head">
            <span className="meta">
              {selectedChannels.length === 0
                ? '未限通道（全部）'
                : `已选 ${selectedChannels.length} 项`}
            </span>
            <button
              type="button"
              className="link"
              disabled={selectedChannels.length === 0}
              onClick={onClearChannels}
            >
              全部
            </button>
          </div>
          <div className="channel-popover-list">
            {channels.length === 0 ? (
              <div className="channel-popover-empty">暂无可选通道</div>
            ) : (
              channels.map((channel) => (
                <label key={channel} className="channel-option">
                  <input
                    type="checkbox"
                    checked={selectedSet.has(channel)}
                    onChange={() => onToggleChannel(channel)}
                  />
                  <span className="channel-option-name" title={channel}>
                    {channel}
                  </span>
                </label>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** 「React Strict Mode」标签：纯展示，hover/focus 弹出自定义说明卡片（Esc 关闭） */
function StrictModeTag(): React.JSX.Element {
  const [dismissed, setDismissed] = useState(false);

  return (
    <div className="strict-wrap">
      <button
        type="button"
        className="strict-tag"
        aria-describedby={dismissed ? undefined : 'strict-mode-tip'}
        onMouseEnter={() => setDismissed(false)}
        onFocus={() => setDismissed(false)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            setDismissed(true);
          }
        }}
      >
        React Strict Mode
      </button>
      {dismissed ? null : (
        <div className="strict-tip" role="tooltip" id="strict-mode-tip">
          <strong>已开启 React StrictMode（仅开发构建生效）</strong>
          <ul>
            <li>
              开发态下 React 会双调用 render / state 初始化函数 / effect（mount → unmount →
              mount），用来暴露不纯渲染与缺失的 cleanup。
            </li>
            <li>
              副作用会成对出现：IPC 请求、订阅、定时器各触发两次，本面板会看到重复请求，属正常现象。
            </li>
            <li>排查重复请求时先看这里：先确认是否 StrictMode 导致，再查业务代码。</li>
          </ul>
        </div>
      )}
    </div>
  );
}

/**
 * 两行式 Network 风格工具栏：
 * - 第一行（动作栏）：录制红点 / 清空 / 漏斗显隐过滤栏 / 全局开关 / 连接状态
 * - 第二行（过滤栏）：圆角过滤输入框 + 反转 / 多选通道下拉 / 类型与状态胶囊 / 已屏蔽通道标签
 */
export function Toolbar(props: ToolbarProps): React.JSX.Element {
  const recording = !props.paused;
  const [historyCursor, setHistoryCursor] = useState<HistoryCursor>(IDLE_CURSOR);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchDirtyRef = useRef(false);

  const moveCursorToEnd = (): void => {
    requestAnimationFrame(() => {
      const input = searchInputRef.current;
      input?.setSelectionRange(input.value.length, input.value.length);
    });
  };

  const applyHistory = (direction: 'up' | 'down'): void => {
    const step = navigateHistory(props.searchHistory, historyCursor, props.search, direction);
    setHistoryCursor(step.cursor);
    searchDirtyRef.current = false;
    if (step.value !== props.search) {
      props.onSearchChange(step.value);
    }
    moveCursorToEnd();
  };

  const commitSearch = (): void => {
    setHistoryCursor(IDLE_CURSOR);
    if (!searchDirtyRef.current) return;
    searchDirtyRef.current = false;
    props.onSearchCommit(props.search);
  };

  const onSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      applyHistory('up');
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      applyHistory('down');
    } else if (event.key === 'Enter') {
      event.preventDefault();
      commitSearch();
    }
  };

  return (
    <div className="toolbar-wrap">
      <div className="toolbar-row toolbar-actions">
        <button
          type="button"
          className={recording ? 'icon-btn record active' : 'icon-btn record'}
          onClick={props.onTogglePause}
          aria-pressed={recording}
          aria-label={recording ? '暂停记录 IPC' : '继续记录 IPC'}
          title={recording ? '正在记录（点击暂停刷新）' : '已暂停（点击继续并补齐历史）'}
        >
          <RecordIcon recording={recording} />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={props.onClear}
          aria-label="清空记录"
          title="清空当前窗口的 IPC 记录"
        >
          <ClearIcon />
        </button>

        <span className="divider" />

        <button
          type="button"
          className={props.filterOpen ? 'icon-btn filter-toggle active' : 'icon-btn filter-toggle'}
          onClick={props.onToggleFilterOpen}
          aria-pressed={props.filterOpen}
          aria-label="显示或隐藏过滤栏"
          title="显示 / 隐藏过滤栏"
        >
          <FunnelIcon />
        </button>

        <span className="divider" />

        <label className="toggle" title="隐藏列表的载荷列，详情需逐条临时显示">
          <input
            type="checkbox"
            checked={props.hidePayloads}
            onChange={(event) => props.onHidePayloadsChange(event.target.checked)}
          />
          隐藏载荷
        </label>
        <label className="toggle" title="显示高频日志上报通道（diagnostics:log）">
          <input
            type="checkbox"
            checked={props.showLogs}
            onChange={(event) => props.onShowLogsChange(event.target.checked)}
          />
          显示日志通道
        </label>
        <label className="toggle" title="显示无法归属到具体窗口的记录">
          <input
            type="checkbox"
            checked={props.showUnattributed}
            onChange={(event) => props.onShowUnattributedChange(event.target.checked)}
          />
          显示未归属
        </label>
        <label
          className="toggle"
          title="隐藏成功响应未记录（recordSuccess: false）的调用，如轮询类请求"
        >
          <input
            type="checkbox"
            checked={props.hideUnrecordedSuccess}
            onChange={(event) => props.onHideUnrecordedSuccessChange(event.target.checked)}
          />
          隐藏未记录成功响应
        </label>

        <span className="spacer" />

        {props.loading ? <span className="summary">回放历史…</span> : null}
        <span className={`status status-${props.status}`}>{STATUS_LABEL[props.status]}</span>
        {props.strictMode ? <StrictModeTag /> : null}
      </div>

      {props.filterOpen ? (
        <div className="toolbar-row toolbar-filters">
          <div className="filter-input-wrap">
            <span className="filter-icon">
              <FunnelIcon />
            </span>
            <input
              ref={searchInputRef}
              type="search"
              className="search"
              placeholder="过滤通道 / traceId / 错误（- 前缀排除，↑/↓ 历史）"
              value={props.search}
              onChange={(event) => {
                searchDirtyRef.current = true;
                props.onSearchChange(event.target.value);
                setHistoryCursor(IDLE_CURSOR);
              }}
              onKeyDown={onSearchKeyDown}
              onBlur={commitSearch}
              aria-label="过滤"
            />
            {props.search ? (
              <button
                type="button"
                className="filter-clear"
                onClick={() => {
                  searchDirtyRef.current = false;
                  props.onSearchChange('');
                  setHistoryCursor(IDLE_CURSOR);
                }}
                aria-label="清除过滤文本"
                title="清除过滤文本"
              >
                ×
              </button>
            ) : null}
          </div>

          <label className="toggle" title="反转过滤框的匹配结果（等价于排除匹配项）">
            <input
              type="checkbox"
              checked={props.invertSearch}
              onChange={(event) => props.onInvertSearchChange(event.target.checked)}
            />
            反转
          </label>

          <span className="divider" />

          <ChannelMultiSelect
            channels={props.channels}
            selectedChannels={props.selectedChannels}
            onToggleChannel={props.onToggleChannel}
            onClearChannels={props.onClearChannels}
          />

          <span className="divider" />

          <fieldset className="pill-group" aria-label="类型过滤">
            {(['all', 'invoke', 'push'] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                className={props.kindFilter === kind ? 'pill active' : 'pill'}
                aria-pressed={props.kindFilter === kind}
                onClick={() => props.onKindFilterChange(kind)}
              >
                {kind === 'all' ? '全部' : kind}
              </button>
            ))}
          </fieldset>

          <span className="divider" />

          <button
            type="button"
            className={props.statusFilter === 'failed' ? 'pill pill-warn active' : 'pill'}
            aria-pressed={props.statusFilter === 'failed'}
            onClick={() =>
              props.onStatusFilterChange(props.statusFilter === 'failed' ? 'all' : 'failed')
            }
          >
            仅失败
          </button>

          {props.blockedChannels.length > 0 ? (
            <>
              <span className="divider" />
              <div className="blocked-list">
                {props.blockedChannels.map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    className="blocked-chip"
                    onClick={() => props.onUnblockChannel(ch)}
                    title={`点击取消屏蔽 ${ch}`}
                  >
                    已屏蔽: {ch} ×
                  </button>
                ))}
              </div>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
