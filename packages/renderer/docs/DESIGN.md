# DESIGN.md — renderer 视觉规范

AI 在 renderer 写样式的执行层规范。**颜色值不在这里复制**：唯一来源是 `src/styles/design-tokens.ts` 的 `BRAND_PRIMARY`，浅/深两套由 antd 算法派生并经 cssVar 暴露为 `--ant-*`。

## 0. 基线

- 组件库：antd v6 官方默认算法；布局壳：Tailwind v4 语义类。
- 视觉基线 = antd 默认。偏离 antd 的地方必须在本文件登记，不允许“顺手改一下”。
- 2026-10-29 决策：**不承诺 WCAG 2.2 AA**，不为对比度改品牌主色；已知例外见 §7。

## 1. 五条纪律

1. **禁硬编码**：颜色只用 `var(--color-*)` / Tailwind 语义类；字号不进任意值；间距走 4px 阶。
2. **层级秩序**：`index.css` 首行 `@layer theme, base, antd, components, utilities`，`AppProviders` 用 `<StyleProvider layer>` 收 antd 样式。覆盖只看层：utilities 压 antd；自有组件类进 `components`；**不写层外裸样式**。唯一豁免：`tokens.css` 的 `:root` 平台原语令牌（color-scheme / 滚动条 / 语法高亮——无 antd 对应物）。
3. **改品牌 = 改一个种子**：`BRAND_PRIMARY` → `ConfigProvider.theme.cssVar = { key: 'css-var-app' }` → antd 注入 `--ant-*`；`index.css` 的 `:root` 再映射成项目语义 `--color-*`。
4. **antd 组件样式只经 `antd-theme.ts` / `ConfigProvider`**：不在组件里写 `:global`、不覆盖 `.ant-*` 内部类；需要固定形态时封装组件（见 §5 recipes）。
5. **深浅色**：`applyColorScheme()` 统一切换 `data-theme` 与 `css-var-app` 作用域类；antd 算法由 `ConfigProvider` 随 `resolvedTheme` 切换。组件内不读 `prefers-color-scheme`。

## 2. 十二个系统

| 系统             | 取值                                                                    | 规则                                              |
| ---------------- | ----------------------------------------------------------------------- | ------------------------------------------------- |
| font-size        | 12 / 14 / 16 / 24 / 36（`text-xs/sm/base/2xl/4xl`）                     | 禁止 `text-[Npx]`；UI 最小 12px                   |
| font-weight      | 400 / 500 / 600                                                         | 700 只出现在 antd 组件内部；正文不加粗            |
| line-height      | 默认；标题 `leading-tight`；长文/代码 `leading-relaxed`                 | 不逐处手调                                        |
| color            | 文字三档 + 语义四色（§3）                                               | 语义色不做正文前景                                |
| margin / padding | Tailwind 4px 阶（Tabs 底边对缝允许 `-mb-px`）                           | 组间距 > 组内距                                   |
| width            | 看板 `max-w-7xl`；架构 `max-w-5xl`                                      | 同页不混用两种内容列宽                            |
| height           | 控件 28（SM）/ 32；卡片随内容                                           | 行内等高由 `AppCard` body flex 承担               |
| box-shadow       | `.app-card` 一组三级投影；hover 浅色加深投影、深色换纯黑更散影（见 §5） | 不另写自定义阴影                                  |
| border-radius    | 4（logo）/ 6（图标块）/ 8（卡片、面板）/ full（圆点）                   | 内层半径 = 外层 − padding                         |
| border-width     | 统一 1px                                                                | 更弱的分隔用透明度（`/40`、`/60`），不用更细的 px |
| opacity          | 表面/描边只用 10/20/30/40/60/80                                         | 文字不用 alpha 造灰，取三档文字色                 |
| z-index          | 30（sticky header）/ 50（overlay）                                      | 新增层级先登记，禁止 9999                         |

### 文案与膨胀

界面文案按 [国际化文案规范（Copy）](../../docs/src/pages/ui/i18n-copy.md) 的四条原则与长度预算写；布局侧守四条：

