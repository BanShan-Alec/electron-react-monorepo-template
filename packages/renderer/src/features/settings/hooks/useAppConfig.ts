import { IPC_CHANNELS } from '@app/shared/constants/ipc-channels';
import { t } from '@lingui/core/macro';
import type { AppConfig } from '@shared/schemas/config';
import type { AutoLaunchStatus } from '@shared/types/system';
import { App } from 'antd';
import { useEffect } from 'react';
import { useIpc } from '@/hooks/useIpc';
import { useAppStore } from '@/stores/useAppStore';

// 私有常量

// 可抽离的逻辑处理函数/组件
export interface UseAppConfigResult {
  appConfig: AppConfig | null;
  error: Error | undefined;
  autoLaunchStatus: AutoLaunchStatus | null;
  isLoading: boolean;
  fetchConfig: () => void;
  handleUpdateConfig: (partial: Partial<AppConfig>) => Promise<void>;
  handleResetConfig: () => Promise<void>;
}

export function useAppConfig(): UseAppConfigResult {
  const { message } = App.useApp();
  const setThemeMode = useAppStore((state) => state.setThemeMode);
  const setLanguage = useAppStore((state) => state.setLanguage);

  // 网络IO（显式挂载触发）—— 拉取偏好配置
  const {
    data: appConfig,
    error: configError,
    loading: isFetching,
    refresh: fetchConfig,
    run: fetchConfigRun,
  } = useIpc(IPC_CHANNELS.CONFIG_GET, {
    onSuccess: (data) => {
      setThemeMode(data.theme);
      setLanguage(data.language);
    },
    onError: (err) => {
      const detail = err.message;
      message.error(t`读取偏好设置失败: ${detail}`);
    },
  });

  // 网络IO（显式挂载触发）—— 查询开机自启状态（含平台能力与系统侧拦截标记）
  const {
    data: autoLaunchStatus,
    refresh: fetchAutoLaunchStatus,
    run: fetchAutoLaunchStatusRun,
  } = useIpc(IPC_CHANNELS.SYSTEM_GET_AUTO_LAUNCH_STATUS);

  // 显式挂载触发：初次拉取（run 引用稳定，不会自触循环）
  useEffect(() => {
    fetchConfigRun();
    fetchAutoLaunchStatusRun();
  }, [fetchConfigRun, fetchAutoLaunchStatusRun]);

  // 网络IO（显式触发）—— 局部更新后回填
  const { runAsync: updateConfigAsync } = useIpc(IPC_CHANNELS.CONFIG_UPDATE, {
    onError: (err) => {
      const detail = err.message;
      message.error(t`更新偏好设置失败: ${detail}`);
    },
  });

  // 网络IO（显式触发）—— 恢复默认值后回填
  const { runAsync: resetConfigAsync, loading: isResetting } = useIpc(IPC_CHANNELS.CONFIG_RESET, {
    onSuccess: (data) => {
      setThemeMode(data.theme);
      setLanguage(data.language);
    },
    onError: (err) => {
      const detail = err.message;
      message.error(t`恢复默认配置失败: ${detail}`);
    },
  });

  // 逻辑处理函数
  const refreshAll = async () => {
    await Promise.all([fetchConfig(), fetchAutoLaunchStatus()]);
  };

  const handleUpdateConfig = async (partial: Partial<AppConfig>) => {
    try {
      await updateConfigAsync(partial);
      if (partial.theme !== undefined) {
        setThemeMode(partial.theme);
      }
      if (partial.language !== undefined) {
        setLanguage(partial.language);
      }
      await refreshAll();
    } catch {
      // 过期响应 CancelledError 与业务异常均已丢弃/提示，此处防止未处理拒绝
    }
  };

  const handleResetConfig = async () => {
    try {
      await resetConfigAsync();
      await refreshAll();
    } catch {
      // 同上
    }
  };

  return {
    appConfig: appConfig ?? null,
    error: configError,
    autoLaunchStatus: autoLaunchStatus ?? null,
    isLoading: isFetching || isResetting,
    fetchConfig,
    handleUpdateConfig,
    handleResetConfig,
  };
}
