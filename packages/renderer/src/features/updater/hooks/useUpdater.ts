import type { UpdaterSnapshot } from '@shared/types/updater';
import { useEffect, useRef, useState } from 'react';
import { callIpc, subscribeIpc } from '@/lib/ipc';
import { shouldAutoCheckOnOpen } from '../status-mapping';

export function useUpdater() {
  // null = 首份快照尚未到达（网页式 loading 态）：不预置 idle 默认值，避免首帧闪「保持最新」
  const [snapshot, setSnapshot] = useState<UpdaterSnapshot | null>(null);
  // 开窗即查每个挂载周期只判定一次：基于首份到达的快照，后续状态流转不再触发
  const autoCheckEvaluatedRef = useRef(false);

  // 动作成功即完成：状态变更统一经 updater:event:state 推送回写（主进程内置去重时状态未变，无需回写）；
  // 失败行已由 callIpc 落盘，错误快照同样经状态推送展示
  const runAction = async (pending: Promise<UpdaterSnapshot>) => {
    try {
      await pending;
    } catch {
      // 失败不在此处提示，见上
    }
  };

  // 窗口内点击 = 用户的显式动作，与开窗即查区分开；来源随调用一起声明
  const handleCheck = () => runAction(callIpc('updater.check', { source: 'window-manual' }));

  const handleDownload = () => runAction(callIpc('updater.download'));

  const handleCancel = () => runAction(callIpc('updater.cancel'));

  const handleInstall = async () => {
    try {
      await callIpc('updater.install');
    } catch {
      // 同上
    }
  };

  const handleClose = async () => {
    try {
      await callIpc('updater.closeWindow');
    } catch {
      // 同上
    }
  };

  // 错误态重试：有版本号说明坏在下载/安装环节，重试走重新下载；否则才是重新检查（window-manual）
  const handleRetry = async () => {
    if (snapshot?.version) {
      await handleDownload();
    } else {
      await handleCheck();
    }
  };

  // ⑥ 组件 Effect
  useEffect(() => {
    // 状态流转订阅：onStateChanged 为粘性通道（preload 常驻监听 + 缓存最新快照 + 订阅微任务重放），
    // 订阅瞬间即可拿到初始快照；后续每次状态变更由主进程推送，单一数据源、IPC 保序，无需拉取与版本号
    const unsubState = subscribeIpc('updater.onStateChanged', (next) => {
      setSnapshot(next);
      if (!autoCheckEvaluatedRef.current) {
        autoCheckEvaluatedRef.current = true;
        // 开窗即查仅限「还没有结果」的阶段（其它阶段有结果或正在推进，见 shouldAutoCheckOnOpen）
        if (shouldAutoCheckOnOpen(next.state)) {
          // 开窗即查属于背景动作（用户没点），与窗口内的手动检查区分开
          void runAction(callIpc('updater.check', { source: 'window-auto' }));
        }
      }
    });

    // 下载进度流式订阅：进度不是完整快照，仅叠加在前一状态上
    const unsubProgress = subscribeIpc('updater.onProgressChanged', (progress) => {
      // 只有正在下载时才叠加进度：取消/失败后迟到的进度事件不得把状态拨回 downloading
      setSnapshot((prev) => (prev?.state === 'downloading' ? { ...prev, progress } : prev));
    });

    return () => {
      unsubState();
      unsubProgress();
    };
  }, []);

  // 「UI 有错 ⇒ 渲染日志必有行」：错误经事件推送到达（非 invoke 失败）时
  // 调用失败行不存在，此处补呈现行；同态重复推送不重复记
  useEffect(() => {
    if (snapshot?.state === 'error') {
      logger.warn('[updater] Error state presented:', snapshot.code, snapshot.error);
    }
  }, [snapshot?.state, snapshot?.code, snapshot?.error]);

  return {
    snapshot,
    handleCheck,
    handleDownload,
    handleCancel,
    handleInstall,
    handleClose,
    handleRetry,
  };
}
