# DESIGN.md — renderer 视觉规范

AI 在 renderer 写样式的执行层规范。颜色与 token 的取值只存在于 `src/styles/design-tokens.ts`、`src/styles/antd-theme.ts` 与 `src/styles/index.css`；本文只回答「用哪一个、在哪里判定」。

## 改样式的固定顺序

1. 查 §5 是否有现成包装组件（`AppCard` / `StatusTag` / `EllipsisText` / `AppLoadingIcon` / `statusBoxClass()` / `CodeHighlight`）：有就只用它，不改其内部样式。
2. 定层级：颜色只走 `var(--color-*)` / Tailwind 语义类；antd 内部形态只经 `antd-theme.ts` / `ConfigProvider`；自有组件类进 `components` 层。
3. 过 §9 自查。

## 0. 基线与登记

- 组件库 antd v6 官方默认算法，布局壳用 Tailwind v4 语义类。**视觉基线 = antd 默认**。
- 2026-10-29 决策：不承诺 WCAG 2.2 AA，不为对比度改品牌主色。
- **对基线的每一处偏离都在下表登记**：表里没有的即为违规，不存在「顺手改一下」。新增偏离 = 新增一行 + 同 PR 补上校验落点。

| 偏离项                             | 取值 / 形态                                                                      | 落点                                                           | 校验                                                                                                      |
| ---------------------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| 画布 / 容器 / 浮层三档底色         | `CANVAS_TOKENS`，与文档站对齐                                                    | `styles/antd-theme.ts`                                         | 三值成组改；容器色同时是主进程首帧底色（`titlebar-overlay.ts`），改一处必须同步另一处，否则冷启动首帧会闪 |
| 文字对比度 4 处例外                | 主按钮白字与浅色主色链接 4.10:1；暗色主色链接 3.55:1；`colorTextTertiary` 3.36:1 | 本节                                                           | 登记在案，不作为缺陷上报                                                                                  |
| 新增 z-index 档                    | 30 sticky header / 50 overlay                                                    | §2                                                             | 出现第三档先登记                                                                                          |
| `/architecture` 长页不套 `AppCard` | 连续叙述，无并列数据块                                                           | `features/architecture/components/ArchitectureView`            | 结构与字号见该组件的常量与 JSX 注释                                                                       |
| antd 行为补丁                      | `app-*` 类 + 组件级 token                                                        | `styles/antd-behaviors.css` / `antd-theme.ts` / `AppProviders` | 说明见 `AGENTS.md` §5                                                                                     |

## 1. 五条纪律

1. **禁硬编码**：颜色只用 `var(--color-*)` / Tailwind 语义类；字号取 §2 的字级阶；间距走 4px 阶。
2. **层级秩序**：层序 `theme < base < antd < components < utilities`，真源是 `styles/index.css` 首行；`AppProviders` 用 `<StyleProvider layer>` 收 antd 样式。覆盖只按层判断：utilities 压 antd，自有组件类进 `components` 层，不写层外裸样式。唯一豁免：`tokens.css` 的 `:root` 平台原语令牌（color-scheme / 滚动条 / 语法高亮，无 antd 对应物）。
3. **改品牌 = 改一个种子**：`BRAND_PRIMARY` 经 `ConfigProvider.theme.cssVar` 注入 `--ant-*`，`index.css` 的 `:root` 再映射为 `--color-*`。
4. **antd 组件形态**只经 `antd-theme.ts` / `ConfigProvider`：组件里不写 `:global`、不覆盖 `.ant-*` 内部类；需要固定形态时封装组件（§5）。
5. **深浅色**：`applyColorScheme()` 统一切 `data-theme` 与 cssVar 作用域类，antd 算法随 `resolvedTheme` 切换；组件内不读 `prefers-color-scheme`。

## 2. 十二个系统

