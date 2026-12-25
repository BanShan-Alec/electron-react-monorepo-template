import type { FirebaseApp } from 'firebase/app';

const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyDvKOI-go76qi1CJskSuprqVwZiO04YMeM',
  authDomain: 'electron-react-template.firebaseapp.com',
  projectId: 'electron-react-template',
  storageBucket: 'electron-react-template.firebasestorage.app',
  messagingSenderId: '418783706967',
  appId: '1:418783706967:web:7fc5c669ee18dc2c7bc812',
  measurementId: 'G-T3Q4TMCN6C',
} as const;

let initialized = false;

/**
 * 懒加载初始化 Firebase Analytics 与 Performance Monitoring（Web Vitals）。
 * 仅在浏览器生产构建中执行，并用 isSupported() / try-catch 兜底隐私模式与受限浏览器。
 */
export async function initFirebaseTelemetry(): Promise<void> {
  if (!import.meta.env.PROD || initialized || typeof window === 'undefined') return;
  initialized = true;

  const { initializeApp } = await import('firebase/app');
  const app: FirebaseApp = initializeApp(FIREBASE_CONFIG);

  const [analyticsMod, perfMod] = await Promise.all([
    import('firebase/analytics'),
    import('firebase/performance'),
  ]);

  const analyticsSupported = await analyticsMod.isSupported().catch(() => false);
  if (analyticsSupported) {
    analyticsMod.getAnalytics(app);
  }

  try {
    if ('performance' in window) {
      perfMod.getPerformance(app);
    }
  } catch {
    // 隐私模式或受限环境可能禁用了 Performance Monitoring 所需的存储 API
  }
}
