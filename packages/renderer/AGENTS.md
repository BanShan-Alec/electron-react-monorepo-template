# @app/renderer AGENTS.md — 渲染进程架构与规则

> 全局红线与全仓任务路由见 [根 AGENTS.md](../../AGENTS.md)。本文件为该包规则唯一真源。
> 视觉与 token 纪律另见 [docs/DESIGN.md](./docs/DESIGN.md)；事件推送侧契约见本文 §4。

## 1. 架构分层与所有权

- **单向流动**：`entries ➔ features ➔ 跨域层 (components/hooks/lib/stores)`。Feature 间严格互相独立、禁止互相 import；跨域组合仅限 `dashboard` 编排域。
- **所有权原则**：业务代码就近收敛在 `features/<domain>/`，仅当真实出现第 2 个独立消费者时才上提到全局跨域层。
- **副作用隔离**：`features/<domain>/hooks/` 统一持有状态与 IPC（输出 ViewModel）；`features/<domain>/components/` 保持纯展示，不碰 IPC、不持有跨卡片状态。
- **壳层 Tab 进场与记忆**：home 保持 wouter 原生 `useHashLocation` 与同步路由切换（不使用 `ViewTransition`）；只有「总览看板」用单层 `<Activity>` 常驻以避开 9 张卡片重挂载长任务（隐藏态自动清理 Effects、暂停 1s 轮询），调用链路条件挂载，文档站保持原 `visibility: hidden` keep-alive（不改 `useDocsFrame`）；看板与调用链路进场用纯 CSS `.tab-panel-enter`，文档站因 `visibility` 切换不重播 CSS keyframe 而在切入时用 `element.animate` 播同参数动画（24px / 200ms，两处参数改动须同步）；当前 Tab 经 `lib/tab-preference.ts` 点击同步写入 `localStorage` 并在入口挂载前恢复。

## 2. Feature 规范

1. **入口驱动**：每个 feature 的 `index.tsx` 是唯一允许被外部 import 的文件，仅负责调用本域 hook 并向卡片传递 props，严禁深层路径引用（如 `@/features/x/hooks/...`）。
2. **状态下沉**：hook 必须在 feature 内部实例化，严禁在顶层 App 集中实例化导致壳层耦合。
3. **子域组织**：默认保持扁平；复杂父域允许二级 `sections/`（自包含且深度上限 2 层，section 间禁止互相 import）。
4. **Hook 书写结构**：新建或修改自定义 hook 时遵循七段式语义顺序与请求托管约定，模板与豁免边界见 §6.3 与 §3。

## 3. 请求层与 manual-only 铁律

所有 IPC 通信必须走安全包装层，严禁在业务中手写 `window.api.*` + `if (!res.success)` 散装解构。