| 系统             | 取值                                                    | 规则                                          |
| ---------------- | ------------------------------------------------------- | --------------------------------------------- |
| font-size        | 12 / 14 / 16 / 24 / 36（`text-xs/sm/base/2xl/4xl`）     | UI 最小 12px；字号只取这五档                  |
| font-weight      | 400 / 500 / 600                                         | 700 只出现在 antd 组件内部；正文用 400        |
| line-height      | 默认；标题 `leading-tight`；长文/代码 `leading-relaxed` | 不逐处手调                                    |
| color            | 文字三档 + 语义四色（§3）                               | 语义色不做正文前景                            |
| margin / padding | Tailwind 4px 阶（Tabs 底边对缝允许 `-mb-px`）           | 组间距 > 组内距                               |
| width            | 看板 `max-w-7xl`；架构 `max-w-5xl`                      | 同页不混用两种内容列宽                        |
| height           | 控件 28（SM）/ 32；卡片随内容                           | 行内等高由 `AppCard` body flex 承担           |
| box-shadow       | `.app-card` 一组三级投影；hover 只加深/换色（见 §5）    | 阴影只在 `AppCard` 定义                       |
| border-radius    | 4（logo）/ 6（图标块）/ 8（卡片、面板）/ full（圆点）   | 内层半径 = 外层 − padding                     |
| border-width     | 统一 1px                                                | 弱分隔用透明度（`/40`、`/60`），不用更细的 px |
| opacity          | 表面/描边只用 10/20/30/40/60/80                         | 文字的层次取三档文字色，不用 alpha 造灰       |
| z-index          | 30（sticky header）/ 50（overlay）                      | 新增层级先登记（§0）                          |

### 文案与膨胀

文案长度以槽位为准——超出上限就换写法，不靠撑宽容器：

| 槽位               | 上限    |
| ------------------ | ------- |
| 按钮 / 标签 / 导航 | 20 字符 |
| 卡片标题           | 28 字符 |
| 卡片副标题         | 55 字符 |
| 状态标签           | 18 字符 |
| Toast / 错误行     | 80 字符 |

这五个上限**无机器门禁**（`scripts/verify-prebuild.ts` 不检查译文），靠评审把关。布局侧守四条：

1. 文本容器不写死宽度（`w-[...]`、`w-16` 只用于图标/圆点/Logo），按钮靠 `px` 与内容撑开。
2. 文本一律单行 `truncate`（或 `line-clamp-*`）；**仅在实际被截断时**用 `Tooltip` / 原生 `title` 显示全文，靠换行把内容顶成两行会破坏卡片头的高度节奏。
3. `justify-between` 行用 `flex-wrap` + `gap-y` 换行，靠换行而不是挤压文本维持单行。
4. 长 token（路径、型号、URL）必须 `break-words` / `break-all`；诊断输出用 `statusBoxClass({ breakAll: true })`。

## 3. 颜色与文字

- 三档文字：`text-foreground`（主）/ `text-foreground-secondary`（辅助）/ `text-foreground-muted`（placeholder、disabled、非文本次要图标，如 §5 窗头工具条的图标按钮）。
- 主色实心块上的文字用 `text-on-primary`（antd `colorTextLightSolid`）。
- 颜色链路只有一条：`--ant-*`（antd cssVar，作用域类 `css-var-app` 必须挂在 `<html>`）→ `--color-*`（`index.css` 的 `:root`）→ Tailwind 类；组件只消费最后一层。三档画布/容器/浮层底色见 §0 登记表。
- renderer 的 `html, body` 恒透明，叠在原生 `BrowserWindow.backgroundColor` 之上（首帧 `data-theme` 由主进程经 URL query 传入）；React 根必须不透明满幅，否则切主题后原生底色会从缝隙透出。
- 语义色（success / warning / danger / primary）只做图标、圆点、描边、表面；承载信息的文字用中性色。语义状态用 `StatusTag`（§5）——antd `Tag color="warning|success|error"` 的文字色是基色，不可承载信息。
- 代码文字、数字与版本号用 `font-mono`。

## 4. 内容列与滚动模型（触发式切换）

基线仍是页面滚动（`entries/home/App.tsx` 的 `<main>` 用 `overflow-hidden` 钳制，内层 `div` 承担唯一的 `overflow-y-auto` + 卡片流）。**当某个 feature 引入长列表 / 表格 / 虚拟化数据区（预期内容高度超过视口）时**，该 feature 切换为数据区滚动模型。

高度链纪律（从 `main` 容器到数据区的每个 flex 祖先）：

