---

title: 路由（Wouter）
description: 采用轻量级 Wouter 驱动，useHashLocation 深度适配本地 file:// 协议。
---

# 路由（Wouter）

> **TL;DR**：采用轻量级 Wouter 替代 React Router；在 Electron 桌面端使用 `useHashLocation`（Hash 路由）适配本地 `file://` 加载协议，未知路径用 `replace` 兜底重定向，路由切换轨迹自动写入系统日志。

## 1. 选型理由

桌面客户端内部的页面切换面临两大特定约束：

1. **本地 `file://` 协议限制**：生产打包态窗口直接加载本地静态 HTML。若采用 Browser History API，页面刷新或深层跳转时因缺乏服务端 rewrite，将直接触发 `ERR_FILE_NOT_FOUND`。Hash 路由（`#/...`）完全在片段内解析，天然适配本地协议。
2. **轻量体积与低侵入**：Wouter 无需侵入式路由配置树，更适合多窗口桌面应用的轻量壳层。

官方参考：[Wouter 文档（自定义 Location Hook）](https://github.com/molefrog/wouter#customizing-the-location-hook)（读它能确认 `useHashLocation` 如何替换默认 History hook，以及 `Switch` / `Route` / `Redirect` 的匹配语义）。

## 2. 核心机制

```mermaid
flowchart LR
  URL["file://index.html#/path"] --> Hook["Router hook={useHashLocation}"]
  Hook --> NavLog["NavigationLogger<br/>logger.info('Route changed')"]
  Hook --> Switch["Switch 路由匹配"]
  Switch -->|"/dashboard"| Dash["DashboardFeature"]
  Switch -->|"/architecture"| Arch["ArchitectureFeature"]
  Switch -->|"/*"| Redir["Redirect to='/dashboard' replace"]
  Hook -.->|"location.startsWith('/docs')"| Docs["DocsFeature<br/>首次访问挂载 + visibility keep-alive"]
```

### 挂载 Hash 路由协议

在主窗口入口根部挂载 `<Router hook={useHashLocation}>`，包住路由切换与全局壳层组件。挂载前会先调用 `restoreLastActiveTabHash()`（见 [tab-preference.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/renderer/src/lib/tab-preference.ts)）：当启动 URL 不带 hash 时，从 `localStorage` 恢复上次停留的 Tab 到 hash，使托盘关闭销毁主窗口并重建后仍能回到原 Tab（显式 hash 深链优先）；内容区不使用 `ViewTransition`：看板单独放在 `<Activity>` 中常驻（切回不重挂载 9 张卡片、隐藏时暂停系统信息轮询），调用链路条件挂载，看板与调用链路由 `.tab-panel-enter` 纯 CSS 类播放进场动画；文档站为保住 iframe 布局尺寸继续用 `visibility` 隐藏，因 `visibility` 翻转不会重播 CSS keyframe，切入时改用同参数的 `element.animate` 播放，不阻塞原生路由切换：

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

### 路由日志与未知路径兜底重定向

`NavigationLogger` 监听 `useLocation()` 变化并落盘记录路由轨迹；看板用 `<Activity mode>` 切换显隐而非卸载，调用链路在 `isArchitecture` 时条件挂载，`/docs` 在初次访问后保持挂载（`docsMounted`）并用 `invisible` 隐藏以避免重载 iframe；未知路径统一 `<Redirect to="/dashboard" replace />`：

→ 源码：[packages/renderer/src/entries/home/App.tsx](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/renderer/src/entries/home/App.tsx)

```tsx
// 真实源码节选：看板 Activity 与调用链路条件挂载
<Activity mode={isDashboard ? 'visible' : 'hidden'}>
  <div className="tab-panel-enter absolute inset-0 overflow-y-auto stable-scrollbar">
    <div className="max-w-7xl mx-auto p-6">
      <DashboardFeature />
    </div>
  </div>
</Activity>;

{
  isArchitecture && (
    <div className="tab-panel-enter absolute inset-0 overflow-y-auto stable-scrollbar">
      <div className="max-w-7xl mx-auto p-6">
        <ArchitectureFeature />
      </div>
    </div>
  );
}

{
  !isKnownRoute && <Redirect to="/dashboard" replace />;
}
```

## 3. 桌面端避坑注意事项

- **生产打包严禁切回 Browser History API**：切勿在主窗口或多窗口中使用 HTML5 History 路由；一旦在 `file://` 本地路径下触发刷新或路径跳转，Chromium 会报 `ERR_FILE_NOT_FOUND` 导致白屏。
- **未知路径必须带 `replace` 属性**：兜底路由必须写 `<Redirect to="/dashboard" replace />`，防止把非法路径压入 Hash 历史栈导致用户后退时陷入重定向死循环。
- **MPA 辅助窗口不引入主路由树**：更新窗口（Updater）等独立物理窗口拥有各自独立的 HTML 入口（见 [多窗口入口](/architecture/multi-window)），不要把主应用的 Wouter 路由树引到辅助窗口中。

## 延伸阅读

- 想看主窗口和更新窗口为什么拆成多个独立页面入口而不是全塞在一个单页里 → 见 [多窗口入口](/architecture/multi-window)
- 想看每个路由对应的页面目录和业务代码是怎么拆分的 → 见 [功能域组织](/architecture/feature-domains)
- 想看文档页签在离线时怎么继续阅读、切走后再切回来为什么不刷新 → 见 [文档站缓存与遥测](/ui/docs-cache-telemetry)
