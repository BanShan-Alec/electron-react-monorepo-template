import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/styles/index.css';
import { Router } from 'wouter';
import { CloseBehaviorDialog } from '@/components/close-behavior/CloseBehaviorDialog';
import { AppProviders } from '@/components/layout/AppProviders';
import { StartupReadyNotifier } from '@/components/startup/StartupReadyNotifier';
import { useTransitionHashLocation } from '@/hooks/useTransitionHashLocation';
import { initSentry } from '@/lib/sentry';
import { activateStartupLocale } from '@/lib/startup-locale';
import { restoreLastActiveTabHash } from '@/lib/tab-preference';
import { useAppStore } from '@/stores/useAppStore';
import { applyColorScheme } from '@/styles/design-tokens';
import { App } from './App.tsx';

initSentry();
// 生命周期叙事：每次文档加载即落盘（preload 先于页面脚本执行，logger 全局已就绪）
logger.info('Document started', { entry: 'home' });

// 幂等 re-assert data-theme 并挂 cssVar 作用域类（首帧已由主进程经 URL query 显式预置；css-var-app 必须早于 React 挂载）
applyColorScheme(useAppStore.getState().resolvedTheme);
restoreLastActiveTabHash();

const hashHrefs = (href: string) => `#${href}`;

async function bootstrap(): Promise<void> {
  // 语言包先于 React 挂载激活：首帧即为目标语言，不闪 Source-as-Key 中文源文案
  await activateStartupLocale();

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <AppProviders>
        <Router hook={useTransitionHashLocation} hrefs={hashHrefs}>
          <StartupReadyNotifier />
          <CloseBehaviorDialog />
          <App />
        </Router>
      </AppProviders>
    </StrictMode>,
  );
}

void bootstrap();