1. 每个允许子元素收缩的 flex 祖先必须 `min-h-0`。**`flex-1` 不带 `min-h-0` 是不够的**——默认的 intrinsic 最小高度会让内容把页面撑开，这是此模型最常见的失效方式。
2. 链上**恰好一个** `overflow-auto`：最内层数据区。需要钳制的祖先用 `overflow-hidden`，两个滚动区会互相抢。
3. 非滚动区（表头、过滤器、摘要、footer）一律 `shrink-0`。
4. sticky 表头是滚动区的**第一个子元素**（`sticky top-0` 才能解析到正确的滚动容器），且必须有不透明背景 + `border-b` + §2 已登记的 z-index。

人工验证清单（改完面板必查）：

- 页面无文档级滚动条，只有数据区滚动；
- 短视口（约 600px 高）下表头与 footer 仍可见可用；
- sticky 表头滚动时内容不从其下方透出。

结构示意（类名为本文已登记的 Tailwind 语义类与 4px 阶间距）：

```tsx
function DeviceList({ items }: { items: Item[] }) {
  // 链上唯一的滚动者：数据区
  return (
    <div className="max-h-80 overflow-y-auto flex flex-col gap-2.5">
      {items.map((item) => (
        <div key={item.id} className="flex items-center justify-between gap-3">
          {/* 可收缩文本列：必须 min-w-0，否则 truncate 失效 */}
          <div className="min-w-0">
            <div className="truncate">{item.name}</div>
          </div>
          {/* 非滚动侧内容：不参与收缩 */}
          <div className="shrink-0">{item.meta}</div>
        </div>
      ))}
    </div>
  );
}
```

## 5. 组件 recipes

### 卡片：`AppCard`

- 一律 `AppCard`，不直接用 antd `Card`，不引入 `glass-card`。
- 卡片只有一个内容块时给它 `flex-1`（body 已是 flex column），避免行内等高留下空白。
- 卡片头右侧动作（`extra`）与标题之间的间距由 `AppCard` 统一给，不在各卡片手写 `ml-*`。
- hover 由 `AppCard` 提供并保持描边颜色，组件内不再写 `hover:border-*`。浅/深两套都只动阴影：浅色加深投影；深色换纯黑、更深更散（深色下 `color-text-primary` 是白色，沿用浅色公式会得到一圈白晕；也不抬背景，抬面会让整张卡片像在发光）。
- 卡内凹槽用 `bg-background-sunken`；页面上的浮起卡片用 `bg-background-elevated`。

### 状态标签：`StatusTag`

中性文字 + 6px 语义色圆点（`tone="warning|success|error|info"`）；文字本身能读，颜色只做辅助。

### 截断文本：`EllipsisText`

- 单行省略一律用它，不手写原生 `title`：只有真正溢出时才弹 antd Tooltip。
- 作为 flex 子项时组件自带 `min-w-0`（否则省略由外层容器裁出，自身检测不到溢出）。
- 多行截断用 `line-clamp-*`，不在本组件职责内。

### 表单行

- 标签 12px `text-foreground-secondary`；控件高度 28（small）；行内 `gap-1.5`。
- 开关/下拉与说明同排时，说明用 12px secondary，不抢标签权重。

### 诊断输出

- 统一 `statusBoxClass()`（`lib/classNames.ts`）：凹槽底 + 1px 描边 + 等宽字 + `select-text`。
- 系统信息、VID/PID、日志路径、错误原文必须可选中复制。

### 只读数值读数

百分比、字节数、速率这类**状态数据**用 span 读数：与动作按钮同高同位置（版式不跳）、不可点击、不参与按钮色板。只有**可点的东西**才长成按钮——禁用态按钮承载读数会把文字压到 25% 黑（实测 1.81:1，读不清）。

### 分区手段：色带 / 卡片 / 间距

三种手段各司其职，同一屏不混用强度：窗口固定头尾（不随滚动）用**色带**——`bg-background-sunken` + `border-border/60` 发丝线；滚动区里的内容块用**卡片**——`AppCard`（白底 + 弱描边 + 投影）；同组元素之间只用**间距**（§2「组间距 > 组内距」）。默认的 `border-border` 比卡片描边重一档，会把标题栏顶到最前面。

### 文档式长页（路由 `/architecture`）

不套 `AppCard`（§0 登记）。hero 字级、章节命名、间距档位、序号形态与两片视图的结构约束，都写在 `ArchitectureView` 的常量与 JSX 注释里——改这一页读那里。

