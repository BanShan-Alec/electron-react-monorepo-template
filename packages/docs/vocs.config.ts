import { defineConfig } from 'vocs/config';
import { BASE_PATH, SIDEBAR } from './src/navigation';

// 站点对外完整前缀（含子路径），与 `baseUrl` 同源；用于拼静态 Markdown 真身地址。
const SITE_URL = 'https://banshan-alec.github.io/electron-react-monorepo-template';
// GitHub Pages 纯静态托管没有服务端 `.md` 路由重写；Vocs 把单页 Markdown 写到 `assets/md/<route>.md`。
const MARKDOWN_ASSET_BASE_URL = `${SITE_URL}/assets/md`;

// Vocs `codeHighlight.langs` 一旦设置会整体覆盖 `Langs.infer` 默认列表（`??` 语义而非合并），
// 因此这里显式列出全站 fence 用到的内置语言字符串，并附上自定义 `log` 文法对象。
// 自定义文法使用标准 TextMate scope，自动适配 github-light / github-dark-dimmed 双主题。
const electronLogGrammar = {
  name: 'log',
  scopeName: 'text.electron-log',
  embeddedLangs: ['json'],
  patterns: [
    { match: '^#[^\\n]*$', name: 'comment.line.number-sign.log' },
    // NDJSON 单行 JSON 直接复用标准 JSON 文法分词（end 用 `$` 锚定行尾，不吞后续行）
    { begin: '(?=\\{")', end: '$', patterns: [{ include: 'source.json' }] },
    {
      match: '\\[\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}:\\d{2}\\.\\d{3}\\]',
      name: 'string.other.timestamp.log',
    },
    { match: '\\[error\\]', name: 'invalid.illegal.log-level-error' },
    { match: '\\[warn\\]', name: 'markup.changed.log-level-warn' },
    { match: '\\[(debug|info)\\]', name: 'support.type.log-level-debug' },
    { match: '\\b(trace_id|span_id)(?=:|")', name: 'entity.name.function.trace-field' },
    { match: '\\b[0-9a-f]{16,32}\\b', name: 'constant.numeric.trace-id' },
    { match: "'[^'\\n]*'", name: 'string.quoted.single.log' },
    { match: '\\b\\d+(\\.\\d+)?(?=ms\\b)', name: 'constant.numeric.duration' },
  ],
};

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

export default defineConfig({
  // 注意：必须从 vocs/config 子路径导入。主入口会拉起 React 组件链，
  // 其中的 ~icons 虚拟包在配置加载阶段无法解析（见 packages/docs 迁移记录）。
  basePath: BASE_PATH,
  // Vocs sitemap/robots 直接以 baseUrl 拼路由、不额外拼 basePath，故子路径部署的 baseUrl 须自带完整前缀
  baseUrl: SITE_URL,
  ogImageUrl: `${SITE_URL}/images/social-preview.webp`,
  // 站点品牌 = 根 package.json 的 productName；改动时两处须同步
  title: 'Electron React Template',
  description:
    '写 Electron 最耗人的不是业务页面，而是沙箱、IPC 契约、原生标题栏、多平台打包和 E2E 这些工程硬骨头——按前端工程化脉络组织的发版级解法合集。',
  // favicon 共用应用图标。public/icon.png 是 build/resources/icon.png 的手工副本
  // （docs 独立部署，必须自带 public 资源）；换品牌图标时两处一起复制，主源与导出步骤见 build/electron-builder.ts。
  // 子路径部署时带 `${BASE_PATH}` 前缀（Vocs withBasePathAsset 对已带前缀的路径幂等，不会重复拼）。
  // 不配 logoUrl：Logo 组件配了它就只渲染图不渲染文字，导航栏会剩一颗孤立小图标、
  // 与侧栏 _slots.tsx SidebarHeader 的「图+品牌名」行重叠；品牌展示统一交给 SidebarHeader。
  iconUrl: `${BASE_PATH}icon.png`,
  // 纯静态 SSG 模式（GitHub Pages 纯静态托管）
  renderStrategy: 'full-static',
  codeHighlight: {
    langs: [
      'bash',
      'css',
      'html',
      'js',
      'json',
      'jsonc',
      'jsx',
      'markdown',
      'sh',
      'ts',
      'tsx',
      'yaml',
      electronLogGrammar,
    ],
  },
  markdown: {
    output: {
      // Vocs 默认把 llms.txt 索引链接写成根相对 `/slug.md`（漏 basePath，且 GitHub Pages 上 404）；
      // 统一改写为真实存在的静态 Markdown 文件绝对 URL。transform 的 index 也会进入 llms-full.txt 头部。
      // 绝对 https 链接会被 Vocs 的 broken-export-link 检查器跳过，不会产生误报警告。
      transform: ({ index, pages }) => ({
        index: index.replace(
          /\]\((\/[^)\s]+\.md)\)/g,
          (_match, pagePath: string) => `](${MARKDOWN_ASSET_BASE_URL}${pagePath})`,
        ),
        pages,
      }),
    },
  },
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
  // full-static 下无运行时边缘跳转；GitHub Pages 子路径托管，README 与正文链接一律直指具体页面
  sidebar: SIDEBAR,
});