- **调用原语**：单接口请求一律使用 `useIpc(IPC_CHANNELS.<KEY>)`；多通道业务编排使用 `useManualRequest` 并在内部按需调用 `callIpc(IPC_CHANNELS.<KEY>, payload?)`——第一个参数就是 `@app/shared/constants/ipc-channels` 的通道常量本身（通道即键，日志 / span / 调试面板逐字相同），payload 直接传对象（Preload 统一 `(payload?, options?)` 签名），无参通道不传第二参。
- **选项只落 hook 层**：`recordSuccess` 这类可序列化的调用选项写在 hook 的 options 里（`useIpc(IPC_CHANNELS.<KEY>, { … })`），由 hook 交给 lib，调用点不必在实参里排位置。
- **traceId 默认由 preload 现造，预生成只留给「发起前必须上屏」的那一处**：常规调用不传 `traceId`，`callIpc` 的 options 只承载调用选项，id 由 preload 在 `invokeTraced` 里生成。全仓当前**唯一**的预生成调用点是架构页的链路演示（`features/architecture/hooks/useArchitecture.ts` 的 `callIpc(IPC_CHANNELS.SYSTEM_PING, undefined, { traceId })`）：它要在发起前把号摆上屏做展示与对账，所以在 service 里 `generateTraceId()` 现造一个传进去。新增页面**默认不要照抄这一句**，只有同样需要「发起前展示可复制 trace_id」时才算命中条件；命中时同样守两条：一次调用一个 id，严禁复用；不要把 id 塞进 hook options——hook 的 options 每次渲染只求值一份，会被该渲染内的每次 `run` 重复使用，在主进程造出并列的多条根链路。
- **manual-only 铁律**：所有异步请求写死 `manual: true`，严禁隐式轮询/自动触发，触发点必须显式（事件回调或挂载 `useEffect`）；防抖用 `useDebounceFn`，轮询用 `useInterval`。
- **请求状态归请求 hook 托管**：请求结果与在途状态直接消费 `useIpc` / `useManualRequest` 返回的 `data`、`error`、`loading`、`run`/`runAsync`、`refresh`（ahooks 内建 take-latest 丢弃过期响应，卸载自动使迟到回调失效）。请求结果只保留这一份来源：不要把 `data`/`error` 再镜像进 `useState`，不要手写 `mounted` 守卫，挂载首拉在 `useEffect(() => { run(); }, [run])` 里调 `run` 触发（`run` 引用恒定，写入依赖数组符合 exhaustive-deps），不要在 effect 里写 `callIpc(...).then(setX)`。
- **状态托管特例（写明理由）**：「当前在执行哪个动作」（如 `activeAction` 驱动单按钮反馈）等纯交互控制状态、粘性推送单一数据源状态机（如 `useUpdater`）、带乐观回滚的本地开关（如 `useAutoCheckSetting`）可保留必要的 `useState`/`ref`，放在本地状态段并附一行 `// 状态托管特例：<原因>`。
- **首屏骨架看数据，慢加载看在途 `loading`**：`useManualRequest` 默认 `loadingDelay: 150`，150ms 内完成的请求 `loading` 全程为 `false`（挂载触发前首帧也是 `false`），因此 `loading` 只用于按钮刷新等慢加载/在途反馈；首屏骨架按「数据未返回」判定：
  - hook 把数据字段映射为 `data ?? null` 返回并透传 `error`（如 `devices: devices ?? null`），不新增首屏状态字段，也不要用 `?? []` 把首屏数据兜底成空数组（会抹掉「未返回」与「空列表」的区别）。
  - 组件在「④ 数据转换 / 派生」段内联写 `const showSkeleton = data === null && !error;`（`data` 指 hook 返回的可空数据字段）驱动首屏骨架：数据到达渲染真实内容与空态，首拉失败退出骨架走回退分支（ahooks 重试成功前保留 `error`，重试中不闪回骨架）。
  - 判据要求通道成功返回值非 `null`；若接口成功本身返回 `null`，在 service 中映射为非空对象或哨兵值。
- **安全纪律**：仅记录 channel、耗时与结果状态；严禁在日志中打印包含敏感路径与 URL 的入参 body。

## 4. 事件通道契约（主进程 ➔ 渲染层推送侧）

所有主进程 ➔ 渲染层推送通道，在 `@app/shared` 声明时必须**显式归类**为以下二选一，并在 `ElectronApi` 类型上可区分：

| 类别                  | 语义                                                     | preload 实现                                                                             | 渲染层消费契约                                                                |
| :-------------------- | :------------------------------------------------------- | :--------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------- |
| **粘性状态** (Sticky) | 最新一条事件即当前状态（快照型：更新器状态机、配置变更） | `createStickyChannel` 包装（`StickyEventSubscriber<T>`）：常驻监听 + 缓存重放 + 引用守卫 | 经 `subscribeIpc(IPC_CHANNELS.<KEY>, cb)` 挂载即得最新值，返回取消函数        |
| **普通事件** (Event)  | 错过即错过（Toast 型、一次性提示、进度脉冲）             | `createEventChannel` 包装（`EventChannelSubscriber<T>`），返回取消函数                   | 经 `subscribeIpc(IPC_CHANNELS.<KEY>, cb)` 订阅，在 `useEffect` cleanup 中释放 |

**判据**：渲染层挂载迟到时，丢一条消息会不会导致 UI 显示错误状态？会 ➔ 粘性；只是少一次闪烁/提示 ➔ 事件。

铁律：

1. **事件不是状态源**。任何由事件驱动的 UI 状态，必须存在对应的 `invoke` 重取路径；事件只做「提示该刷新了」。渲染层持有的是缓存，不是第二真相源——缓存过期以重取为准，不以上次收到的事件为准。
2. **订阅必须成对释放**。消费侧 hook 的 effect cleanup 必须调用订阅返回的取消函数；禁止组件卸载后仍持有监听（泄漏的监听会在事件到达时对已卸载组件 setState）。
3. **高频流必须收敛**。速率可能达到每秒十次级的通道（进度、日志、字节级推送），消费侧必须节流 / 合并 / 窄选后再进状态，禁止逐事件 `setState` 引发整卡重渲染。工具：`useDebounceFn` / `useInterval`（同上一节），或自建 rAF 批量提交。
4. **禁止绕过包装层**。业务与壳层代码不得直接手写 `window.api[...]`；新增通道先补 `ElectronApi` 契约（`[IPC_CHANNELS.X]` 键）与 preload 桥接表条目，再通过 `lib/ipc.ts` 的 `subscribeIpc` 消费。

