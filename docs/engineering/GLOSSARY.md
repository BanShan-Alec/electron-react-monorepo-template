# 工程流程词汇表

本语境描述仓库的 PR 交付与评审工作流；具体产品领域词汇在派生项目的根目录 `GLOSSARY.md` 中按需建立。

## Language

### 交付结构

**规格分支** (Spec branch):
承载一份 spec 全部工单改动的分支，命名为 `spec/<slug>`。
_Avoid_: 集成分支、integration branch

**工单 PR** (Ticket PR):
单张工单合入**规格分支**的 PR；逐行评审发生在这里。
_Avoid_: 普通 PR、子 PR

**规格 PR** (Spec PR):
从**规格分支**指向默认分支的唯一交付 PR，同时充当进度看板；本身不做逐行评审。
_Avoid_: 集成 PR、spec-integration PR

**收口 PR** (Closing PR):
收口修复进入**规格分支**的唯一非工单 PR，分支命名为 `closing/<slug>`（再次收口修复时可新开 `closing/<slug>-2` 或复用 `closing/<slug>`）。
_Avoid_: fallback PR、收口豁免提交

**单 PR** (single PR):
直接 `implement` 模式下的唯一 PR，目标分支为默认分支，不经过**规格分支**。
_Avoid_: Direct PR

**进度看板**:
**规格 PR** 正文中随工单合入而更新的交付进度视图。
_Avoid_: 本地看板、pull 看板

### 评审

**本地评审**:
在本地运行的 `code-review` 检查。
_Avoid_: Code Review（裸用）

**异步远端评审**:
由远端平台自动运行、不阻塞合入的评审（如 OCR）。
_Avoid_: AI 评审（不分本地与远端）

**评审状态**:
单个**工单 PR** 或**收口 PR** 的异步远端评审状态：`queued`、`in progress`、`finished with full coverage`、`failed` 或 `partial coverage`（仅**工单 PR** 计入**规格 PR** Ready gate）。
_Avoid_: 覆盖率、verdict、Review coverage

### 门禁

**基础门禁**:
**工单 PR** 与**收口 PR** 合入**规格分支**前必须通过的检查集合（`typecheck / lint / test / docs`）。
_Avoid_: baseline checks（裸用）

**必需门禁**:
默认分支保护要求的检查集合（`typecheck / lint / test / e2e / docs`）。
_Avoid_: required checks（裸用）

### 工单图

**就绪工单集** (frontier):
阻塞依赖已合入**规格分支**、当前可以开工的工单集合。
_Avoid_: ready list、待办队列
