import type { IpcRecord } from '@app/shared/types/ipc-devtools';
import { useState } from 'react';
import { copyText } from '../utils/clipboard';
import {
  formatBytes,
  formatDuration,
  prettyJson,
  recordStatus,
  STATUS_LABEL,
} from '../utils/format';
import { JsonBlock } from './JsonBlock';

type Tab = 'payload' | 'timing' | 'error';
type CopyState = 'idle' | 'copied' | 'failed';

export interface DetailPaneProps {
  record: IpcRecord;
  hidePayloads: boolean;
  /** 详情面板宽度（px），由 App 的拖拽把柄控制 */
  width: number;
  onClose: () => void;
}

interface PayloadBlockProps {
  title: string;
  text: string | null;
  truncated: boolean;
  bytes: number;
  emptyHint: string;
  copyLabel: string;
}

function PayloadBlock(props: PayloadBlockProps): React.JSX.Element {
  const [copyState, setCopyState] = useState<CopyState>('idle');

  const copy = (): void => {
    if (props.text === null) return;
    const formatted = prettyJson(props.text);
    void copyText(formatted).then((ok) => setCopyState(ok ? 'copied' : 'failed'));
  };

  return (
    <section className="payload-block">
      <h3>
        {props.title}
        <span className="meta">
          {props.text === null ? '—' : formatBytes(props.bytes)}
          {props.truncated ? '（已截断）' : ''}
          {props.text === null ? null : (
            <button type="button" className="link" onClick={copy} title={props.copyLabel}>
              {copyState === 'copied' ? '已复制' : copyState === 'failed' ? '复制失败' : '复制'}
            </button>
          )}
        </span>
      </h3>
      {props.text === null ? (
        <p className="hint">{props.emptyHint}</p>
      ) : (
        <JsonBlock text={prettyJson(props.text)} />
      )}
    </section>
  );
}

/** 记录详情：顶部 × 与页签同行，下方精简元信息条，内含 载荷 / Timing / 错误 三页签 */
export function DetailPane(props: DetailPaneProps): React.JSX.Element {
  const { record } = props;
  const [tab, setTab] = useState<Tab>('payload');
  const [revealed, setRevealed] = useState(false);
  const [exportArmed, setExportArmed] = useState(false);
  const [copyState, setCopyState] = useState<CopyState>('idle');

  const payloadVisible = !props.hidePayloads || revealed;
  const status = recordStatus(record);

  const copyJson = (): void => {
    void copyText(JSON.stringify(record, null, 2)).then((ok) =>
      setCopyState(ok ? 'copied' : 'failed'),
    );
  };

  const exportJson = (): void => {
    if (!exportArmed) {
      setExportArmed(true);
      return;
    }
    setExportArmed(false);
    const blob = new Blob([JSON.stringify(record, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `ipc-record-${record.id}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <aside className="detail" style={{ width: `${props.width}px` }}>
      <nav className="tabs">
        <button
          type="button"
          className="detail-close"
          onClick={props.onClose}
          aria-label="关闭详情"
          title="关闭详情（Esc）"
        >
          ×
        </button>
        <button
          type="button"
          className={tab === 'payload' ? 'tab active' : 'tab'}
          onClick={() => setTab('payload')}
        >
          载荷
        </button>
        <button
          type="button"
          className={tab === 'timing' ? 'tab active' : 'tab'}
          onClick={() => setTab('timing')}
        >
          Timing
        </button>
        <button
          type="button"
          className={tab === 'error' ? 'tab active' : 'tab'}
          onClick={() => setTab('error')}
        >
          错误
        </button>
      </nav>

      <header className="detail-head">
        <span className="detail-channel" title={record.channel}>
          {record.channel}
        </span>
        {record.callerTraceId ? (
          <span className="badge" title="调用方主动传入 traceId（callOptions.traceId）">
            T
          </span>
        ) : null}
        <span className={`state state-${status}`}>{STATUS_LABEL[status]}</span>
        <span className="meta">
          #{record.id} · {formatDuration(record.durationMs)}
        </span>
        <span className="spacer" />
        <div className="detail-actions">
          <button type="button" onClick={copyJson}>
            {copyState === 'copied' ? '已复制' : copyState === 'failed' ? '失败' : '复制整条'}
          </button>
          <button type="button" onClick={exportJson}>
            {exportArmed ? '确认导出' : '导出…'}
          </button>
        </div>
      </header>

      {tab === 'payload' ? (
        <div className="tab-body">
          {payloadVisible ? (
            <>
              <PayloadBlock
                title="请求（入参）"
                text={record.request}
                truncated={record.requestTruncated}
                bytes={record.requestBytes}
                emptyHint={record.kind === 'push' ? '主进程主动推送，无入参' : '无入参'}
                copyLabel="复制格式化后的入参 JSON"
              />
              <PayloadBlock
                title={record.kind === 'push' ? '推送载荷' : '响应（出参）'}
                text={record.response}
                truncated={record.responseTruncated}
                bytes={record.responseBytes}
                emptyHint="无出参"
                copyLabel="复制格式化后的出参 JSON"
              />
            </>
          ) : (
            <div className="masked">
              <p>载荷已隐藏（工具栏「隐藏载荷」）。</p>
              <button type="button" onClick={() => setRevealed(true)}>
                临时显示本条
              </button>
            </div>
          )}
        </div>
      ) : null}

      {tab === 'timing' ? (
        <div className="tab-body">
          {record.timings ? (
            <table className="timings">
              <tbody>
                <tr>
                  <th>入参校验</th>
                  <td className="num">{formatDuration(record.timings.validateMs)}</td>
                </tr>
                <tr>
                  <th>handler</th>
                  <td className="num">{formatDuration(record.timings.handlerMs)}</td>
                </tr>
                <tr className="total">
                  <th>主进程内合计</th>
                  <td className="num">{formatDuration(record.timings.totalMs)}</td>
                </tr>
              </tbody>
            </table>
          ) : (
            <p className="hint">
              {record.kind === 'push' ? '主进程主动推送，无主进程内耗时。' : '该记录没有分段耗时。'}
            </p>
          )}
          <p className="hint">
            耗时只覆盖主进程内部（收到消息 → 结果包装完成），不含 renderer → 主进程的传输时间。
          </p>
        </div>
      ) : null}

      {tab === 'error' ? (
        <div className="tab-body">
          {record.error ? (
            <dl className="error-info">
              <dt>message</dt>
              <dd className="mono">{record.error.message}</dd>
              <dt>code</dt>
              <dd className="mono">{record.error.code ?? '—'}</dd>
              <dt>traceId</dt>
              <dd className="mono">
                {record.traceId ?? '—'}
                {record.callerTraceId ? '（调用方主动传入）' : ''}
              </dd>
            </dl>
          ) : (
            <p className="hint">
              {status === 'undelivered' ? '目标窗口不存在或已销毁，事件未送达。' : '无错误。'}
            </p>
          )}
        </div>
      ) : null}
    </aside>
  );
}
