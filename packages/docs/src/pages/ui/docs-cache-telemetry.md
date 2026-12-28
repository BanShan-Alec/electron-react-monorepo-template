---

title: 文档站缓存与遥测（Web-Telemetry）
description: Service Worker 保证文档站离线可读，Web 遥测以生产环境懒加载采集访问统计与 Web Vitals，上报失败不影响阅读。
---

# 文档站缓存与遥测（Web-Telemetry）

> **TL;DR**：离线侧用 Service Worker 显式 Cache Storage 缓存页面与资源（导航 network-first、`assets/` cache-first），断网回退 `offline.html`；遥测侧仅在生产构建中懒加载初始化第三方 Web 埋点 SDK，采集访问统计与 Web Vitals，并以能力检测与异常兜底保证上报失败不影响阅读。

## 1. 离线可读与访问体验可观测

文档站同时部署在公开 GitHub Pages 与应用内嵌 iframe 中。离线侧要解决「访问过一次后断网仍可读、应用内切 tab 不丢状态」，遥测侧要回答「页面访问量有多少、真实加载性能（Web Vitals）如何」，同时埋点本身不能拖慢首屏或干扰交互：

1. **HTTP 缓存只是 best-effort**：GitHub Pages 仅下发 `Cache-Control: max-age=600`，过期或被淘汰后离线就会落入 Chromium 错误页。
2. **不做全量 precache**：对整站静态产物做预缓存会带来高昂首访成本与每次部署全量重算，因此只在运行时按访问动态缓存。
3. **必须由文档站同源注册**：应用顶层为 `file://` 或 `localhost`，与 GitHub Pages 跨 origin，只能由文档站自身注册 Service Worker。

官方参考：[MDN Service Worker API](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API)（读它能厘清 `install`/`activate`/`fetch` 生命周期、`registration.scope` 同源范围限制以及 `CacheStorage` 与 HTTP 缓存的层级关系）。

## 2. 核心机制

```mermaid
flowchart TB
  subgraph HTTP["HTTP 缓存（best-effort）"]
    H1[iframe 请求] --> H2{缓存新鲜?}
    H2 -->|是| H3[直接返回缓存]
    H2 -->|否| H4[条件请求 / 网络]
    H4 --> H5{在线?}
    H5 -->|是| H6[304 用缓存 / 200 更新]
    H5 -->|否| H7[Chromium 错误页]
  end
  subgraph SW["Service Worker（显式缓存）"]
    S1[iframe 请求] --> S2{SW 已控制页面?}
    S2 -->|否 首次| S3[走网络 + 回传当前页资源]
    S2 -->|是| S4{请求类型}
    S4 -->|导航| S5[network-first<br/>缓存 / offline.html]
    S4 -->|assets| S6[cache-first]
    S4 -->|其他同源| S7[stale-while-revalidate]
  end
```

### 同源请求三路缓存分发

SW 拦截同源且匹配 `SCOPE_PATH` 的 `GET` 请求并按资源类型分流：

- **导航请求**：`networkFirst` 显式携带 `cache: 'no-cache'` 绕过 `max-age=600`，在线优先拿最新 HTML，断网回退缓存或 `offline.html`；
- **`assets/` 资源**：构建带哈希的静态资产走 `cacheFirst`；
- **其余同源请求**：走 `staleWhileRevalidate`，兼顾命中速度与后台刷新。

→ 源码：[packages/docs/public/sw.js](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/docs/public/sw.js)

```js
// 节选：同源 GET 请求的三路缓存分发
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE_PATH)) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request));
    return;
  }

  if (url.pathname.startsWith(`${SCOPE_PATH}assets/`)) {
    event.respondWith(cacheFirst(request));
    return;
  }

  event.respondWith(staleWhileRevalidate(request));
});
```

### 首访补缓存与嵌入自感知

[vocs.config.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/docs/vocs.config.ts) 仅在非 `dev` 态注入 SW 注册脚本（携带 `updateViaCache: 'none'`），并在 `navigator.serviceWorker.ready` 后通过 `postMessage({ type: 'CACHE_URLS' })` 回传首屏 HTML 与已加载资源，补齐首次访问未受 SW 控制的空窗期；[offline.html](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/docs/public/offline.html) 通过 `prefers-color-scheme` 自动跟随浅/深主题。

### Web 遥测的懒加载上报与降级兜底