## 5. UI 组件选型与组件库优先 (Component-First)

实现任何 UI 功能、布局、状态指示与交互反馈时，**必须优先选用已安装的 Ant Design (antd) 组件库，严禁手写原生 HTML 标签或滥用 Tailwind 原子类拼装模拟已有组件（严禁重复造轮子）**。

包装组件（`AppCard` / `StatusTag` / `EllipsisText` / `AppLoadingIcon` 等）的具体用法细则另见 [docs/DESIGN.md](./docs/DESIGN.md) §5 recipes。

本项目覆盖了 antd 部分默认样式与组件级行为（加载图标、Select 行距、Segmented 间隙与轨道底色）。真源三处：`src/styles/antd-behaviors.css`（行为补丁 CSS）、`src/styles/antd-theme.ts` + `design-tokens.ts`（组件 token 覆盖，如 `Select.optionPadding` / `Segmented.trackBg`）、`AppProviders` 的 `ConfigProvider` 组件配置（把 `app-*` 类挂到节点上）。

### 1. 规范矩阵与查对表

| 业务场景 / UI 需求      | 优先标准组件 / 规范                                                    | 严禁的重复造轮子 Anti-Pattern                         |
| :---------------------- | :--------------------------------------------------------------------- | :---------------------------------------------------- |
| **状态小圆点 / 徽标**   | `<Badge color="var(--color-*)" />` 或 `status="success\|warning\|..."` | 裸手写 `<span className="size-2 rounded-full ..." />` |
| **状态标签 / 业务标记** | `<StatusTag tone="..." />` 或 `<Tag />`                                | 裸手写 `div/span` 拼装背景色与文字                    |
| **交互提示 / 悬浮说明** | `<Tooltip title="...">` 或 `<Popover>`                                 | 裸手写 CSS `hover:block` / 自定义悬浮层               |
| **操作按钮与加载反馈**  | `<Button loading={...}>`（配合 `loadingDelay`）                        | 裸手写 `<button>` 并手动插入 Spinner SVG              |
| **数据展示与空态骨架**  | `<Empty />` · `<Skeleton />` · `<Statistic />` · `<Descriptions />`    | 裸手写无数据提示、加载骨架占位                        |
| **卡片与容器布局**      | `<AppCard />`（统一规范）· `<Space />` · `<Flex />`                    | 随意手写裸 `div.card` 并随意覆盖边框与阴影            |

### 2. context7 MCP 文档即时查阅机制 (Docs-First)

在编写、封装或重构涉及第三方库（尤其是 Ant Design 组件、图标与 React 特性）的代码时，**严禁凭历史记忆盲猜 API、属性名或破坏性变更**：

1. **即时查阅最新契约**：必须调用 `context7` MCP 工具（先经 `resolve-library-id` 解析库标识如 `antd`，再通过 `query-docs` 查询精确组件 API 与用法示例）。
2. **版本与规范对齐**：本项目使用 Ant Design 现代版本，组件属性必须符合当前官方最新规范，禁止引入已过时或已被弃用的废弃属性。
3. **定制边界**：当组件库原生确有无法覆盖的特异化场景时（如 4 阶段多色堆叠进度条），允许使用语义化容器（如 Flex + ARIA）扩展，但前缀/后缀、小圆点及 Tooltip 交互仍必须最大化复用 AntD 基础原语。

### 3. 无边框窗口的拖拽区与浮层命中（Electron）

无边框窗口（`frame: false`）靠 `.drag-region`（`-webkit-app-region: drag`）让区域可拖动。**Electron 判定拖拽区是按几何矩形，而不是按 DOM 绘制层级**：任何 portal 浮层叠在拖拽区上方时，鼠标事件会被当成「拖窗口」吞掉，表现为 **hover 无高亮、点击无反应**，而键盘依然可用（不经过命中测试）—— 这个不对称是判断此问题的关键证据。

规则：