1. 不给文本容器写死宽度（`w-[...]`、`w-16` 只用于图标/圆点/Logo），按钮靠 `px` 与内容撑开。
2. 截断必须有兜底：文本一律单行 `truncate`（或 `line-clamp-*`），**仅在实际被截断时**用 `Tooltip` / 原生 `title` 显示全文；不靠放开换行把内容顶成两行（会破坏卡片头高度节奏）。
3. `justify-between` 行允许换行（`flex-wrap` + `gap-y`），不靠挤压文本维持单行。
4. 长 token（路径、型号、URL）必须有 `break-words` 或 `break-all`；诊断输出优先 `statusBoxClass({ breakAll: true })`。

## 3. 颜色与文字

- 三档文字：`text-foreground`（主）/ `text-foreground-secondary`（辅助）/ `text-foreground-muted`（仅 placeholder、disabled；**非文本次要图标**属 §6 已知例外，如头部工具条的静音图标按钮）。
- 主色实心块上的文字用 `text-on-primary`（antd `colorTextLightSolid`），不写 `text-white`。
- 颜色链路：`--ant-*`（antd cssVar，作用域 `.css-var-app` 必须挂在 `<html>`）→ `--color-*`（项目语义，`index.css` 的 `:root`）→ Tailwind 类。组件只消费最后一层。
- React 渲染前的窗口画布由原生 `BrowserWindow.backgroundColor` 独家承担（窗口创建链 `resolveNativeTheme` 解析，与 WCO overlay 同源同时点）；renderer 的 `html, body` 恒透明叠于其上，首帧 `data-theme` 由主进程经 URL query 显式传入。React 根必须不透明满幅，否则切换主题后原生底色会从缝隙透出。
- 语义色（success / warning / danger / primary）**只做图标、圆点、描边、表面**；承载信息的文字用中性色。
- 语义状态用 `StatusTag`（§5）。antd 的 `Tag color="warning|success|error"` 文字色是基色，浅色下 1.83–3.68:1，禁止承载信息。
- 代码文字用 `font-mono`；数字与版本号同理。

## 4. 内容列与滚动模型（触发式切换）

基线仍是页面滚动（`entries/home/App.tsx` 的 `<main>` 用 `overflow-hidden` 钳制，内层 `div` 承担唯一的 `overflow-y-auto` + 卡片流）。**当某个 feature 引入长列表 / 表格 / 虚拟化数据区（预期内容高度超过视口）时**，该 feature 切换为数据区滚动模型：

高度链纪律（从 `main` 容器到数据区的每个 flex 祖先）：

1. 每个允许子元素收缩的 flex 祖先必须 `min-h-0`。**`flex-1` 不带 `min-h-0` 是不够的**——默认的 intrinsic 最小高度会让内容把页面撑开，这是此模型最常见的失效方式。
2. 链上**恰好一个** `overflow-auto`：最内层数据区。需要钳制的祖先用 `overflow-hidden`；禁止出现两个竞争滚动区。
3. 非滚动区（表头、过滤器、摘要、footer）一律 `shrink-0`。
4. sticky 表头是滚动区的**第一个子元素**（`sticky top-0` 才能解析到正确的滚动容器），且必须有不透明背景 + `border-b` + 已登记的 z-index（沿用 §2 的 30/50 登记制，禁止新造层级）。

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

- 一律 `AppCard`，不直接用 antd `Card`，不再引入 `glass-card`。
- 卡片只有一个内容块时，给它 `flex-1`（body 已是 flex column），避免行内等高留下空白。
- 卡片头右侧动作（`extra`）与标题之间由 `AppCard` 统一留 12px，不在各卡片里手写 `ml-*`。
- hover 由 `AppCard` 提供（保持描边颜色）；组件内不再写 `hover:border-*`。
  **浅/深是两套，都只动阴影**：浅色 hover 加深投影；深色投影换成纯黑、更深更散。
  深色不能沿用浅色公式——`color-text-primary` 在深色下是白色，`color-mix` 出来是一圈白色晕光；也**不抬背景**，抬面会让整张卡片变亮、看上去像在发光。
