import { theme } from 'antd';
import {
  BRAND_PRIMARY,
  CANVAS_TOKENS,
  CSS_VAR_KEY,
  type ResolvedTheme,
  SEGMENTED_TOKENS,
} from './design-tokens';

/**
 * antd 主题配置：官方算法 + 一个品牌种子 + cssVar 作用域。
 * cssVar.key 会被 antd 原样用作类名；applyColorScheme 负责把它挂到 <html>。
 * controlHeightSM=28 是刻意的密度选择（antd 默认 24）；controlHeight 保持 antd 默认 32
 * ——它是全应用密度，为一个控件抬档会连带 Button / Input / Select 全部长高，不值。
 * Select.optionPadding 上下各减 2px（32 档默认 (32-22)/2 = 5px），反补 antd-behaviors.css 里
 * 选项行的 2px 透明边框，使行高与虚拟滚动 itemHeight 保持一致。
 * Segmented.trackBg 是刚需：它的默认值就是 colorBgLayout，而被本文件改成了画布色，
 * 不给一档专属底色，轨道就与页面同色。
 */

export function getAntdThemeConfig(mode: ResolvedTheme) {
  return {
    algorithm: mode === 'dark' ? theme.darkAlgorithm : theme.defaultAlgorithm,
    cssVar: { key: CSS_VAR_KEY },
    token: {
      colorPrimary: BRAND_PRIMARY,
      ...CANVAS_TOKENS[mode],
      controlHeightSM: 28,
    },
    components: {
      Select: {
        optionPadding: '3px 12px',
      },
      Segmented: {
        trackBg: SEGMENTED_TOKENS[mode].trackBg,
        // 显式写死 antd 默认值 lineWidthBold(2)：它与项间间隙等宽，
        // label 高度 = controlHeight(32) - 2*trackPadding(2) = 28px。
        // antd-behaviors.css 的 margin-inline-end 直接读 --ant-segmented-track-padding，此处是那个 2 的单一事实源。
        trackPadding: 2,
      },
    },
  };
}