1. 拖拽区内的可交互元素（链接、按钮、开关）必须加 `.no-drag`；
2. **浮层要把 `no-drag` 挂在浮层根节点上**，而不是只加在触发按钮上：`<Dropdown rootClassName="no-drag">`、`<Popover rootClassName="no-drag">`、`<Tooltip overlayClassName="no-drag">`（antd 各组件挂载位置不同，以实际 popup 根节点为准；改完用 `getComputedStyle(popup).webkitAppRegion === 'no-drag'` 自检）；
3. 模态层（`Modal` / `message`）通常居中、不落在拖拽区内，但若浮层贴顶（如顶部溢层菜单），同样适用第 2 条。

> 实例：更新窗口的信息区整块是拖拽区，右上角「更多」菜单弹出后落在该矩形内，未加 `no-drag` 时用户手点无效、自动化测试却点得动（CDP 注入事件绕过浏览器进程的命中测试）—— 单靠 e2e 无法发现，必须真窗口手验。

## 6. 组件书写约定与七段式语义模板

### 1. 结构与导出纪律

- **一组件一文件夹**：组件一律为 `Xxx/index.tsx`（PascalCase 目录，本体实现而非桶文件，不触发 Biome `noBarrelFile`）。
- **Props 接口规范**：Props 类型必须使用 `export interface XxxProps` 声明（空 props 统一采用 `export type XxxProps = Record<string, never>`），禁止行内字面量。
- **导出与 Memo 规范**：展示卡片统一使用具名导出并包裹 `memo`（`export const X = memo(_X)`，杜绝 `export default`）；入口容器组件使用 `export { XFeature }`，不套 memo。
- **React Compiler 纪律**：全仓由 React Compiler 全自动接管依赖记忆化，禁止手写样板式 `useMemo` 与 `useCallback`；遵守组件纯函数渲染，严禁在 render 期间读写 `ref.current`（Biome `useReactCompiler` 为 error 刚性阻断）。展示组件按约定包裹外层 `memo(_Xxx)` 导出以阻断跨组件重渲染。

### 2. 组件代码七段式语义模板

组件源码必须严格按以下语义块自上而下单向布局，禁止状态、异步与副作用穿插混杂：

```tsx
// 1. 私有常量（模块级静态配置，组件外声明避免 re-render 重复分配内存）
const DEFAULT_PAGE_SIZE = 20;

// 2. 可抽离的纯逻辑/子渲染函数（无外部 hook 依赖，便于单独单测）
function formatItem(item: Item) { return ...; }

// 3. 组件本体（私有命名 _Xxx）
const _UserCard = (props: UserCardProps) => {
  // ① 变量声明、解构（Props 属性、全局 Store / Context / 多语言订阅）
  const { title, userId, onRefresh } = props;
  const { message } = App.useApp();
  useLingui(); // 多语言上下文订阅（与 App.useApp() 同属 ①）

  // ② 组件状态（useState, useRef, useReducer 等本地可变状态）
  const [filterText, setFilterText] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  // ③ 网络IO / 异步操作（useIpc, useManualRequest 等通信 Hooks）
  const { data, loading, runAsync } = useIpc(IPC_CHANNELS.USER_GET);

  // ④ 数据转换 / 派生（React Compiler 自动记忆化推导，无需手动 useMemo）
  const filteredList = data?.filter((item) => item.name.includes(filterText)) ?? [];

  // ⑤ 逻辑处理函数（事件响应回调、交互处理 handler）
  const handleItemClick = (id: string) => { ... };

  // ⑥ 组件 Effect（useEffect 外部系统同步、事件监听与清理）
  useEffect(() => { ... }, [userId]);

  // ⑦ 组件渲染（返回单一或片段 JSX 结构）
  return <AppCard title={title}>...</AppCard>;
};

// 4. Props 类型定义（必须具名 export interface）
export interface UserCardProps {
  title: string;
  userId: string;
  onRefresh?: () => void;
}

// 5. 导出与 Memo（展示组件统一 memo 包装具名导出）
export const UserCard = memo(_UserCard);
```

> **语义分块纪律**：
> 1. **静态在外、动态在内**：常量与纯函数必须提取到组件函数体外部，不占用重渲染开销。
> 2. **单向线性流**：函数体内严格遵循 `解构 ➔ State ➔ IO ➔ 派生 ➔ Handlers ➔ Effect ➔ JSX`。
> 3. **无内容跳过不颠倒**：若无“网络IO”或“Effect”，可保留单行注释占位或自然跳过，但绝不可颠倒相对顺序。