- 卡内凹槽用 `bg-background-sunken`；页面上的浮起卡片用 `bg-background-elevated`。
- **画布与文档站同底色**：`styles/antd-theme.ts` 的 `CANVAS_TOKENS` 把两个模式都对齐文档站——浅色 `colorBgLayout #fafafa`（gray14）+ 白容器；深色画布 `#151515`（gray2）→ 容器 `#1b1b1b`（gray4）→ 浮层 `#242424`（gray5）。三个值必须成组改：只抬画布会把 antd 容器的默认 `#141414` 压到比画布还暗，卡片凹下去。容器色同时是主进程首帧底色（`titlebar-overlay.ts` 的 `getWindowBackgroundColor()`，与 WCO overlay 同源），改一处必须同步另一处，否则冷启动第一帧会闪。

### 状态标签：`StatusTag`

```tsx
<StatusTag tone="warning">延迟稍高</StatusTag>;
```

中性文字 + 6px 语义色圆点；颜色只是辅助，文字本身能读。

### 截断文本：`EllipsisText`

- 单行省略一律用它，不手写原生 `title`：只有真正溢出时才弹 antd Tooltip。
- 作为 flex 子项时组件自带 `min-w-0`（否则省略由外层容器裁出，自身检测不到溢出）。
- 多行截断仍用 `line-clamp-*`，不在本组件职责内。

### 表单行

- 标签 12px `text-foreground-secondary`；控件高度 28（small）；行内 `gap-1.5`。
- 开关/下拉与说明同排时，说明用 12px secondary，不抢标签权重。

### 诊断输出

- 统一 `statusBoxClass()`（`lib/classNames.ts`）：凹槽底 + 1px 描边 + 等宽字 + `select-text`。
- 系统信息、VID/PID、日志路径、错误原文必须可选中复制。

### 只读数值读数

百分比、字节数、速率这类**状态数据**不得借用按钮承载（尤其不得用 `disabled` 按钮：antd 会把文字压到 25% 黑，实测 1.81:1，读数看不清）：

```tsx
<span className="inline-flex h-7 items-center gap-1.5 rounded-md bg-background-sunken px-2 font-mono text-xs tabular-nums text-foreground">
  42%
</span>;
```

占位与动作按钮同高同位置（版式不跳），但不可点击、不参与按钮色板。只有**可点的东西**才长成按钮。

### 分区手段：色带 / 卡片 / 间距

三种分区手段各司其职，同一屏不混用强度：

| 场景                     | 手段 | 实现                                               |
| ------------------------ | ---- | -------------------------------------------------- |
| 窗口固定头尾（不随滚动） | 色带 | `bg-background-sunken` + `border-border/60` 发丝线 |
| 滚动区里的内容块         | 卡片 | `AppCard`：白底 + 弱描边 + 投影                    |
| 同组元素之间             | 间距 | 遵循 §2「组间距 > 组内距」                         |

禁止用默认 `border-border`（1px 实心灰）切分区：它比卡片描边重一档，会把标题栏之类的固定区永久顶到最前面。

### 文档式长页：不套卡（导航「调用链路」，路由 `/architecture`）

这一页不是数据集看板，是「一次调用的逐层解剖」——内容是连续叙述，没有并列数据块。该页**不套 `AppCard`**（上表「滚动区里的内容块 → 卡片」的登记例外），结构为 hero → 两片视图（链路 5 站 / 现场演示）：

