---

title: React 组件编写规范（React Conventions）
description: 说明 React Compiler 下的组件目录、组件与自定义 Hook 七段式分区、manual-only 请求与 IPC 订阅清理约定。
---

# React 组件编写规范（React Conventions）

> **TL;DR**：React Compiler 在编译期接管常规依赖记忆化；组件按「一组件一文件夹（`Xxx/index.tsx`）」组织并与自定义 Hook 共同遵循七段式语义顺序（组件终点为 JSX，Hook 终点为返回契约对象），异步请求强制 `manual-only`（单通道用 `useIpc`，多通道编排用 `useManualRequest`），IPC 订阅必须在 `useEffect` cleanup 中成对释放。

## 1. 为什么约定 Hooks 与组件七段式

桌面客户端常驻运行且跨进程事件密集，手动在每个计算与回调上包裹 `useMemo` / `useCallback` 既增加样板代码，也容易因漏写依赖引发闭包陈旧；同时若允许组件或 Hook 自动轮询，后台常驻时会导致 IPC 频发。

工程采用三项互锁约束以换取可预测的运行行为与低审查成本：

1. **编译期自动记忆化**：在 [Vite 配置](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/renderer/vite.config.ts) 中通过 `@vitejs/plugin-react` 开启 `react({ compiler: true })`（底层走基于 Rust 的 `oxc-transform-react`，不引入 Babel）；在 [Biome 配置](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/biome.json) 中启用 `nursery.useReactCompiler: "error"`，在 lint 阶段拦截违反 React 纯度规则的写法（如 render 期间读写 `ref.current`）。
2. **一组件一文件夹与七段式骨架**：组件目录即实体，组件与自定义 Hook 内部职责自上而下单向排列（Hook 空段自然跳过），降低人机阅读与审查成本。
3. **显式触发异步请求**：禁用隐式轮询与自动重取，所有 IPC 均需用户操作或挂载 `useEffect` 显式触发。

