---

title: 路由（Wouter）
description: 采用轻量级 Wouter 驱动，useHashLocation 深度适配本地 file:// 协议。
---

# 路由（Wouter）

> **TL;DR**：采用轻量级 Wouter 替代 React Router；在 Electron 桌面端使用 `useHashLocation`（Hash 路由）适配本地 `file://` 加载协议，未知路径用 `replace` 兜底重定向，路由切换轨迹自动写入系统日志。

## 1. 为什么选 Wouter 而不是 React Router

先区分一个前提：生产打包态 Electron 直接以 `file://` 加载本地 HTML，这排除的是基于 pathname 的 Browser 路由（如 React Router 的 `BrowserRouter`）——没有服务端 rewrite，刷新或深跳会请求不存在的磁盘文件路径并报 `ERR_FILE_NOT_FOUND`。Hash 路由（`#/...`）能把路径收在 URL 片段里，所以 **React Router 的 `HashRouter` 在 `file://` 下同样能跑**。本仓不选它，真正原因是以下三点：

1. **主窗口只有 3 个扁平 Tab，用不上数据路由的大部分能力**：应用本身是 Electron 多窗口 MPA（home 与 updater 各有独立 HTML 入口），主窗口只有 `/dashboard`、`/architecture`、`/docs` 三个平级 Tab。没有嵌套路由 `<Outlet>`、`loader` / `action` 数据加载管线、SSR 水合或路由级代码分割树——React Router 大量核心复杂度服务于这些场景，在这里全部闲置。
2. **冷启动包体差异大**：Wouter 核心极小（[官方 README](https://github.com/molefrog/wouter#readme) 自标 **2.1 KB gzip**，并将对比 React Router 标为 18.7 KB；后者数字随版本有差异，此处只说明量级差）。桌面端本地首屏对 vendor 包体敏感，没必要为三个平级 Tab 引入完整路由框架运行时。
3. **`hook` 接口极简，显隐与缓存完全交给壳层**：Wouter 的核心就是一个返回 `[location, navigate]` 的 location hook（本仓注入 `useHashLocation`），便于在 React 挂载前改写启动 hash、拼接启动 query；顶部的 `<Activity>` 保活、条件挂载与 `visibility` 保活完全由 `App.tsx` 自行编排，不需要迁就路由器的 Outlet 渲染模型。

官方参考：[Wouter 文档（自定义 Location Hook）](https://github.com/molefrog/wouter#customizing-the-location-hook)（读它能确认 `useHashLocation` 如何替换默认 History hook，以及 `navigate` 与 `Redirect` 的语义）。

## 2. 核心机制

```mermaid
flowchart LR
  URL["file://index.html#/path"] --> Hook["Router hook={useHashLocation}"]
  Hook --> NavLog["NavigationLogger<br/>logger.info('Route changed')"]
  Hook --> Panels["按 Tab 选择缓存策略"]
  Panels -->|"/dashboard"| Dash["DashboardFeature<br/>Activity 保活 + CSS 进场"]
  Panels -->|"/architecture"| Arch["ArchitectureFeature<br/>条件挂载 + CSS 进场"]
  Panels -->|"/docs"| Docs["DocsFeature<br/>visibility 保活 + WAAPI 进场"]
  Hook -->|"未知路径"| Redir["Redirect to='/dashboard' replace"]
```

### 挂载 Hash 路由协议

在主窗口入口根部挂载 `<Router hook={useHashLocation}>`，包住路由切换与全局壳层组件。挂载前会先调用 `restoreLastActiveTabHash()`（见 [tab-preference.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/renderer/src/lib/tab-preference.ts)）：当启动 URL 不带 hash 时，从 `localStorage` 恢复上次停留的 Tab 到 hash，使托盘关闭销毁主窗口并重建后仍能回到原 Tab（显式 hash 深链优先）；路由切换本身保持 wouter 原生同步导航。

→ 源码：[packages/renderer/src/entries/home/index.tsx](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/renderer/src/entries/home/index.tsx)

```tsx
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProviders>
      <Router hook={useHashLocation}>
        <StartupReadyNotifier />
        <CloseBehaviorDialog />
        <App />
      </Router>
    </AppProviders>
  </StrictMode>,
);
```

### 三种 Tab 缓存策略

`<Activity>` 是 React 19 官方提供的子树边界组件：通过 `mode="visible" | "hidden"` 切换显隐，切到 `hidden` 时设 `display: none` 保留 DOM 与组件 state，但会清理 Effects（暂停定时器、轮询与订阅）；切回 `visible` 时恢复显示并重新执行 Effects setup。它与普通 keep-alive 的核心区别就在「保留 UI 状态，但不让后台副作用继续空转」。

官方参考：[React `<Activity>` 官方文档](https://react.dev/reference/react/Activity)（读它能确认 `mode` 取值、隐藏时的 Effects 清理规则与预渲染行为）。

`NavigationLogger` 监听 `useLocation()` 变化并落盘路由轨迹；主区域不做统一保活，而是按三个 Tab 各自的状态与挂载开销选三种策略（进场动画统一为 200ms、24px 位移 + 淡入，未知路径渲染 `<Redirect to="/dashboard" replace />`）：

- **总览看板 — `<Activity>` 保活（留 DOM、停副作用）**：`<Activity mode>` 常驻，隐藏时设 `display: none` 并清理 Effects（系统信息 1s 轮询随之停止）；切回不重挂 9 张卡片、CSS 类 `.tab-panel-enter` 随重显重播，重显时重跑一次挂载拉取刷新数值。
- **调用链路 — 不缓存（条件挂载）**：只在 `isArchitecture` 时挂载，切走即卸载，后台零副作用驻留；每次切入重新挂载并播放 `.tab-panel-enter`。
- **文档站 — `visibility` 保活（全保留、手动播动画）**：首次访问后由 `docsMounted` 常驻，切走用 `invisible`（`visibility: hidden`）保住 iframe 节点、布局尺寸与阅读位置，不改 `useDocsFrame` 计时器；因 `visibility` 翻转不重播 CSS keyframe，切入时用同参数 `element.animate` 播放。

→ 源码：[packages/renderer/src/entries/home/App.tsx](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/renderer/src/entries/home/App.tsx)

```tsx
// 真实源码节选：三种缓存策略的主 JSX
<>
  <Activity mode={isDashboard ? 'visible' : 'hidden'}>
    <div className="tab-panel-enter absolute inset-0 overflow-y-auto stable-scrollbar">
      <div className="max-w-7xl mx-auto p-6">
        <DashboardFeature />
      </div>
    </div>
  </Activity>
  {isArchitecture && (
    <div className="tab-panel-enter absolute inset-0 overflow-y-auto stable-scrollbar">
      <div className="max-w-7xl mx-auto p-6">
        <ArchitectureFeature />
      </div>
    </div>
  )}
  {(docsMounted || isDocs) && (
    <div
      ref={docsPanelRef}
      aria-hidden={!isDocs}
      className={isDocs ? 'absolute inset-0' : 'absolute inset-0 invisible pointer-events-none'}
    >
      <DocsFeature />
    </div>
  )}
</>;
```

## 3. 桌面端避坑注意事项

- **生产打包严禁切回 Browser History API**：切勿在主窗口或多窗口中使用 HTML5 History 路由；一旦在 `file://` 本地路径下触发刷新或路径跳转，Chromium 会报 `ERR_FILE_NOT_FOUND` 导致白屏。
- **未知路径必须带 `replace` 属性**：兜底路由必须写 `<Redirect to="/dashboard" replace />`，防止把非法路径压入 Hash 历史栈导致用户后退时陷入重定向死循环。
- **MPA 辅助窗口不引入主路由树**：更新窗口（Updater）等独立物理窗口拥有各自独立的 HTML 入口（见 [多窗口入口](/architecture/multi-window)），不要把主应用的 Wouter 路由树引到辅助窗口中。
- **显隐方式决定 CSS 动画能否重播**：`visibility` 切换不改布局盒，不会重播 CSS keyframe（文档站因此用 `element.animate`）；`display: none` 会重建布局盒，可重播 `.tab-panel-enter`（看板 `<Activity>` 因此能直接复用 CSS 类）。

## 延伸阅读

- 想看主窗口和更新窗口为什么拆成多个独立页面入口而不是全塞在一个单页里 → 见 [多窗口入口](/architecture/multi-window)
- 想看每个路由对应的页面目录和业务代码是怎么拆分的 → 见 [功能域组织](/architecture/feature-domains)
- 想看文档页签在离线时怎么继续阅读、切走后再切回来为什么不刷新 → 见 [文档站缓存与遥测](/ui/docs-cache-telemetry)