- **hero 取文档站 `index.mdx` 的字级**：12px 等宽 kicker → `clamp(24px, 3vw, 36px)` 标题（任意值里的 px 也在门禁口径内，端点必须落在字级阶上）（`leading-[1.08]`、`tracking-[-0.02em]`）→ 16px 导语（`text-base`、`leading-[1.7]`、`max-w-prose`；文档站用 15px，本仓字级阶只有 12/14/16/24/36，取 16）。页面最大字号就是这里，别再往下摆第二大的标题。
- **两片读法在 hero 右上角用 `Segmented` 切，一开始就可切**：`调用链路`（默认，5 个站点）与 `自己跑一遍`（真实 IPC 回执）。演示**不占站点序号**——五站是一次调用的解剖，跑一遍是另一种读法，两者不是同一条链上的第 1 站与第 6 站。hero 用 `flex flex-wrap items-start justify-between`：切换器靠右上，导语在左，窄屏折行不压标题。
- **三段章节按「在哪里发生」命名**：`渲染进程` 01–02 / `主进程` 03–04 / `回到渲染进程` 05——三个标签连起来读就是一个往返，不靠比喻。
- **间距四档**（这是层次的主要手段）：hero→首章 40 / 章节间 56 / 站间 24 / 站内 10。56 是页面的最大空档。
- **竖轴只活在章节内部**：1px `bg-border/60` 发丝线，序号与内容都在线右侧；跨章节的 56px 空白里没有线，那正是「换章」的信号。
- **段头 = 12px 等宽标签 + 一条 `border-t border-border/60` 拉满右侧**：那根线把 48px 空白「撑满」，读起来是新的一章而不是排版松了。
- **序号用等宽两位数** `01`–`05`（`font-mono tabular-nums` 12px 次要色，与标题共用 `leading-5` 对齐基线），**不用实心圆点**：圆点 + 连线的组合是步骤条组件的语汇，会被读成表单向导。演示视图**不带序号也不带竖轴**，只用一个段头 + 一行说明，不冒充链路的一站。
- **代码井** `bg-background-elevated` + `border-border/60` + radius 8；收益说明降为 12px 次要色**留在井下方**（散文不应先于证据出现）。
- **收益说明不带语义色图标**：同一个绿色对勾重复多次会把注意力从代码挪到对勾上。
- **页面唯一的动作**（`运行 system.ping`）用 default 按钮 + 等宽文案，只活在演示视图里；primary 留给真正的表单提交。
- **切进「自己跑一遍」若还没跑过，页面替用户点一次**：那一片的全部价值是真实回执，留着空态只会让人对着「尚未发起调用」发呆。条件是 `status === 'idle'`（跑过就不再自动触发，成功或失败同理），失败后重试仍要用户自己点——自动只发生一次。
- **空态不套框**：跑之前只有一行「尚未发起调用」；结果井**随 traceId 出现**——号在发起前就造好，不必等返回，这正是预生成的意义。返回后再补上 data / 耗时 / 失败文案。
- **结果井三段式**：成败两侧都摆 `traceId`（由调用点在发起前自己生成、经 `callIpc` 的 options 交给 preload；失败侧以 `IpcError` 回传值为准——两者同为 32 位 hex 且可复制，它是这页唯一能拿去对账主进程日志的东西），成功侧再摆渲染端往返耗时（本页在发起前后自己计时）与解包后的 `data`，失败侧摆「错误消息（语义 code）」。不再展示 `Result` 信封本身：lib 已把它解成 data/异常，页面不该再演一遍解包。

### 视图切片器：`Segmented`

只用于**页内读法切换**（如 `/architecture` 的「调用链路 / 自己跑一遍」），不用于页面级导航：导航是 header 的 `Tabs`（`tablist`），`Segmented` 是单选组（radio），拿去当导航会被读屏念成「选一个选项」。

- **轨道有自己的底色**：`SEGMENTED_TOKENS`（浅 `#ebebeb` / 深 `#1b1b1b`）经 `components.Segmented.trackBg` 生效。antd 默认值是 `colorBgLayout`，而本仓已把它改成画布色，不给一档专属底色轨道就与页面逐字同色。选中项保持 antd 默认 `colorBgElevated`，**不另加描边、不改选中底色**。
- **项间 `margin-inline-end` 读 `--ant-segmented-track-padding`**（末项不加）：与 `trackPadding` 同一个值。药丸四周的留白和项与项之间的缝是同一道分槽线，不是内容间距；两处不同源就会改一处错一处。
- **`trackPadding` 用 antd 默认的 2**（`lineWidthBold`，在 `styles/antd-theme.ts` 显式写死，免得算法换档时静默漂移）：label 高 `32 − 2×2 = 28px`，与默认档持平。**不要**为此抬 `controlHeight`：那是全应用密度，Button / Input / Select 全跟着长高，`Select.optionPadding` 还得跟着重算。
- **尺寸用默认档**（左右 15px），不用 `size="small"`（7px，两个短标签会挤成一块）。不进动作层级（§6）。