### 3. 自定义 Hook 七段式语义模板

自定义 hook 按与组件一致的语义顺序组织，属于**结构约定**：只锁各段相对顺序，**空段直接跳过、不写占位注释**。请求结果归 ③ 托管的边界与首屏骨架判据见 §3，订阅成对释放见 §4。

- **模块外层**：私有常量 → 可抽离纯函数（无 hook 依赖的数据映射/格式化，便于单测）→ `export function useXxx` 本体（具名导出）。入参类型复杂或返回契约被外部 Props 引用时可声明 `UseXxxOptions` / `UseXxxResult` interface；简单 hook 靠 TypeScript 推导返回类型即可。
- **函数体内顺序**：`① 参数与上下文解构 ➔ ② 本地交互 State/ref ➔ ③ 网络 IO（useIpc / useManualRequest）➔ ④ 数据转换与派生 ➔ ⑤ 动作与事件处理函数 ➔ ⑥ Effect ➔ ⑦ 返回契约对象`。
  - ② 放搜索词、选中项、`activeAction` 等本地 UI/交互状态；④⑤ 遵守本节 1 的 React Compiler 纪律。
  - ⑦ 返回一个集中的契约对象（ViewModel 与业务动作函数）；透传受控变更时用 `onXxxChange` 等业务语义命名，不把一组裸 `setXxx` 散给组件。

```ts
import { IPC_CHANNELS } from '@app/shared/constants/ipc-channels';
import { useEffect, useState } from 'react';
import { useIpc } from '@/hooks/useIpc';

// 可抽离纯函数（无 hook 依赖，便于单测；私有常量同样声明在模块外层）
const matchesKeyword = (title: string, keyword: string) => title.includes(keyword);

export function useNotes() {
  // ② 本地交互 State（搜索词等纯 UI 状态；空段 ① 直接跳过）
  const [keyword, setKeyword] = useState('');

  // ③ 网络 IO（单接口 useIpc；多通道编排 useManualRequest）
  const {
    data,
    error,
    loading: isLoading,
    run: fetchNotes,
    refresh,
  } = useIpc(IPC_CHANNELS.NOTES_LIST);

  // ④ 数据转换与派生（data ?? null 约定与首屏骨架判据见 §3）
  const notes = data?.filter((n) => matchesKeyword(n.title, keyword)) ?? null;

  // ⑤ 动作与事件处理函数
  const handleRefresh = () => void refresh().catch(() => undefined);

  // ⑥ Effect（挂载首拉显式触发；订阅释放见 §4）
  useEffect(() => {
    fetchNotes();
  }, [fetchNotes]);

  // ⑦ 返回契约对象（集中暴露 ViewModel 与业务动作）
  return {
    notes,
    error,
    isLoading,
    keyword,
    onKeywordChange: setKeyword,
    onRefresh: handleRefresh,
  };
}
```

## 7. 国际化 (i18n)

- **源码直书中文**：文案以 LinguiJS 的 `t` 宏包裹（`t`文案``），中文原文即 msgid（Source-as-Key），杜绝层级 JSON 键名。
- **提取与完整性校验**：改动文案后必须在根目录执行 `pnpm i18n:extract` 抽词条，**补译 `en-US/messages.po` 前必须先读 [.agents/rules/i18n-copy.md](../../.agents/rules/i18n-copy.md)**（遵守 R1–R11、术语表、长度预算与自检清单），随后运行 `pnpm i18n:check`（缺译即失败）。
- **动态按需加载**：`locales/i18n.ts` 经 `dynamicActivate` 动态加载语言包 Chunk，组件通过 `useLingui()` 响应式监听语言切换。
- **首帧语言引导**：主进程创建窗口时把语言偏好写进 URL query（`STARTUP_LANGUAGE_QUERY_KEY`），渲染入口挂载 React 前完成激活，保证首帧即为目标语言，不闪 Source-as-Key 中文：home 入口在 `activateStartupLocale()` 中 `await` 动态语言包 Chunk（启动壳遮挡等待期）；updater 入口静态内联两个语言包（`locales/preloaded-messages.ts`）并 `activateStartupLocaleSync()` 同步激活，首帧即带文案、无空白帧。运行时切换仍由 `AppProviders` 经 `config:event:changed` 驱动。

## 8. 提交前门禁

- 根目录执行：`pnpm typecheck` · `pnpm lint` · `pnpm test`。
- 文案改动追加执行：`pnpm i18n:check`。
