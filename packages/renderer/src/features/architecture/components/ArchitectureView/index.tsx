import { t } from '@lingui/core/macro';
import { useLingui } from '@lingui/react';
import { CodeHighlight } from '@/components/ui/CodeHighlight';
import type { TraceDemoViewModel } from '../../hooks/useArchitecture';
import { TraceDemoPanel } from '../TraceDemoPanel';

// 私有常量
// 结构：页面级 hero → 三段章节（每段自带竖轴）。站点是叙述章节，不是卡片（见 DESIGN.md §5「文档式长页」）。
// 间距三档：hero→首章 40 / 章节间 56 / 站间 24 / 站内 10。
const PAGE_CLASS = 'max-w-5xl mx-auto w-full flex flex-col gap-10';
const KICKER_CLASS = 'text-xs font-mono text-foreground-secondary';
// hero 取文档站 index.mdx 的字级：clamp 大标题 + 紧字距 + 1.08 行高
const HEADLINE_CLASS =
  'text-[clamp(1.5rem,3vw,2.25rem)] font-semibold text-foreground leading-[1.08] tracking-[-0.02em]';
const LEAD_CLASS = 'text-base text-foreground-secondary leading-[1.7] max-w-prose';
const SECTIONS_CLASS = 'flex flex-col gap-14';
const SECTION_CLASS = 'flex flex-col gap-5';
const SECTION_HEAD_CLASS = 'flex items-center gap-3';
const SECTION_LABEL_CLASS = 'text-xs font-mono text-foreground-secondary shrink-0';
const SECTION_RULE_CLASS = 'flex-1 border-t border-border/60';
const RAIL_CLASS = 'relative flex flex-col gap-6';
const RAIL_LINE_CLASS = 'absolute left-0 top-2 bottom-2 w-px bg-border/60';
const STATION_CLASS = 'relative flex gap-4';
// 序号与站点标题共用 leading-5，保证 12px 数字与 14px 标题同基线
const STEP_NUMERAL_CLASS =
  'w-9 shrink-0 pl-4 text-xs font-mono tabular-nums text-foreground-secondary leading-5';
const STATION_BODY_CLASS = 'flex flex-col gap-2.5 min-w-0 flex-1';
const STATION_HEAD_CLASS = 'flex flex-wrap items-baseline gap-x-3 gap-y-1 leading-5';
const STATION_TITLE_CLASS = 'text-sm font-medium text-foreground';
const STATION_ROLE_CLASS = 'text-xs text-foreground-secondary';
const CODE_WELL_CLASS =
  'text-xs font-mono text-foreground-secondary bg-background-elevated border border-border/60 rounded-lg p-3 overflow-x-auto stable-scrollbar leading-relaxed select-text';
const NOTE_CLASS = 'text-xs text-foreground-secondary leading-relaxed max-w-prose';

/**
 * 站点代码节选是仓库真实源码的逐字引用，不随语种翻译：
 * 一旦译文与源码脱节，教学示例就变成了谎言。语种只影响标题、角色与收益说明。
 */
const CODE_RENDERER = `// packages/renderer/src/features/ping/hooks/usePing.ts
const data = await callIpc('system.ping');`;

const CODE_PRELOAD = `// packages/preload/src/telemetry/ipc-tracer.ts
const traceparent = serializeTraceParent({ traceId, spanId, traceFlags: '01' });
const payload = { __trace_carrier: { traceparent }, callOptions, data };
return ipcRenderer.invoke(channel, payload);`;

const CODE_CONTROLLER = `// packages/main/src/controllers/system.controller.ts
handleTraced(IPC_CHANNELS.SYSTEM_PING, () => {
  const data = systemService.getPing();
  return { ...data, mainDurationMs, eventLoopLagMs };
});`;

const CODE_SERVICE = `// packages/main/src/services/system.service.ts
getPing(): PingResult {
  return {
    message: 'pong',
    timestamp: Date.now(),
    serverTime: new Date().toLocaleTimeString(),
  };
}`;

const CODE_RESULT = `// packages/shared/src/types/result.ts
export type Result<T> =
  | { success: true; data: T; traceId?: string }
  | { success: false; error: string; code?: string; traceId?: string };`;

// 可抽离的逻辑处理函数/组件
interface Station {
  step: number;
  title: string;
  role: string;
  note: string;
  code: string;
}

/** 站点：等宽序号 + 标题行 + 代码井 + 收益说明，五站共用同一套排版 */
function renderStation(station: Station) {
  return (
    <div key={station.step} className={STATION_CLASS}>
      <span aria-hidden="true" className={STEP_NUMERAL_CLASS}>{`0${station.step}`}</span>
      <div className={STATION_BODY_CLASS}>
        <div className={STATION_HEAD_CLASS}>
          <span className={STATION_TITLE_CLASS}>{station.title}</span>
          <span className={STATION_ROLE_CLASS}>{station.role}</span>
        </div>
        <CodeHighlight code={station.code} className={CODE_WELL_CLASS} />
        <p className={NOTE_CLASS}>{station.note}</p>
      </div>
    </div>
  );
}

