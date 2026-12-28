import { t } from '@lingui/core/macro';
import { useLingui } from '@lingui/react';
import { Badge, Tabs } from 'antd';
import { addTransitionType, memo, startTransition, useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import logoCompact from '@/assets/logo-compact.svg?url';
import { EllipsisText } from '@/components/ui/EllipsisText';
import { appTagline } from '@/lib/brand';
import {
  getTabTransitionType,
  HEADER_TABS,
  type HeaderTab,
  resolveHeaderTab,
  saveLastActiveTab,
} from '@/lib/tab-preference';

const _Header = (props: HeaderProps) => {
  useLingui();
  const [location, navigate] = useLocation();

  // 变量声明、解构
  const locationTab = resolveHeaderTab(location);

  // 组件状态
  const [selectedTab, setSelectedTab] = useState(locationTab);

  // 网络IO

  // 数据转换
  const appName = window.__APP_ENV__?.appName || 'Electron App';
  const tabLabels: Record<HeaderTab, string> = {
    '/dashboard': t`总览看板`,
    '/architecture': t`调用链路`,
    '/docs': t`文档站`,
  };
  const tabItems = HEADER_TABS.map((tab) => ({ key: tab, label: tabLabels[tab] }));

  // 逻辑处理函数
  const handleTabChange = (key: string) => {
    const nextTab = key as HeaderTab;
    // 过渡提交期间 location state 可能落后于已同步 pushState 的 hash，以实时 hash 判断避免连点被误吞
    const currentTab = resolveHeaderTab(window.location.hash.slice(1) || location);
    if (nextTab === currentTab) return;

    // 标签选中态与持久化走即时通道，不被内容区的 transition 渲染阻塞
    setSelectedTab(nextTab);
    saveLastActiveTab(nextTab);

    startTransition(() => {
      addTransitionType(getTabTransitionType(currentTab, nextTab));
      navigate(nextTab);
      props.onTabChange?.(nextTab);
    });
  };

  // 组件Effect
  useEffect(() => {
    setSelectedTab(locationTab);
  }, [locationTab]);

  useEffect(() => {
    saveLastActiveTab(selectedTab);
  }, [selectedTab]);

  // 组件渲染
  return (
    <header className="bg-background-container border-b border-border sticky top-0 z-30 select-none">
      {/* Layer 1: 系统标题栏（高度 32px，与原生 WCO 按钮/红绿灯同轴避让并独占窗口拖拽） */}
      <div className="drag-region h-8 px-4 flex items-center justify-between">
        <div className="flex items-center gap-2 min-w-0">
          <img src={logoCompact} alt="" draggable={false} className="w-4 h-4 shrink-0" />
          <EllipsisText
            className="text-xs font-semibold text-foreground tracking-tight truncate"
            tooltip={appName}
          >
            {appName}
          </EllipsisText>
          <Badge
            count={window.__APP_ENV__?.appVersion || 'v0.0.0'}
            color="var(--color-primary)"
            className="shrink-0 scale-90 origin-left"
          />
        </div>
      </div>

      {/* Layer 2: 业务导航栏（非拖拽区，左侧 Tabs 标签页，右侧副标题描述） */}
      <div className="px-6 flex items-center justify-between gap-4 -mb-px">
        {/* 左侧：Tabs 页面切换 */}
        <div className="flex items-center min-w-0 flex-1">
          <Tabs
            activeKey={selectedTab}
            items={tabItems}
            onChange={handleTabChange}
            onTabClick={handleTabChange}
            tabBarStyle={{ marginBottom: 0 }}
            className="[&_.ant-tabs-nav]:mb-0 [&_.ant-tabs-nav::before]:border-b-0"
          />
        </div>

        {/* 右侧：副标题描述（窄窗隐藏，优先保证导航可用） */}
        <p className="hidden lg:block min-w-0 text-xs text-foreground-secondary leading-snug line-clamp-2 text-right">
          {appTagline()}
        </p>
      </div>
    </header>
  );
};

// props 类型定义
export interface HeaderProps {
  onTabChange?: (tab: HeaderTab) => void;
}

export const Header = memo(_Header);
