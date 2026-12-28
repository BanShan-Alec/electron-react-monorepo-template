export type NavigationItem = { text: string; link: string };
export type NavigationGroup = { text: string; collapsed: boolean; items: NavigationItem[] };

/** 站点部署 basePath；vocs.config.ts 与首页目录链接共用，避免手写第二份。 */
export const BASE_PATH = '/electron-react-monorepo-template/';

/**
 * 文档站导航的单一真源。
 * vocs.config.ts 消费它生成侧栏；首页 PageDirectory 消费同一份数据生成目录。
 * 新增页面只改这里，侧栏与首页同时生效。
 */
export const SIDEBAR_GROUPS: NavigationGroup[] = [
  {
    text: '前言',
    collapsed: false,
    items: [
      { text: '什么是解决方案合集（Overview）', link: '/introduction/what-is-this' },
      { text: '快速上手（Getting Started）', link: '/introduction/getting-started' },
      { text: '与 AI 协作（AI Collaboration）', link: '/introduction/ai-collaboration' },
      { text: '使用此模板（Template Setup）', link: '/introduction/use-this-template' },
    ],
  },
  {
    text: '工程化基座',
    collapsed: true,
    items: [
      { text: '依赖管理（Monorepo）', link: '/engineering/dependency-management' },
      { text: '环境变量管理（Env Vars）', link: '/engineering/env-vars' },
      { text: '编译配置继承（TSConfig）', link: '/engineering/tsconfig-inheritance' },
      { text: '代码规范与风格（Biome）', link: '/engineering/code-style' },
      { text: '提交信息规范（Commitlint）', link: '/engineering/commit-convention' },
    ],
  },
  {
    text: 'AI 协同',
    collapsed: true,
    items: [
      { text: '全栈端到端功能开发（Fullstack SOP）', link: '/ai/fullstack-sop' },
      { text: 'AI 产出验收清单（Review Checklist）', link: '/ai/friendly-conventions' },
      { text: '多 PR 规格交付（Implement Spec）', link: '/ai/implement-spec' },
      { text: 'AI 评审闭环（AI Code Review）', link: '/ai/review-loop' },
      { text: 'Agent 调试链路与选型（Debug Routing）', link: '/ai/debugging-tools' },
    ],
  },
  {
    text: '开发体验',
    collapsed: true,
    items: [
      { text: '开发编排（Dev Orchestration）', link: '/dx/dev-orchestration' },
      { text: '启动预检（Startup Preflight）', link: '/dx/startup-preflight' },
      { text: '远程调试端口（CDP）', link: '/dx/debug-port' },
      { text: '日志与链路排查（Log Troubleshooting）', link: '/dx/log-troubleshooting' },
      { text: 'IPC 调试面板（IPC DevTools）', link: '/dx/ipc-devtools' },
      { text: '配置项归属（Config Ownership）', link: '/dx/configuration-map' },
    ],
  },
  {
    text: '架构组织',
    collapsed: true,
    items: [
      { text: '多窗口入口（MPA）', link: '/architecture/multi-window' },
      {
        text: '渲染进程状态初始化（Renderer Initialization）',
        link: '/architecture/renderer-hydration',
      },
      { text: '功能域组织（Feature Domains）', link: '/architecture/feature-domains' },
      {
        text: 'React 组件编写规范（React Conventions）',
        link: '/architecture/react-conventions',
      },
      { text: '模块生命周期（Module Lifecycle）', link: '/architecture/module-lifecycle' },
      { text: '分层架构（Controller / Service）', link: '/architecture/layering' },
      { text: 'IPC 通信与通道治理（IPC Channels）', link: '/architecture/ipc-architecture' },
    ],
  },
  {
    text: '界面与交互',
    collapsed: true,
    items: [
      { text: '组件库（Ant Design）', link: '/ui/antd' },
      { text: '设计规范与令牌（Design Tokens）', link: '/ui/design-tokens' },
      { text: '主题链路（Theme Pipeline）', link: '/ui/theme-pipeline' },
      { text: '国际化（i18n）', link: '/ui/i18n' },
      { text: '国际化文案规范（Copywriting）', link: '/ui/i18n-copy' },
      { text: '路由（Router）', link: '/ui/wouter' },
      { text: '全局状态（Zustand）', link: '/ui/zustand' },
      { text: '错误边界（Error Boundary）', link: '/ui/error-boundary' },
      { text: '首屏体验（Startup Experience）', link: '/ui/first-screen' },
      { text: '原生窗口体验（WCO）', link: '/ui/wco' },
      { text: '首次关闭确认（Close Confirmation）', link: '/ui/close-confirmation' },
      { text: '窗口位置与尺寸（Window State）', link: '/ui/window-state' },
      { text: '文档站缓存与遥测（Cache and Telemetry）', link: '/ui/docs-cache-telemetry' },
    ],
  },
  {
    text: '主进程运行时',
    collapsed: true,
    items: [
      { text: '全链路追踪（W3C Trace）', link: '/main/tracing' },
      { text: '本地日志（Electron Log）', link: '/main/logging' },
      { text: '崩溃上报（Sentry）', link: '/main/crash-reporting' },
      {
        text: '托盘常驻、单实例与开机自启（Tray Lifecycle）',
        link: '/main/tray-single-instance',
      },
      { text: '配置持久化（Electron Store）', link: '/main/config-persistence' },
    ],
  },
  {
    text: '安全与性能',
    collapsed: true,
    items: [
      { text: '渲染进程沙箱（Sandbox）', link: '/security/sandbox' },
      { text: '内容安全策略（CSP）', link: '/security/csp' },
      { text: '路径稳健性（Path Robustness）', link: '/security/path-robustness' },
      { text: '分包与体积门禁（Chunk / Asar）', link: '/security/bundle-budget' },
      { text: '类型安全的 IPC 契约（IPC Contract）', link: '/security/ipc-contract' },
    ],
  },
  {
    text: '测试矩阵',
    collapsed: true,
    items: [
      { text: '单元测试（Vitest）', link: '/testing/unit-tests' },
      { text: '主进程单元测试（Main Process Testing）', link: '/testing/main-process-tests' },
      { text: '端到端测试（Playwright）', link: '/testing/e2e-electron' },
      { text: '端到端断言策略（E2E Assertions）', link: '/testing/e2e-assertions' },
      { text: '性能基线（Benchmark）', link: '/testing/performance-baseline' },
      { text: '产物冒烟测试（Artifact Smoke）', link: '/testing/artifact-smoke' },
    ],
  },
  {
    text: '交付门禁',
    collapsed: true,
    items: [
      { text: '应用打包（Electron Builder）', link: '/delivery/packaging' },
      { text: '源码映射隔离（Source Maps）', link: '/delivery/sourcemap' },
      { text: 'CI 并行门禁（GitHub Actions）', link: '/delivery/ci-gates' },
      { text: '应用更新（Electron Updater）', link: '/delivery/auto-update' },
      { text: '发版流水线（Release Pipeline）', link: '/delivery/release-pipeline' },
    ],
  },
];

export const SIDEBAR = { '/': SIDEBAR_GROUPS };
