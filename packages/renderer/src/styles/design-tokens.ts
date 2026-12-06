/**
 * 品牌色与主题种子入口。
 *
 * 颜色值由 antd cssVar 在 ConfigProvider 内生成（--ant-*），本文件只负责：
 * 1. BRAND_PRIMARY —— 唯一品牌种子；
 * 2. CANVAS_TOKENS —— 画布/容器/浮层底色（与文档站同值，避免两 Tab 切换跳色）；
 * 3. SEGMENTED_TOKENS —— Segmented 轨道底色（antd 默认取画布色，会与页面同色）；
 * 4. CSS_VAR_KEY —— cssVar 作用域类名，必须挂在 <html>；
 * 5. applyColorScheme —— 切 data-theme / 作用域类。
 *
 * hex 字面量只允许出现在本文件（verify-prebuild 的硬编码颜色门禁白名单）；
 * 颜色链路见 DESIGN.md §3，不要在组件里读 getDesignToken 或写 CSS 变量。
 */

export type ResolvedTheme = 'light' | 'dark';

export const BRAND_PRIMARY = '#1677ff';

/**
 * 画布 / 容器 / 浮层与文档站同底色：App 与文档站两个 Tab 并排切换时不该有底色跳变。
 * 浅色 gray14 `#fafafa` + 白容器；深色 gray2 `#151515` → 容器 gray4 `#1b1b1b` → 浮层 gray5 `#242424`。
 * 深色必须成组抬档：只抬画布会把 antd 容器的默认 `#141414` 压到比画布还暗，卡片凹下去。
 */
export const CANVAS_TOKENS = {
  light: { colorBgLayout: '#fafafa' },
  dark: {
    colorBgLayout: '#151515',
    colorBgContainer: '#1b1b1b',
    colorBgElevated: '#242424',
  },
} as const satisfies Record<ResolvedTheme, Record<string, string>>;

/**
 * Segmented 轨道底色。antd 的组件 token 默认 `trackBg = colorBgLayout`，
 * 而上面把画布色改成了 #fafafa / #151515 —— 轨道于是与页面**逐字同色**，控件读不出边界。
 * 浅色压到 `#ebebeb`（比画布低约 6%，接近系统分段控件的凹槽感）；
 * 深色抬到 `#1b1b1b`（容器档，比画布高一档）。
 * 选中项不在这里：它走 antd 默认的 `colorBgElevated`（浅白 / 深 #242424），两种模式下都亮于轨道。
 */
export const SEGMENTED_TOKENS = {
  light: { trackBg: '#ebebeb' },
  dark: { trackBg: '#1b1b1b' },
} as const satisfies Record<ResolvedTheme, Record<string, string>>;

/**
 * cssVar.key 会被 antd 原样用作类名（不是前缀）。
 * 类必须挂在 <html>：index.css 的 :root 语义别名要能解析 --ant-*。
 */
export const CSS_VAR_KEY = 'css-var-app';

export function applyColorScheme(mode: ResolvedTheme): void {
  const root = document.documentElement;
  root.dataset.theme = mode;
  root.classList.add(CSS_VAR_KEY);
}
