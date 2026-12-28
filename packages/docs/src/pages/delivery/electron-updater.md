---

title: 应用更新（Electron Updater）
description: 采用 8 态显式快照状态机接管更新生命周期，禁用静默强装，支持中途取消（cancelled）与退出清理。
---

# 应用更新（Electron Updater）

> **TL;DR**：全面接管 `electron-updater`。显式关闭 `autoDownload` 与 `autoInstallOnAppQuit`，通过 8 态受控快照状态机向渲染层节流推送进度，支持中途取消下载（置为 `cancelled` 并保留版本信息供重试），并在应用退出时先取消下载再退出，杜绝文件锁与无界面进程残留。

## 1. 为什么不能只靠默认自动更新

`electron-updater` 的默认行为在桌面端很容易引发体验事故：后台静默下载完就在用户退出时强制覆盖安装，打断手头工作；高速下载时每秒触发上百次进度事件，直接把主进程与渲染层之间的通信挤卡；下载进行到一半用户关闭窗口，后台文件句柄和无界面进程还可能继续残留。

因此仓库全面接管更新生命周期，用一套受控闭环替代黑盒默认逻辑：

- **显式确认下载与重启**：禁用 `autoDownload` 与 `autoInstallOnAppQuit`，把下载时机和重启安装决定权完全交还给用户。
- **状态透明与节流广播**：用统一的 8 态快照和 `PROGRESS_EMIT_THROTTLE_MS`（250ms）节流推送，避免高频 `download-progress` 挤爆 IPC 与渲染层。
- **取消与退出协同 + 差量升级**：支持中途取消（保留版本信息供重试）与关闭窗口先取消再退出；打包阶段开启 `generateUpdatesFilesForAllChannels: true` 产出全通道元数据，Release 上传 `*.blockmap` 与 `latest*.yml` 后，`electron-updater` 自动执行块级差量下载。

## 2. 核心机制

`UpdaterService` 用一份 `UpdaterSnapshot` 承载全量状态，8 个状态由 `@app/shared` 的 `updaterStateSchema` 统一定义（`idle`、`checking`、`available`、`downloading`、`downloaded`、`cancelled`、`up-to-date`、`error`）；每次变更经 `emitState()` 推送给更新窗口，并在出口统一注入运行期 `currentVersion`。

```mermaid
stateDiagram-v2
    state "主进程（Main）· UpdaterService" as MainProcess {
        state "空闲（idle）" as idle
        state "检查中（checking）" as checking
        state "有可用更新（available）" as available
        state "下载中（downloading）" as downloading
        state "已取消（cancelled）" as cancelled
        state "已下载（downloaded）" as downloaded
        state "已是最新（up-to-date）" as upToDate
        state "错误（error）" as error

        [*] --> idle
        idle --> checking: check() / checkSilently()
        checking --> available: update-available
        checking --> upToDate: update-not-available
        checking --> error: 检查失败或超时
        available --> downloading: download()
        downloading --> downloaded: update-downloaded
        downloading --> cancelled: cancel() 取消
        downloading --> error: 下载失败
        cancelled --> downloading: download() 重新下载
        cancelled --> checking: check() 重新检查
        error --> downloading: download() 重试下载
        error --> checking: check() 重试检查
        downloaded --> [*]: install() 触发 quitAndInstall

        note right of idle
            emitState() → updater:event:state
            emitProgress() 经 250ms 节流 → updater:event:progress
        end note
        note right of downloading
            退出分支：quitAfterCancellingUpdate()
            先 await cancel()（2s 超时兜底），再 app.quit()
        end note
    }
```

→ 源码：[packages/shared/src/schemas/updater.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/shared/src/schemas/updater.ts) · [packages/main/src/services/updater.service.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/main/src/services/updater.service.ts)

`initElectronUpdater()` 在初始化时关闭 `autoDownload`、`autoInstallOnAppQuit` 与 `fullChangelog`（只展示目标版本，跨版本日志交给 `CHANGELOG.md`）。入口方法各自带状态守卫：`check()` 在 `checking` / `downloading` 态抛 `UPDATER_ALREADY_RUNNING`；`download()` 仅接受 `available` / `cancelled` / `error` 态；`install()` 仅接受 `downloaded` 态并调用 `updater.quitAndInstall(false, true)`。

### 关键实现：取消下载与退出协同

`UpdaterService.cancel()` 是取消分支的唯一入口：除了渲染层经 IPC 主动触发外，主窗口关闭且未开启托盘驻留时，`HomeWindowModule.quitAfterCancellingUpdate()` 会先 `await cancel()`（2 秒超时兜底）再执行 `app.quit()`。

