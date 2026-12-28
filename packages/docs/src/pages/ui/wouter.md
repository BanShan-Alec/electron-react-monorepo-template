---

title: 路由（Wouter）
description: 采用轻量级 Wouter 驱动，自定义 state 版 hash hook 适配本地 file:// 协议与 React 路由过渡。
---

# 路由（Wouter）

> **TL;DR**：采用轻量级 Wouter 替代 React Router；在 Electron 桌面端用自定义 `useTransitionHashLocation`（基于 React state 的 Hash 路由）适配 `file://` 并承接 `<ViewTransition>` transition type，Tab 切换以 `<Activity>` 常驻面板触发进出动画，未知路径用 `replace` 兜底重定向，路由切换轨迹自动写入系统日志。

## 1. 选型理由

桌面客户端内部的页面切换面临两大特定约束：

1. **本地 `file://` 协议限制**：生产打包态窗口直接加载本地静态 HTML。若采用 Browser History API，页面刷新或深层跳转时因缺乏服务端 rewrite，将直接触发 `ERR_FILE_NOT_FOUND`。Hash 路由（`#/...`）完全在片段内解析，天然适配本地协议。
2. **轻量体积与低侵入**：Wouter 无需侵入式路由配置树，更适合多窗口桌面应用的轻量壳层。

官方参考：[Wouter 文档（自定义 Location Hook）](https://github.com/molefrog/wouter#customizing-the-location-hook)（读它能确认 `useHashLocation` 如何替换默认 History hook，以及 `Switch` / `Route` / `Redirect` 的匹配语义）。

## 2. 核心机制

```mermaid
flowchart LR
  URL["file://index.html#/path"] --> Hook["Router hook={useTransitionHashLocation}"]
  Hook --> NavLog["NavigationLogger<br/>logger.info('Route changed')"]
  Hook --> Panels["Activity visible / hidden 显隐切换"]
  Panels -->|"/dashboard"| Dash["DashboardFeature + ViewTransition"]
  Panels -->|"/architecture"| Arch["ArchitectureFeature + ViewTransition"]
  Panels -->|"未知路径"| Redir["Redirect to='/dashboard' replace"]
  Panels -->|"/docs"| Docs["DocsFeature 首次访问才挂载<br/>iframe DOM 常驻 + ViewTransition"]
```

### 挂载 Hash 路由协议

在主窗口入口根部挂载 `<Router hook={useTransitionHashLocation} hrefs={hashHrefs}>`。wouter 自带的 `useHashLocation` 走 `useSyncExternalStore`，更新会被强制为同步 lane 而吞掉 `addTransitionType`；[useTransitionHashLocation](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/renderer/src/hooks/useTransitionHashLocation.ts) 改用 React `useState` 承接 `hashchange`，使 Header 的 `startTransition` 能驱动 `<ViewTransition>`。挂载前调用 `restoreLastActiveTabHash()`，在托盘关闭销毁主窗口并重建后恢复上次停留的 Tab（实现见 [tab-preference.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/renderer/src/lib/tab-preference.ts)）：

→ 源码：[packages/renderer/src/entries/home/index.tsx](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/renderer/src/entries/home/index.tsx)

```tsx
// 真实源码摘录（省略上方 import 与注释）
applyColorScheme(useAppStore.getState().resolvedTheme);
restoreLastActiveTabHash();

const hashHrefs = (href: string) => `#${href}`;

async function bootstrap(): Promise<void> {
  // 语言包先于 React 挂载激活：首帧即为目标语言，不闪 Source-as-Key 中文源文案
  await activateStartupLocale();

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <AppProviders>
        <Router hook={useTransitionHashLocation} hrefs={hashHrefs}>
          <StartupReadyNotifier />
          <CloseBehaviorDialog />
          <App />
        </Router>
      </AppProviders>
    </StrictMode>,
  );
}
```

### 路由日志与 Tab 面板切换

`NavigationLogger` 监听 `useLocation()` 变化并落盘记录路由轨迹；主内容区三个 Tab 各用一个 `<Activity>` 包同配置的 `<ViewTransition>`：隐藏态 `display: none` 保留 DOM 与 state 并清理 Effects（暂停后台轮询），重新显示触发 `enter` 动画、隐藏触发 `exit` 动画。`/docs` 首次访问才挂载 `docsMounted`，避免隐藏 iframe 在启动时提前联网；未知路径渲染 `<Redirect to="/dashboard" replace />`：

→ 源码：[packages/renderer/src/entries/home/App.tsx](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/renderer/src/entries/home/App.tsx)

```tsx
// 真实源码节选：看板面板（架构与文档站面板同构）
<Activity mode={isDashboard ? 'visible' : 'hidden'}>
  <ViewTransition default="none" enter={TAB_ENTER_CLASSES} exit={TAB_EXIT_CLASSES}>
    <div className="absolute inset-0 bg-background overflow-y-auto stable-scrollbar">
      <div className="max-w-7xl mx-auto p-6">
        <DashboardFeature />
      </div>
    </div>
  </ViewTransition>
</Activity>;
```

## 3. 桌面端避坑注意事项

- **生产打包严禁切回 Browser History API**：切勿在主窗口或多窗口中使用 HTML5 History 路由；一旦在 `file://` 本地路径下触发刷新或路径跳转，Chromium 会报 `ERR_FILE_NOT_FOUND` 导致白屏。
- **未知路径必须带 `replace` 属性**：兜底路由写 `<Redirect to="/dashboard" replace />`，防止把非法路径压入 Hash 历史栈导致用户后退时陷入重定向死循环。
- **不要给三个面板的 `<ViewTransition>` 写同一个固定 `name`**：同一名称的退场与入场会被浏览器合并成 `share` 而非各自的 `exit/enter`；同时用 CSS 关掉默认 `::view-transition-old(root)` 全屏交叉淡化，否则整页旧快照会盖住面板滑动并拖慢收尾。
- **MPA 辅助窗口不引入主路由树**：更新窗口（Updater）等独立物理窗口拥有各自独立的 HTML 入口（见 [多窗口入口](/architecture/multi-window)），不要把主应用的 Wouter 路由树引到辅助窗口中。

## 延伸阅读

- 想看主窗口和更新窗口为什么拆成多个独立页面入口而不是全塞在一个单页里 → 见 [多窗口入口](/architecture/multi-window)
- 想看每个路由对应的页面目录和业务代码是怎么拆分的 → 见 [功能域组织](/architecture/feature-domains)
- 想看文档页签在离线时怎么继续阅读、切走后再切回来为什么不刷新 → 见 [文档站缓存与遥测](/ui/docs-cache-telemetry)
