import { Activity, memo, useEffect, useState, ViewTransition } from 'react';
import { Redirect, useLocation } from 'wouter';
import { Header } from '@/components/layout/Header';
import { ArchitectureFeature } from '@/features/architecture';
import { DashboardFeature } from '@/features/dashboard';
import { DocsFeature } from '@/features/docs';
import { resolveHeaderTab } from '@/lib/tab-preference';

/**
 * 路由切换叙事：每次路径变化落一行 info（首次渲染即初始路由）。
 * 「崩溃前用户翻到过哪页」是排障叙事的核心线索，主进程看不到这条线。
 */
function NavigationLogger() {
  const [location] = useLocation();
  useEffect(() => {
    logger.info('Route changed', { path: location });
  }, [location]);
  return null;
}

const TAB_ENTER_CLASSES = {
  default: 'none',
  'tab-forward': 'tab-panel-enter-right',
  'tab-backward': 'tab-panel-enter-left',
} as const;

const TAB_EXIT_CLASSES = {
  default: 'none',
  'tab-forward': 'tab-panel-exit-left',
  'tab-backward': 'tab-panel-exit-right',
} as const;

/**
 * 应用主界面内容编排。
 * - 三个 Tab 统一用 <Activity> 保留首次访问后的 DOM 与内部 state；隐藏态清理 Effects，后台 1s 轮询自动停止。
 * - 每个面板内嵌同配置 <ViewTransition>，Activity 显示/隐藏原生触发 enter/exit（类名不带固定 name，避免多面板重名变成 share）。
 * - Docs 首次访问才挂载，避免启动时隐藏 iframe 提前联网；Dashboard / Architecture 隐藏预渲染 DOM 但不执行 Effects。
 */
const _App = () => {
  const [location] = useLocation();
  const activeTab = resolveHeaderTab(location);
  const isDashboard = activeTab === '/dashboard';
  const isArchitecture = activeTab === '/architecture';
  const isDocs = activeTab === '/docs';
  const isKnownRoute =
    location.startsWith('/dashboard') ||
    location.startsWith('/architecture') ||
    location.startsWith('/docs');
  const [docsMounted, setDocsMounted] = useState(isDocs);

  // 文档站 iframe 首次访问才挂载，之后常驻于隐藏 Activity（仅清 Effects，不重载 iframe DOM）
  useEffect(() => {
    if (isDocs) {
      setDocsMounted(true);
    }
  }, [isDocs]);

  return (
    <div className="h-screen flex flex-col bg-background text-foreground selection:bg-primary/20">
      {/* App Header & Navigation */}
      <Header />
      <NavigationLogger />

      <main className="relative flex-1 min-h-0 w-full overflow-hidden bg-background">
        <Activity mode={isDashboard ? 'visible' : 'hidden'}>
          <ViewTransition default="none" enter={TAB_ENTER_CLASSES} exit={TAB_EXIT_CLASSES}>
            <div className="absolute inset-0 bg-background overflow-y-auto stable-scrollbar">
              <div className="max-w-7xl mx-auto p-6">
                <DashboardFeature />
              </div>
            </div>
          </ViewTransition>
        </Activity>

        <Activity mode={isArchitecture ? 'visible' : 'hidden'}>
          <ViewTransition default="none" enter={TAB_ENTER_CLASSES} exit={TAB_EXIT_CLASSES}>
            <div className="absolute inset-0 bg-background overflow-y-auto stable-scrollbar">
              <div className="max-w-7xl mx-auto p-6">
                <ArchitectureFeature />
              </div>
            </div>
          </ViewTransition>
        </Activity>

        {(docsMounted || isDocs) && (
          <Activity mode={isDocs ? 'visible' : 'hidden'}>
            <ViewTransition default="none" enter={TAB_ENTER_CLASSES} exit={TAB_EXIT_CLASSES}>
              <div className="absolute inset-0 bg-background">
                <DocsFeature />
              </div>
            </ViewTransition>
          </Activity>
        )}

        {/* 未知路径统一重定向到 /dashboard */}
        {!isKnownRoute && <Redirect to="/dashboard" replace />}
      </main>
    </div>
  );
};

export const App = memo(_App);