### 加载图标：`AppLoadingIcon`

`src/components/ui/AppLoadingIcon` 是本仓唯一加载图形，经 `AppProviders` 的 `ConfigProvider` 一处挂到 `button.loadingIcon` / `spin.indicator` / `select.loadingIcon`；业务侧只写 `loading`，不自己拼图标。

- **登记偏离**：不用 `@ant-design/icons` 的 `LoadingOutlined`，而是自绘双弧 + 发丝连线的 1em SVG（`strokeWidth=2.42`，`useId` 去冒号后供三段 `linearGradient` 用，避免多实例串色）。旋转挂在内层 `<g>`（`.app-loading-spin`，`transform-box: fill-box`）——1em 盒子恒定，小尺寸下描边不抖；关键帧与 `.app-loading-icon` 的基线修正都在 `src/styles/antd-behaviors.css`。
- 只收 `className` / `style`，不 `...rest` 透传；`aria-hidden="true"`，语义交给宿主 Button / Spin。
- 自定义节点会被 `.ant-spin-dot` 的盒规则压进 1em，别再给 Spin 传更大的节点。


### 窗口头部工具条 / 溢出菜单

无边框窗口右上角的悬浮工具条（如更新窗口的「更多 + 关闭」）：

- 图标按钮用 antd `Button type="text" size="small" icon={<X/>}`，尺寸 `h-8 w-8`，
  默认色 `text-foreground-muted`、hover 升到 `text-foreground`（§6 例外允许 muted 用于非文本图标）。
- 容器加 `.no-drag`，否则按钮落在窗口拖拽区内点不动。
- 溢层菜单（`Dropdown` / `Popover` / `Tooltip`）把 `no-drag` 挂 **popup 根节点**
  （`rootClassName="no-drag"`），规则与踩坑记录见 `AGENTS.md` §4.3。
- 布尔型偏好放进菜单时：**勾选态自己表达**。antd v6（`@rc-component/menu`）的 `selectedKeys`
  只给 `<li>` 加类名，既不画勾也不产出 `aria-checked`，所以视觉用勾号图标（`aria-hidden`）、
  状态用 `sr-only` 文本（`已开启` / `已关闭`）——只靠图标或颜色则读屏与色觉障碍用户都无法感知（§5.7）。
- 危险/有副作用的关闭动作要二次确认时用 `App.useApp().modal.confirm`，文案只承诺确定会发生的后果
  （如「下载不会被取消」），不承诺取决于用户配置的行为（如「一定在后台继续」）。

### 空态 / 加载 / 错误

- 内容依赖视图必须有空态；不能用禁用控件假装空态。
- **状态块空态去卡化**：窗口里既没有进度卡也没有日志卡时（更新窗口的「检查中 / 已是最新」），状态块是**整窗内容**，用居中的无框 hero：容器 `section` 用 `my-auto flex flex-col items-center`（`my-auto` 吸收剩余高度，内容超高时归零不裁顶），内部竖排「标签（`text-xs` 次要色）→ 结论（`text-2xl`）→ 说明（`text-sm` 次要色，`max-w-sm`）→ 动作按钮独立成行居中」；一旦有卡片就回到左对齐行式排布。判据是 `updater/status-mapping.ts` 的 `showsCompactStatus`。
  为什么**不**套卡片：卡片是容器，容器要装一组东西，空态只有一句话；而按本文的分区表，卡片属于「滚动区里的内容块」，整窗内容该用间距与居中来建立结构。给一句话套边框只是把空白围起来给人看 —— 框外上下留白（实测 67px）与框内 padding（实测 40px）同量级，两套留白互相抵消，且卡比内容列窄（448 vs 652）会在左右留下 102px 沟槽，被读成「弹窗」而不是「卡片」。没有卡框后，结论标题才配得上 24px 这个层级顶点。
