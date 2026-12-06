import { CopyOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { t } from '@lingui/core/macro';
import { useLingui } from '@lingui/react';
import { Button, Tooltip } from 'antd';
import { CodeHighlight } from '@/components/ui/CodeHighlight';
import { StatusTag } from '@/components/ui/StatusTag';
import type { TraceDemoViewModel } from '../../hooks/useArchitecture';

// 私有常量
// 唯一动作挂在 default 按钮上：primary 留给真正的表单提交，这里只是「跑一下」。
const TRIGGER_ROW_CLASS = 'flex flex-wrap items-center gap-3';
const WELL_CLASS =
  'bg-background-elevated border border-border/60 rounded-lg p-3 flex flex-col gap-2.5';
const TRACE_ROW_CLASS = 'flex flex-wrap items-center gap-2';
const TRACE_ID_CLASS = 'font-mono text-xs text-foreground break-all select-text';
const RESULT_CLASS =
  'text-xs font-mono text-foreground-secondary overflow-auto stable-scrollbar leading-relaxed select-text max-h-56';
const HINT_CLASS = 'text-xs text-foreground-secondary';
const FAILURE_CLASS = 'text-xs text-danger break-all';

// 组件渲染
/**
 * 演示视图（不占站点序号）：不用读，跑一遍——真实 IPC 的现场回执。
 * 成败两侧都摆 traceId：成功侧是调用点在发起前自己造的号（preload 直接复用），失败侧来自 IpcError，页面只负责呈现。
 */
// 不做 memo：props 就是 hook 的 ViewModel，每次渲染本就该跟父一起变（见 ArchitectureView 同款取舍）。
export function TraceDemoPanel(props: TraceDemoPanelProps) {
  // 变量声明、解构
  useLingui();
  const { demo, onCopyText } = props;

  // 组件状态（呈现态全部由 hook 的 ViewModel 裁定，本组件不持有状态）

  // 网络IO（演示调用由 hook 的 manual-only 请求持有，组件只负责触发）

  // 数据转换 / 派生
  const { status, traceId, json, failureText, durationMs } = demo;
  // 井随 traceId 出现：号在发起前就造好了，不必等返回——那正是预生成的全部意义
  const hasWell = traceId !== undefined || status !== 'idle';

  return (
    <div className="flex flex-col gap-3">
      <div className={TRIGGER_ROW_CLASS}>
        <Button
          size="small"
          icon={<ThunderboltOutlined className="text-primary" />}
          loading={demo.loading}
          onClick={demo.run}
        >
          <span className="font-mono">{t`运行 system.ping`}</span>
        </Button>
        {status === 'success' && <StatusTag tone="success">{t`调用成功`}</StatusTag>}
        {status === 'failure' && <StatusTag tone="danger">{t`调用失败`}</StatusTag>}
        {status === 'success' && durationMs !== undefined && (
          <span className={HINT_CLASS}>
            {t`渲染端往返`} <span className="font-mono tabular-nums">{durationMs} ms</span>
          </span>
        )}
        {status === 'idle' && traceId === undefined && (
          <span className={HINT_CLASS}>{t`尚未发起调用 · 点此跑一次真实 IPC`}</span>
        )}
      </div>

      {/* 空态不套框：跑之前这里只有一句话，井随 traceId 出现——不必等结果回来 */}
      {hasWell && (
        <div className={WELL_CLASS}>
          <div className={TRACE_ROW_CLASS}>
            <span className={`${HINT_CLASS} shrink-0`}>{t`traceId`}</span>
            <span className={TRACE_ID_CLASS}>{traceId ?? t`本次调用未携带 traceId`}</span>
            {traceId && (
              <Tooltip title={t`复制 traceId`}>
                <Button
                  type="text"
                  size="small"
                  icon={<CopyOutlined />}
                  aria-label={t`复制 traceId`}
                  onClick={() => void onCopyText(traceId)}
                />
              </Tooltip>
            )}
          </div>
          {failureText && <span className={FAILURE_CLASS}>{failureText}</span>}
          {json && <CodeHighlight code={json} className={RESULT_CLASS} />}
        </div>
      )}
    </div>
  );
}

// props 类型定义
export interface TraceDemoPanelProps {
  demo: TraceDemoViewModel;
  onCopyText: (text: string) => Promise<void>;
}
