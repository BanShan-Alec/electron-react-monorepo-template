import { t } from '@lingui/core/macro';
import { useLingui } from '@lingui/react';
import { Segmented } from 'antd';
import { useState } from 'react';
import { CodeHighlight } from '@/components/ui/CodeHighlight';
import type { TraceDemoViewModel } from '../../hooks/useArchitecture';
import { TraceDemoPanel } from '../TraceDemoPanel';

// 私有常量
// 结构：页面级 hero（右上角视图切片器）→ 两片视图：链路三章（各带竖轴）/ 现场回执。站点是叙述章节，不是卡片（见 DESIGN.md §5「文档式长页」）。
// 间距三档：hero→首章 40 / 章节间 56 / 站间 24 / 站内 10。
const PAGE_CLASS = 'max-w-5xl mx-auto w-full flex flex-col gap-10';
// hero 与视图切片器同一行：切换器在右上角，导语在左，窄屏折行
const HERO_ROW_CLASS = 'flex flex-wrap items-start justify-between gap-x-6 gap-y-4';
const HERO_TEXT_CLASS = 'flex flex-col gap-3 min-w-0';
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
const data = await callIpc(IPC_CHANNELS.SYSTEM_PING);`;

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

/** 段头：12px 等宽标签 + 一条撑满右侧的发丝线，两片视图共用同一形状 */
function renderSectionHead(label: string) {
  return (
    <div className={SECTION_HEAD_CLASS}>
      <span className={SECTION_LABEL_CLASS}>{label}</span>
      {/* 发丝分隔线把章节间距「撑满」：它比空白更明确地宣告新的一章 */}
      <span aria-hidden="true" className={SECTION_RULE_CLASS} />
    </div>
  );
}

/**
 * 第一片：三章五站。站点文案依赖当前语种，所以只能在渲染期构建
 * （模块级求值会冻住第一次的语言）；但只需在选中本视图时构建——放进组件体顶层，
 * 演示视图每次重渲染都会白算一遍这十来个 t 宏。
 */
function renderTourView() {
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

  return (
    <div className={SECTIONS_CLASS}>
      {sections.map((section) => (
        // key 用稳定 zone 而非译文：切语种时 label 会变，拿它当 key 会把整章卸载重建
        <section key={section.zone} className={SECTION_CLASS}>
          {renderSectionHead(section.label)}
          <div className={RAIL_CLASS}>
            {/* 竖轴只活在章节内部：跨章节的 56px 空白里没有线 = 换章 */}
            <span aria-hidden="true" className={RAIL_LINE_CLASS} />
            {section.items.map((station) => renderStation(station))}
          </div>
        </section>
      ))}
    </div>
  );
}

/** 第二片：现场回执。不带序号与竖轴——它有动作也有结果，不该读成序号链上的第 6 站 */
function renderDemoView(props: ArchitectureViewProps) {
  return (
    <section className={SECTION_CLASS}>
      {renderSectionHead(t`现场回执`)}
      <p className={NOTE_CLASS}>{t`真实 IPC · 不是截图或 mock`}</p>
      <TraceDemoPanel demo={props.traceDemo} onCopyText={props.onCopyText} />
    </section>
  );
}

// 不做 memo：父开就是它自己（状态就在同一个 hook 里），memo 只能拿到恒新的 props，是假优化。
// 列表项已经由 CodeHighlight（memo + 静态 code）拦住重渲染。
export function ArchitectureView(props: ArchitectureViewProps) {
  // 变量声明、解构
  useLingui();
  // props 直接透传给演示视图（traceDemo / onCopyText 只在第二片用到）
  // 组件状态：看链路还是自己跑一遍，是读法偏好而非页面数据，留在这里即可
  const [view, setView] = useState<PageView>('tour');

  // 网络IO：演示调用的状态与触发点都在 hook，本组件只表达「切过去就该有回执」的意图

  // 组件渲染
  return (
    <div className={PAGE_CLASS}>
      <header className={HERO_ROW_CLASS}>
        <div className={HERO_TEXT_CLASS}>
          <span className={KICKER_CLASS}>{t`真实链路 · system:ping`}</span>
          <h1 className={HEADLINE_CLASS}>{t`一次跨进程调用的完整旅程`}</h1>
          <p className={LEAD_CLASS}>
            {t`下面五段代码取自本仓库当前源码：契约在编译期防漂移，Zod 在边界拦脏数据，traceparent 从渲染端一路带到主进程。右上角可以切到现场演示：traceId 在发起前就上屏，返回后给出解包后的 data 与往返耗时。`}
          </p>
        </div>
        {/* 演示不占序号：五站是「一次调用的解剖」，跑一遍是另一种读法，所以在 hero 右上角切 */}
        <Segmented
          value={view}
          onChange={(next) => {
            const nextView: PageView = next === 'demo' ? 'demo' : 'tour';
            setView(nextView);
            // 这一片的全部价值是那份真实回执，留着空态只会让人对着「尚未发起调用」发呆：
            // 切进去时替用户点一次。跑不跑由 hook 裁定（只补首次，失败后重试仍要用户点）。
            if (nextView === 'demo') props.traceDemo.runIfIdle();
          }}
          options={[
            { label: t`调用链路`, value: 'tour' },
            { label: t`自己跑一遍`, value: 'demo' },
          ]}
        />
      </header>

      {view === 'tour' ? renderTourView() : renderDemoView(props)}
    </div>
  );
}

/** 页面两片读法：逐个站点的链路解剖 / 现场跑一次真实 IPC */
type PageView = 'tour' | 'demo';

// props 类型定义
export interface ArchitectureViewProps {
  traceDemo: TraceDemoViewModel;
  onCopyText: (text: string) => Promise<void>;
}