→ 源码：[packages/main/src/services/updater.service.ts](https://github.com/BanShan-Alec/electron-react-monorepo-template/blob/main/packages/main/src/services/updater.service.ts)

```ts
public async cancel(): Promise<UpdaterSnapshot> {
  this.clearDevSimulationTimer();

  if (this.snapshot.state === 'downloading') {
    if (this.cancellationToken) {
      try {
        this.cancellationToken.cancel();
      } catch (err) {
        this.logger.warn('Failed to cancel token:', err);
      }
      this.cancellationToken = null;
    }
    // 取消后不再回退 available：保留 version/changelog 供 cancelled 态展示与重新下载
    this.snapshot.state = 'cancelled';
    this.snapshot.progress = null;
    this.snapshot.error = null;
    this.snapshot.code = null;
    this.emitState();

    // 主窗口已不存在且未开启托盘常驻时，取消下载后退出，避免无界面进程残留
    const homeWin = getWindow(WINDOW_IDS.HOME);
    const shouldMinimizeToTray = getAppConfigStore().get('minimizeToTray');
    if (!shouldMinimizeToTray && (!homeWin || homeWin.isDestroyed())) {
      this.logger.info('Download cancelled with no window and tray disabled, quitting app');
      app.quit();
    }
  }
  return this.getSnapshot();
}
```

取消后状态置为 `cancelled`（保留版本与更新日志），渲染层可重新调用 `download()` 恢复下载；`download()` 内部用局部变量 `token` 持有 `CancellationToken`，避免 `cancel()` 将实例字段置空后 `catch` 分支把「已取消」误判成「下载失败」。

下载完成后的通知入口统一收敛：在 `update-downloaded` 监听与 `mockEmit('downloaded')` 分支中，若 `userDismissedWindow` 为真，调用 `showDownloadedNotification()` 发系统通知（点击通知再经 `windowDelegate.show()` 拉起更新窗口），否则直接展示更新窗口。OTA 各阶段（`OTA_STAGES`）异常由 `reportSentryOtaError` / `reportSentryOtaEvent` 上报 Sentry。

未打包调试时，`check()` 与 `download()` 会按 `isDev` 自动进入模拟更新计时器流程，便于在本地完整走通 8 态转换与取消分支而不依赖真实 GitHub Release 产物。

- **官方文档**：[electron-builder Auto Update](https://www.electron.build/auto-update) — 读它能解决什么：了解 `autoUpdater` 事件模型、`CancellationToken`、`app-update.yml` 解析路径与 `.blockmap` 差量更新机制。

### 关键实现：更新日志展示链路

更新窗口的「更新日志」不把 GitHub 返回的富文本直接塞进 DOM，而是先把两个来源收敛成同一个 `Changelog` 结构，再由渲染层纯展示。

- **先弹窗后补发**：日志抓取不进弹窗链路。`update-available` 立即以 `changelog: null` 发射快照并拉起窗口，抓取完成或失败后再补发一次；渲染层把 `null` 解释为「正在获取更新日志…」，把 `undefined` 解释为兜底文案。
- **以自家 `CHANGELOG.md` 为主源**：`changelogen --release` 会在发版提交里写入 CHANGELOG 并打 tag，因此 `raw.githubusercontent.com/{owner}/{repo}/v{version}/CHANGELOG.md` 必然包含该版本小节；分类（🚀 新增特性 / 🩹 缺陷修复 / ⚠️ 行为变更 / ⚡ 性能优化）与中文描述比 GitHub 自动生成的 `What's Changed` 更有信息量。
- **兜底路径同样重要**：`raw.githubusercontent.com` 在境内网络下可能不可达，失败时回落 `info.releaseNotes` 的 HTML，经白名单重建（只留标题 / 列表 / 链接三种语义，属性全部丢弃，仅 `http(s)` href 转成 Markdown 链接），同时剔除 `Contributors` 段与 `by @user in` 提及。
- **分级与上限**：`primary` 是用户关心的变更；文档、重构、CI、工程维护归入 `secondary`，渲染层折叠成一行「另有 N 项…」。`primary` 超过 `CHANGELOG_MAX_PRIMARY_ITEMS`（20 条）时截断并提示外链；纯文档版本没有 `primary` 时整体提级，避免出现「本版本无内容」。
- **契约里没有 HTML**：`@app/shared` 的 `changelogSchema` 只承载 `{ title, tier, items[] }`，条目保留行内 Markdown（`**加粗**` 与 `[文本](url)`）交给渲染层既有解析器，主进程绝不向渲染进程传递原始富文本。

## 3. 桌面端避坑注意事项

| 避坑要点                           | 事故表现与原因                                                                            | 本仓库对齐方案                                                                                                                                             |
| :--------------------------------- | :---------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **退出应用被下载锁卡死**           | 下载进行中直接关闭主窗口，未取消的流持有临时文件句柄或残留无界面进程。                    | 主窗口关闭且未开启托盘常驻时进入 `quitAfterCancellingUpdate()`，先 `await cancel()`（2 秒超时兜底）再 `app.quit()`；`cancel()` 内无主窗也会主动退出。      |
| **发布配置 `app-update.yml` 缺失** | 目录构建（`build:unpack`）不含 `nsis` 等目标，导致打包态启动后点击检查更新直报 `ENOENT`。 | 打包期 `afterPack` 补写 `resources/app-update.yml`，`verify:postbuild` 校存在；运行期 `initElectronUpdater()` 对缺失场景回退到编译期 `bundledRepository`。 |
| **高频 Progress 冲垮渲染层**       | 高速下载每秒触发上百次 `download-progress`，频繁 IPC 序列化导致更新窗口卡顿。             | `emitProgress()` 结合 `PROGRESS_EMIT_THROTTLE_MS`（250ms）节流（100% 时立即放行）。                                                                        |
| **底层错误堆栈直接透出**           | 网络超时或原始异常堆栈（`net::ERR_*`）直接显示给用户，缺少语义指引。                      | `classifyError()` 将 `AppError` 已有码与 `net::ERR_*` 映射为 `UPDATER_NETWORK_ERROR` 等语义码，其余落回阶段兜底码。                                        |

- **严禁绕过 `UpdaterService` 直调 `autoUpdater`**：通道切换、feed URL 兜底、取消令牌、错误分类与进度节流均挂载在服务实例上，旁路调用会导致状态机与窗口失步。

## 延伸阅读

- 想看打包阶段如何补写 `app-update.yml` 以及安装包命名约定 → 见 [应用打包（Electron Builder）](/delivery/electron-builder)
- 想看新版本安装包和差量更新索引文件如何自动上传到 GitHub Release → 见 [发版流水线（Release Pipeline）](/delivery/release-pipeline)
- 想看打包完成后如何校验 `app-update.yml` 存在并做真实启动冒烟 → 见 [产物冒烟测试（Artifact Smoke）](/testing/artifact-smoke)