→ 官方文档：[React Compiler（react.dev）](https://react.dev/learn/react-compiler)，读它可了解编译器自动记忆化的工作边界及 Rules of React 纯度校验要求。

## 2. 核心机制

```mermaid
flowchart LR
  A["1-2. 解构与本地 State"] --> B["3. 网络 IO（useIpc / useManualRequest）"]
  B --> C["4. 派生计算（Compiler 自动记忆化）"]
  C --> D["5. 事件 Handler"]
  D --> E["6. Effect（挂载触发 + 订阅 cleanup）"]
  E --> F["7. JSX 纯展示渲染"]
```

组件与自定义 Hook 七段式规则唯一真源见 [packages/renderer/AGENTS.md](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/renderer/AGENTS.md) §6（组件结构与 Props 导出见 §6.1–§6.2，自定义 Hook 模板与豁免边界见 §6.3）。

### 一组件一文件夹目录形态

所有 React 组件采用独立文件夹 `Xxx/index.tsx`（PascalCase 目录），将私有样式、私有 Hook 与纯逻辑辅助模块收敛在同级目录下，不对外暴露内部实现。以复杂组件 `CodeHighlight` 为例：

→ 源码：[packages/renderer/src/components/ui/CodeHighlight/index.tsx](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/renderer/src/components/ui/CodeHighlight/index.tsx)

```text
src/components/ui/CodeHighlight/
├── index.tsx                # 组件本体实现（JSX 渲染与 Props 接口定义）
├── highlight.css            # 组件专属局部样式
├── hooks/
│   └── useCodeHighlight.ts  # 组件专属私有 Hook
└── lib/
    └── codeHighlight.ts     # 组件专属纯逻辑辅助模块
```

`Xxx/index.tsx` 本身包含组件实现逻辑，并非只做 `export *` 重导出的桶文件；Biome `noBarrelFile` 规则说明与禁止双导出（Dual Export）约束见 [代码规范与风格（Biome）](/engineering/biome)。

### 七段式固定分区骨架

组件函数体严格按「解构 → State → IO → 派生 → Handlers → Effect → JSX」自上而下排列，静态常量与纯函数置于组件外部：

→ 源码：[packages/renderer/src/features/counter/components/CounterCard/index.tsx](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/renderer/src/features/counter/components/CounterCard/index.tsx)

```tsx
// 节选：七段式组件骨架（完整 JSX 与 Props 字段见源码）
const _CounterCard = (props: CounterCardProps) => {
  // 变量声明、解构
  const { count, step, onStepChange, isUpdating, onIncrement, onDecrement, onReset } = props;
  useLingui();
  // 组件状态 / 网络IO（无内容可保留注释或自然跳过）
  // 数据转换（React Compiler 自动记忆化，无需手动 useMemo）
  const selectOptions = toSelectOptions(STEP_OPTIONS);
  // 逻辑处理函数 / 组件Effect
  // 组件渲染
  return <AppCard title={/* ... */}>{/* ... */}</AppCard>;
};

interface CounterCardProps {
  /* ... */
}
export const CounterCard = memo(_CounterCard);
```

### 自定义 Hook 七段式映射

自定义 Hook 复用组件函数体的 ①～⑥ 相对顺序，模块外层按「私有常量 → 可抽离纯函数 → `export function useXxx` 本体」组织；核心差异是第 ⑦ 段以集中的返回契约对象（ViewModel 与业务动作）替代 JSX，空段直接跳过不写占位注释，简单 Hook 靠 TypeScript 推导返回类型而不强制声明 `UseXxxResult`。纯 UI / 交互控制状态（如搜索词、选中项）放 ②，请求结果状态归 ③ 的请求 Hook 托管（模板与豁免特例标记见 [packages/renderer/AGENTS.md](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/renderer/AGENTS.md) §6.3 与 §3）。

### manual-only 请求与订阅清理闭环

- **请求收口**：[Biome 配置](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/biome.json) 通过 `style.noRestrictedImports` 禁止业务直接导入 `ahooks` 的 `useRequest`（仅豁免底层封装本身）。单通道调用一律使用 [useIpc](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/renderer/src/hooks/useIpc.ts)，多通道编排使用 [useManualRequest](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/renderer/src/hooks/useManualRequest.ts)（内部写死 `manual: true` 与 `150ms` `loadingDelay`）。
- **请求状态托管与首屏骨架**：业务 Hook 直接消费请求 Hook 返回的 `data` / `error` / `loading`，不把请求响应再镜像进 `useState`（交互控制态与事件状态机特例须注明理由）。由于默认 150ms `loadingDelay` 会让快于 150ms 完成的请求 `loading` 全程为 `false`，首屏骨架应按「数据是否返回」判定而非单看 `loading`（精确公式与可空数据约定见 [packages/renderer/AGENTS.md](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/renderer/AGENTS.md) §3）。
- **订阅清理**：Preload 暴露的粘性/事件推送通道统一经 `subscribeIpc` 订阅并返回取消函数，Hook 必须在 `useEffect` 的清理函数中成对注销，防止窗口常驻期间重复累加监听器：

→ 源码：[packages/renderer/src/features/updater/hooks/useUpdater.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/renderer/src/features/updater/hooks/useUpdater.ts)

```ts
// 节选：useEffect 订阅主进程状态与进度推送，并在 cleanup 成对取消
useEffect(() => {
  // 状态流转订阅：updater:event:state 为粘性通道，订阅瞬间即重放最新快照（含开窗即查判定）
  const unsubState = subscribeIpc(IPC_CHANNELS.UPDATER_EVENT_STATE, (next) => {
    setSnapshot(next);
    if (!autoCheckEvaluatedRef.current) {
      autoCheckEvaluatedRef.current = true;
      if (shouldAutoCheckOnOpen(next.state)) {
        void runAction(callIpc(IPC_CHANNELS.UPDATER_CHECK, { source: 'window-auto' }));
      }
    }
  });

  // 下载进度流式订阅：进度不是完整快照，仅叠加在前一状态上
  const unsubProgress = subscribeIpc(IPC_CHANNELS.UPDATER_EVENT_PROGRESS, (progress) => {
    // 只有正在下载时才叠加进度：取消/失败后迟到的进度事件不得把状态拨回 downloading
    setSnapshot((prev) => (prev?.state === 'downloading' ? { ...prev, progress } : prev));
  });

  return () => {
    unsubState();
    unsubProgress();
  };
}, []);
```

## 3. 桌面端避坑注意事项

- **不要为了“清零”而盲删必要的 `useCallback`**：避免样板式 `useMemo` / `useCallback`；但如 DOM 测量观察者或稳定性敏感的 Effect 依赖仍可按实际引用需求保留显式 `useCallback`。
- **IPC 订阅防陈旧闭包**：`useEffect` 监听回调读取最新状态时，应优先使用函数式更新 `setSnapshot((prev) => ...)`，避免捕获挂载期旧值。
- **Props 命名与导出一致性**：新写组件统一声明具名 `export interface <ComponentName>Props`（禁止 `I` 前缀与行内类型），展示组件统一采用 `export const Xxx = memo(_Xxx)` 具名导出。
- **禁止在组件中裸写 `console.log`**：生产构建不会将 renderer `console` 落盘，业务与异常叙事应统一走全局 `logger`。

## 延伸阅读

- 想看全仓代码格式化、导入限制与禁止桶文件的检查规则 → 见 [代码规范与风格（Biome）](/engineering/biome)
- 想看渲染层如何按业务功能域划分目录并隔离域间依赖 → 见 [功能域组织（Feature Domains）](/architecture/feature-domains)
- 想看渲染进程如何按消费时机接收主进程的初始状态与事件重放 → 见 [渲染进程状态初始化（Renderer Initialization）](/architecture/renderer-initialization)