### 视图切片器：`Segmented`

用于**页内读法切换**（如 `/architecture` 的「调用链路 / 自己跑一遍」）；页面级导航是 header 的 `Tabs`（`tablist`），`Segmented` 是单选组（radio），拿去当导航会被读屏念成「选一个选项」。

- **轨道底色**用 `SEGMENTED_TOKENS` 经 `components.Segmented.trackBg`：antd 默认取 `colorBgLayout`，本仓已把它改成画布色，不给专属底色轨道就与页面同色。选中项沿用 antd 默认 `colorBgElevated`。
- **项间 `margin-inline-end` 与 `trackPadding` 取同一个值**（2，显式写死在 `antd-theme.ts`）：药丸四周留白与项间缝是同一道分槽线。label 高 = `32 − 2×2 = 28px`。
- 密度由 `trackPadding` 调，全局 `controlHeight` 保持 antd 默认（它连带 Button / Input / Select 与 `Select.optionPadding`）；尺寸用默认档，`size="small"` 的左右内边距只有 7px，短标签会挤成一块。不进动作层级（§6）。

### 加载图标：`AppLoadingIcon`

`src/components/ui/AppLoadingIcon` 是本仓唯一的加载图形，经 `AppProviders` 的 `ConfigProvider` 一处挂到 `button.loadingIcon` / `spin.indicator` / `select.loadingIcon`；业务侧只写 `loading`，不自己拼图标。

- 自绘双弧 + 发丝连线的 1em SVG（描边粗细单一来源在 `src/styles/antd-behaviors.css`：`min(18cqw, 5px)` + `vector-effect: non-scaling-stroke`，svg 自身 `container-type: inline-size` 作查询容器——`cqw` 是查询容器行内尺寸的 1%，所以 `18cqw` 就是图标边的 18%（12px 字号下 2.16px，原 2.42/12≈20% 在 12–16px 偏厚而下调），约 ≥28px 封顶 5px，大尺寸圆环不过粗；**两件必须成对**：viewBox 把内部长度按 `1em/12` 放大，只写 px 不加 `non-scaling-stroke` 会把 5px 画成 `5×em/12`（40px 图标 ≈ 16.7px，环心糊成方块）；`useId` 去掉冒号后供三段 `linearGradient` 用，避免多实例串色）。旋转挂在 1em 盒内的 `<g>`（`transform-box: fill-box`），小尺寸下描边不抖；关键帧与描边规则在 `src/styles/antd-behaviors.css`。
- 只收 `className` / `style`，不 `...rest` 透传；`aria-hidden="true"`，语义交给宿主 Button / Spin。
- `.ant-spin-dot` 的盒规则会把自定义节点压进 1em，Spin 的 `indicator` 不给更大的节点。

### 窗口头部工具条 / 溢出菜单

无边框窗口右上角的悬浮工具条（如更新窗口的「更多 + 关闭」）：

- 图标按钮用 antd `Button type="text" size="small" icon={<X/>}`，尺寸 `h-8 w-8`；默认 `text-foreground-muted`，hover 升到 `text-foreground`。
- 容器加 `.no-drag`，按钮落在窗口拖拽区内才点得动。
- 溢层菜单（`Dropdown` / `Popover` / `Tooltip`）把 `no-drag` 挂 **popup 根节点**（`rootClassName="no-drag"`），规则与踩坑记录见 `AGENTS.md` §4.3。
- 布尔型偏好放进菜单时，勾选态自己表达：antd v6（`@rc-component/menu`）的 `selectedKeys` 只给 `<li>` 加类名，既不画勾也不产出 `aria-checked`，所以视觉用勾号图标（`aria-hidden`）、状态用 `sr-only` 文本（`已开启` / `已关闭`）。
- 危险/有副作用的关闭动作要二次确认时用 `App.useApp().modal.confirm`，文案只承诺确定会发生的后果（如「下载不会被取消」）。

### 空态 / 加载 / 错误

