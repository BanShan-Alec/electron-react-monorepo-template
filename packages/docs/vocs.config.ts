import { defineConfig } from 'vocs/config';
import { BASE_PATH, SIDEBAR } from './src/navigation';

// Vocs 不设置 NODE_ENV（build 时 config 先于 Vite 赋值被加载），
// 文档站脚本固定是 `cli.js dev|build`，因此用 argv 判断 dev。
const isDev = process.argv[2] === 'dev';

// 嵌入探测：若被 iframe 嵌套，同步在 <html> 上标记 is-embedded，由 _root.css 隐藏自身的主题切换器
const EMBED_DETECTION_SCRIPT = `
(function () {
  if (window.self !== window.top) {
    document.documentElement.classList.add('is-embedded');
  }
})();
`;

// 文档站离线：注册 sw.js，并在 SW 就绪后把当前页 HTML 与已加载资源补进缓存。
// 首次访问时 SW 尚未控制页面，首屏资源不会被 fetch 事件截到，需要这一步。
const SW_REGISTER_SCRIPT = `
(function () {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker
    .register(${JSON.stringify(`${BASE_PATH}sw.js`)}, {
      scope: ${JSON.stringify(BASE_PATH)},
      updateViaCache: 'none',
    })
    .then(function () {
      return navigator.serviceWorker.ready;
    })
    .then(function (registration) {
      const assets = performance
        .getEntriesByType('resource')
        .map(function (entry) { return entry.name; })
        .filter(function (url) { return url.indexOf(location.origin) === 0; });
      if (registration.active) {
        registration.active.postMessage({
          type: 'CACHE_URLS',
          html: location.href,
          assets: assets,
        });
      }
    })
    .catch(function () {});
})();
`;

// 双部署目标：默认 Firebase 主站（根路径 /）；VITE_DOCS_BASE_PATH 非 / 时为 GitHub Pages 子路径镜像。
// Vocs 的 sitemap/robots 以 baseUrl 为前缀直接拼路由，因此子路径部署的 baseUrl 需自带完整 basePath。
const siteBaseUrl =
  BASE_PATH === '/'
    ? 'https://electron-react-template.web.app'
    : `https://banshan-alec.github.io${BASE_PATH.replace(/\/$/, '')}`;

export default defineConfig({
  // 注意：必须从 vocs/config 子路径导入。主入口会拉起 React 组件链，
  // 其中的 ~icons 虚拟包在配置加载阶段无法解析（见 packages/docs 迁移记录）。
  basePath: BASE_PATH,
  baseUrl: siteBaseUrl,
  ogImageUrl: `${siteBaseUrl}/images/social-preview.png`,
  // 站点品牌 = 根 package.json 的 productName；改动时两处须同步
  title: 'Electron React Template',
  description:
    '写 Electron 最耗人的不是业务页面，而是沙箱、IPC 契约、原生标题栏、多平台打包和 E2E 这些工程硬骨头——按前端工程化脉络组织的发版级解法合集。',
  // favicon 共用应用图标。public/icon.png 是 build/resources/icon.png 的手工副本
  // （docs 独立部署，必须自带 public 资源）；换品牌图标时两处一起复制，主源与导出步骤见 build/electron-builder.ts。
  // 不配 logoUrl：Logo 组件配了它就只渲染图不渲染文字，导航栏会剩一颗孤立小图标、
  // 与侧栏 _slots.tsx SidebarHeader 的「图+品牌名」行重叠；品牌展示统一交给 SidebarHeader。
  iconUrl: `${BASE_PATH}icon.png`,
  // 纯静态 SSG 模式（同时用于 Firebase Hosting 与 GitHub Pages 静态托管）
  renderStrategy: 'full-static',
  head: {
    script: [
      { innerHTML: EMBED_DETECTION_SCRIPT },
      ...(isDev ? [] : [{ innerHTML: SW_REGISTER_SCRIPT }]),
    ],
  },
  socials: [
    {
      icon: 'github',
      link: 'https://github.com/BanShan-Alec/electron-react-monorepo-template',
    },
  ],
  // 路由重定向由 packages/docs/firebase.json 的 hosting.redirects 在 Firebase CDN 处理；
  // GitHub Pages 镜像不支持边缘跳转，因此正文/README 链接一律直指具体页面。
  sidebar: SIDEBAR,
});