- **滚动只能有一层**：卡片跟着内容长，不要给日志卡之类的内容卡加 `flex-1` + 卡内 `overflow-y-auto` —— 那会与内容区的滚动竞争（§4「链上恰好一个 `overflow-auto`」），而且内容会在卡的下沿被横切成半个字，看起来像 bug。
- **日志卡只出现在放得下的状态**：`showsChangelog` 只在 `available / downloaded / cancelled` 为真。`downloading` 有进度卡、`error` 有警示卡，剩余高度不足；此时宁可整卡不渲染，剩余空白交给间距吸收。
- 空态里进行中只留 spinner，不摆 disabled 的 loading 按钮：标题已经说了「正在检查」，禁用按钮只是把同一句话重复第三遍；无字 spinner 下方补一行 `text-xs` 预期时长（「通常几秒内完成」），免得转圈看起来像卡住。
- 首次加载用 `Skeleton`；异步动作的进行中用按钮 `loading`，不整卡 Spin。
- 错误用 `Alert` 给语义结论，原始报文降级为 secondary 文案。

## 6. 动作层级

- 每张卡最多一个 `type="primary"`；刷新、导出、打开目录类工具动作一律 default。
- 破坏性动作不因“危险”就变主色；危险靠文案与二次确认表达。
- 一屏 primary 目标 ≤3；新增 primary 前先问“它是不是这张卡唯一该做的事”。

## 7. 可访问性基线（不承诺 AA）

- UI 文字 ≥12px；项目自有正文/数据文字 ≥4.5:1（当前均满足）。
- 已知例外（记录在案，不作为缺陷上报）：
  - 主按钮白字 / 浅色主色链接 4.10:1；
  - 暗色主色链接 3.55:1；
  - `colorTextTertiary` 3.36:1（仅限 placeholder / disabled / 非文本次要图标）；
- 自定义可点元素必须有 `focus-visible` 焦点环（2px + offset）；禁止 `focus:outline-none` 无替代。
- 纯图标按钮必须有 `aria-label`，文案走 `t` 宏，不硬编码英文。

## 8. 动效

- 交互过渡 150–200ms；只过渡具体属性（`transition-colors` / `box-shadow`），禁止 `transition-all`。
- 动效只确认状态变化，不做入场表演。豁免：启动壳 logo 入场（实现位于入口内联 HTML，品牌时刻）。

## 9. 提交前清单

1. `pnpm typecheck`、`pnpm lint`、`pnpm test` 全绿。
2. 无 `text-[Npx]`、无 tsx 内 hex 颜色、无未定义语义类（`verify:prebuild` 会拦前两项）。
3. 浅/深各看一眼：文字可读、卡片无空洞、hover 不削弱描边。
4. 新组件先查 `components/ui`（`AppCard` / `StatusTag` / `CardTitle` / `CodeHighlight` / `EllipsisText`）再动手。
5. 颜色链路改动后确认 `<html>` 有 `css-var-app` 类且 `--color-primary` 非空（e2e `settings.spec` 已断言）。
6. 改文案后跑 `pnpm i18n:extract` + `pnpm i18n:check`；英文按长度预算自查，并在中英两种语言下各看一眼标题是否被截断。

## 指针

- 品牌色唯一真源：`src/styles/design-tokens.ts` 的 `BRAND_PRIMARY`。
- cssVar 作用域类：同文件的 `CSS_VAR_KEY`；`applyColorScheme()` 负责挂到 `<html>`。
- 详细设计链路与合规说明：[设计规范与令牌（Design Tokens）](../../docs/src/pages/ui/design-tokens.md)。
- 品牌定制（换 logo / 主色 / 应用名）：[配置项归属（Configuration-map）](../../docs/src/pages/dx/configuration-map.md)。