- 内容依赖视图必须有空态；空态用文案表达，不用禁用控件假装。
- **整窗内容型空态去卡化**：既无进度卡也无日志卡时（更新窗口的「检查中 / 已是最新」），状态块就是整窗内容，用居中无框 hero：`section` 用 `my-auto flex flex-col items-center`（`my-auto` 吸收剩余高度，内容超高时归零不裁顶），竖排 标签（`text-xs` 次要色）→ 结论（`text-2xl`）→ 说明（`text-sm` 次要色、`max-w-sm`）→ 动作按钮独立成行居中；一旦有卡片就回到左对齐行式。判据是 `updater/status-mapping.ts` 的 `showsCompactStatus`——卡片是装一组东西的容器，一句话的空态交给间距与居中。
- **滚动只有一层**：内容卡跟着内容长，不给卡片加 `flex-1` + 卡内 `overflow-y-auto`（会与内容区竞争滚动，见 §4），否则内容会在卡下沿被横切成半个字。
- **日志卡只出现在放得下的状态**：`showsChangelog` 仅在 `available / downloaded / cancelled` 为真；`downloading` 有进度卡、`error` 有警示卡时整卡不渲染，剩余空白交给间距吸收。
- 空态里进行中只留 spinner，不摆 disabled 的 loading 按钮（标题已经说了「正在检查」）；无字 spinner 下方补一行 `text-xs` 预期时长（如「通常几秒内完成」）。
- 首次加载用居中 `Spin`（`<Spin delay={300} />`：快照秒回时不闪加载态）；异步动作的进行中用按钮 `loading`，不整卡 Spin。
- 错误用 `Alert` 给语义结论，原始报文降级为 secondary 文案。

## 6. 动作层级

- 每张卡最多一个 `type="primary"`；刷新、导出、打开目录类工具动作一律 default。
- 破坏性动作靠文案与二次确认表达，主色留给正向提交。
- 一屏 primary 目标 ≤3；新增 primary 前先问「它是不是这张卡唯一该做的事」。

## 7. 可访问性基线（不承诺 AA）

- UI 文字 ≥12px；项目自有正文/数据文字 ≥4.5:1（当前均满足）。已知例外见 §0 登记表。
- 自定义可点元素保留可见焦点环（`focus-visible`，2px + offset）；要改外观，就换成等价的可见焦点。
- 纯图标按钮必须有 `aria-label`，文案走 `t` 宏，不硬编码英文。

## 8. 动效

- 交互过渡 150–200ms，只过渡具体属性（`transition-colors` / `box-shadow`），不用 `transition-all`。
- 动效只确认状态变化，不做入场表演。豁免：启动壳 logo 入场（实现位于入口内联 HTML，品牌时刻）。
- 顶部 Tab 切换用 `<Activity>` 显隐驱动各面板内嵌 React `<ViewTransition>` 的方向性 `enter/exit` 过渡（200ms、36px 位移 + 淡入淡出，同步覆盖 group/image-pair 时长并禁用默认 `root` 全屏淡化，`::view-transition` 设 `pointer-events: none` 不挡点击，`prefers-reduced-motion` 下关闭）；标签选中态即时切换不进过渡；非 Tab 触发的内容更新不启用该过渡。

## 9. 提交前清单

1. 门禁以根 `AGENTS.md` §5 矩阵为准：`pnpm typecheck && pnpm lint && pnpm test && pnpm verify:prebuild`；改文案追加 `pnpm i18n:check`。
2. 浅/深各看一版：文字可读、卡片无空洞、hover 不削弱描边。
3. 新组件先查 §5 已有包装组件，再动手（顺序见文首）。

## 指针

- **换品牌四处**：主色与 cssVar 作用域——`src/styles/design-tokens.ts` 的 `BRAND_PRIMARY` / `CSS_VAR_KEY`（由 `applyColorScheme()` 挂 `<html>`）；画布/容器/浮层三档——同文件 `CANVAS_TOKENS`，改它必须同步主进程 `titlebar-overlay.ts` 的首帧底色；应用名——根 `package.json` 的 `productName`（`packages/main/src/env/runtime-env.ts` 的 `getRuntimeEnvSnapshot()` 经 `app.getName()` 取用），窗口内 slogan 见 `src/lib/brand.ts` 的 `appTagline()`；logo——`src/assets/logo-compact.svg`，打包图标 `build/resources/icon.{png,ico,icns}`。
- **antd 参考（不复制）**：视觉语言总览 `https://ant.design/design.md`，组件 API 按需取 `https://ant.design/components/<name>.md`。本仓已按 §0 偏离，**以本文与 `design-tokens.ts` 为准**。