埋点加载器挂在全局侧栏插槽 `_slots.tsx` 中，但 SDK 推迟到 `useEffect` 执行后通过动态 `import()` 按需拉取，不进首屏同步依赖；仅当 `import.meta.env.PROD` 为真才初始化上报。统计模块先经 `isSupported()` 检测再启用，性能模块以 `'performance' in window` 和 `try-catch` 兜底，受限环境静默降级、不影响页面交互。

→ 源码：[packages/docs/src/lib/firebase.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/docs/src/lib/firebase.ts)、[packages/docs/src/components/FirebaseLoader.tsx](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/docs/src/components/FirebaseLoader.tsx)

线上实时统计面板可查看活跃用户、页面浏览与事件分布（下图为真实页面访问采集示例，仅截取指标区域）：

![实时访问统计面板：活跃用户、页面浏览与事件计数](/electron-react-monorepo-template/images/web-telemetry-realtime.webp)

## 3. 桌面端避坑注意事项

| 避坑要点                       | 事故表现与原因                                                                                               | 本仓库对齐方案                                                                                                    |
| :----------------------------- | :----------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------- |
| **首次访问 SW 未控制页面**     | 首屏 HTML/JS/CSS 不会被 `fetch` 事件截到，断网后首屏缺资源                                                   | SW ready 后页面通过 `CACHE_URLS` 回传当前页 HTML 与已加载资源，由 SW 主动缓存                                     |
| **GH Pages `max-age=600`**     | 在线时 10 分钟内可能不拿新 HTML；`sw.js` 也可能被 HTTP 缓存                                                  | 注册配置 `updateViaCache: 'none'`；导航请求显式带 `cache: 'no-cache'`                                             |
| **Cache Storage 是 origin 级** | `caches.keys()` 会列出同 origin 其他 GH Pages 项目缓存，全删会误伤                                           | 缓存名前缀从 `registration.scope` 推导（`CACHE_PREFIX`），`activate` 只清理本前缀旧版本                           |
| **dev 注册会缓存 Vocs HMR**    | 本地开发时热更新请求被 SW 缓存挡住                                                                           | `vocs.config.ts` 按 `isDev` 判断，仅生产构建注入 SW 注册脚本                                                      |
| **keep-alive 不自动更新**      | 应用内切 tab 用 `<Activity mode="hidden">`（`display: none`）隐藏 iframe，DOM 保留故 SW/新 HTML 不会自动刷新 | SW 只保证重载与离线路径；获取最新内容需点击重试重载 iframe 或重启应用                                             |
| **坏 SW 的恢复**               | SW 持久化在 Electron session 中，线上修好后客户端仍可能跑旧 SW                                               | 升级 `VERSION` 配合 `skipWaiting()` + `clients.claim()` 覆盖；必要时清理站点数据                                  |
| **iframe 嵌入宿主解耦**        | 依赖宿主向 URL 拼接 `?embed=true` 易产生跨进程参数与时序耦合                                                 | `vocs.config.ts` 通过 `window.self !== window.top` 自感知嵌入并加 `.is-embedded` 类隐藏冗余顶栏                   |
| **埋点域被拦截时静默丢数据**   | 统计脚本与上报接口被代理拦截规则、广告插件或受限网络重置连接，面板长期为 0                                   | `isSupported()` 与 `try-catch` 保证阅读不受影响；看报表先确认上报域可达，并优先看实时报表而非有汇总延迟的标准卡片 |
| **前端路由切页不计新 PV**      | 初始化只记首屏浏览，侧栏 SPA 切页不触发新 `page_view`，阅读量偏低                                            | 本仓当前仅统计完整页面加载 PV；如需精确 SPA 浏览量，应监听路由变化手动补发事件                                    |
| **派生项目沿用他人配置**       | 埋点配置写死了模板项目的 ID，fork 后访客数据会报进原作者后台                                                 | 仅生产构建上报；fork 保留文档站时先替换为自有项目 ID（或按派生指南移除埋点）                                      |

- **跨源 iframe 的安全与沙箱前提**：文档站能在 Electron 内嵌 iframe 正常注册 SW，依赖宿主侧保留 `allow-same-origin` 以及主进程只向 `mainFrame` 注入 CSP 并放行文档站 `frame-src`，策略配置见 [内容安全策略（CSP）](/security/csp)。

## 延伸阅读

- 想看主进程怎么放行内嵌文档页面的来源地址，避免安全策略把子页面拦掉 → 见 [内容安全策略（CSP）](/security/csp)
- 想看应用内文档页签的加载状态、超时遮罩和容器代码是怎么组织的 → 见 [功能域组织](/architecture/feature-domains)
