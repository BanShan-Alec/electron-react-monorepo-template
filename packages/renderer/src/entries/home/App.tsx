import { Activity, memo, useEffect, useState } from 'react';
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

/**
 * 应用主界面内容编排（传统 Switch/Route 声明式切换）。
 * 壳层 Provider 已由 AppProviders 与 Router 统包。
 */
const _App = () => {
  const [location] = useLocation();
  const activeTab = resolveHeaderTab(location);
  const isDashboard = activeTab === '/dashboard';
  const isArchitecture = location.startsWith('/architecture');
  const isDocs = activeTab === '/docs';
  const isKnownRoute = isDashboard || isArchitecture || isDocs;
  const [docsMounted, setDocsMounted] = useState(isDocs);

  // 文档站首次访问才挂载，之后保持挂载（keep-alive），切走只隐藏不卸载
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

      {/* Main Content Area */}
      {/* 滚动容器必须是全宽 wrapper：max-w/mx-auto 一旦挂到滚动容器上，宽窗口下滚动条会随内容区一起被居中推离窗口右缘 */}
      <main className="relative flex-1 min-h-0 w-full overflow-hidden">
        {/* 看板单独常驻：Activity 隐藏只设 display:none 并暂停 Effects（含 1s 轮询），切回不重挂载 9 张卡片 */}
        <Activity mode={isDashboard ? 'visible' : 'hidden'}>
          <div className="tab-panel-enter absolute inset-0 overflow-y-auto stable-scrollbar">
            <div className="max-w-7xl mx-auto p-6">
              <DashboardFeature />
            </div>
          </div>
        </Activity>

        {/* 其余页面按路由挂载，卸载干净不驻留后台 */}
        {isArchitecture && (
          <div className="tab-panel-enter absolute inset-0 overflow-y-auto stable-scrollbar">
            <div className="max-w-7xl mx-auto p-6">
              <ArchitectureFeature />
            </div>
          </div>
        )}

        {/* 未知路径统一重定向到 /dashboard */}
        {!isKnownRoute && <Redirect to="/dashboard" replace />}

        {/* 文档站 iframe 全出血铺满 header 以下区域；隐藏时用 visibility 保住内部滚动位置 */}
        {docsMounted && (
          <div
            aria-hidden={!isDocs}
            className={
              isDocs ? 'absolute inset-0' : 'absolute inset-0 invisible pointer-events-none'
            }
          >
            <DocsFeature />
          </div>
        )}
      </main>
    </div>
  );
};

export const App = memo(_App);