/** 第 6 站：不用读，跑一遍——真实 IPC 的现场回执 */
function renderDemoStation(props: ArchitectureViewProps) {
  return (
    <div className={STATION_CLASS}>
      <span aria-hidden="true" className={STEP_NUMERAL_CLASS}>
        06
      </span>
      <div className={STATION_BODY_CLASS}>
        <div className={STATION_HEAD_CLASS}>
          <span className={STATION_TITLE_CLASS}>{t`自己跑一遍`}</span>
          <span className={STATION_ROLE_CLASS}>{t`真实 IPC · 不是截图或 mock`}</span>
        </div>
        <TraceDemoPanel demo={props.traceDemo} onCopyText={props.onCopyText} />
      </div>
    </div>
  );
}

// 不做 memo：父开就是它自己（状态就在同一个 hook 里），memo 只能拿到恒新的 props，是假优化。
// 列表项已经由 CodeHighlight（memo + 静态 code）拦住重渲染。
export function ArchitectureView(props: ArchitectureViewProps) {
  // 变量声明、解构
  useLingui();
  // props 直接透传给站点渲染函数（traceDemo / onCopyText 只在第 6 站用到）
  // 组件状态（无本地状态：演示态由 hook 的 ViewModel 持有）

  // 网络IO（演示调用的触发在 TraceDemoPanel 内，状态落在 hook）

  // 数据转换 / 派生
  // 站点文案依赖当前语种，必须在渲染期构建（模块级求值会冻住第一次的语言）
  const stations: Station[] = [
    {
      step: 1,
      title: t`Renderer — callIpc 发起`,
      role: t`渲染层 · 不可信边界`,
      note: t`通道名拼错、返回体字段改名，tsc 当场报错——契约漂移进不了运行时`,
      code: CODE_RENDERER,
    },
    {
      step: 2,
      title: t`Preload — invokeTraced 注入追踪`,
      role: t`隔离桥 · sandbox 边界`,
      note: t`contextBridge 白名单桥 + W3C traceparent 无感注入，业务代码一行都不用改`,
      code: CODE_PRELOAD,
    },
    {
      step: 3,
      title: t`Main Controller — handleTraced 收敛`,
      role: t`主进程 · 信任边界入口`,
      note: t`Zod 在入口拦脏数据，异常统一收敛成 Result——Service 永远拿不到非法入参`,
      code: CODE_CONTROLLER,
    },
    {
      step: 4,
      title: t`Main Service — 纯函数业务`,
      role: t`主进程 · 业务内核`,
      note: t`不感知 IPC 与窗口的纯 TypeScript 单例，纯 Node 环境毫秒级单测`,
      code: CODE_SERVICE,
    },
    {
      step: 5,
      title: t`Result 回到渲染端 — traceId 随手带走`,
      role: t`契约信封 · 可观测性`,
      note: t`失败带 code、成功带 traceId：同一个信封贯穿四层，排障时一条链查到底`,
      code: CODE_RESULT,
    },
  ];
  // 段落是「在哪里发生」，合起来读成一个往返：渲染进程 → 主进程 → 回到渲染进程
  const sections = [
    { label: t`渲染进程`, zone: 'renderer', items: stations.slice(0, 2) },
    { label: t`主进程`, zone: 'main', items: stations.slice(2, 4) },
    { label: t`回到渲染进程`, zone: 'renderer-return', items: stations.slice(4) },
  ];

  // 组件渲染
  return (
    <div className={PAGE_CLASS}>
      <header className="flex flex-col gap-3">
        <span className={KICKER_CLASS}>{t`真实链路 · system:ping`}</span>
        <h1 className={HEADLINE_CLASS}>{t`一次跨进程调用的完整旅程`}</h1>
        <p className={LEAD_CLASS}>
          {t`下面五段代码取自本仓库当前源码：契约在编译期防漂移，Zod 在边界拦脏数据，traceparent 从渲染端一路带到主进程。最后一站可以现场跑一次：traceId 在发起前就上屏，返回后给出解包后的 data 与往返耗时。`}
        </p>
      </header>

      <div className={SECTIONS_CLASS}>
        {sections.map((section, index) => (
          // key 用稳定 zone 而非译文：切语种时 label 会变，拿它当 key 会把整章（含末站状态）卸载重建
          <section key={section.zone} className={SECTION_CLASS}>
            <div className={SECTION_HEAD_CLASS}>
              <span className={SECTION_LABEL_CLASS}>{section.label}</span>
              {/* 发丝分隔线把章节间距「撑满」：它比空白更明确地宣告新的一章 */}
              <span aria-hidden="true" className={SECTION_RULE_CLASS} />
            </div>
            <div className={RAIL_CLASS}>
              {/* 竖轴只活在章节内部：跨章节的 56px 空白里没有线 = 换章 */}
              <span aria-hidden="true" className={RAIL_LINE_CLASS} />
              {section.items.map((station) => renderStation(station))}
              {index === sections.length - 1 && renderDemoStation(props)}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

// props 类型定义
export interface ArchitectureViewProps {
  traceDemo: TraceDemoViewModel;
  onCopyText: (text: string) => Promise<void>;
}
