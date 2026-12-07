import { applyModeConfig, getRuntimeEnvSnapshot, resolveAppMode } from '@app/main/env';
import type { AppMode, AppModeConfig } from '@app/shared/types/env';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  app: {
    isPackaged: false,
    isReady: vi.fn(() => true),
    getVersion: vi.fn(() => '1.14.0'),
    getName: vi.fn(() => 'Electron React Template'),
  },
}));

/** 模拟 vite define 内联的模式表（真实数据源见根 .env.production / .env.staging） */
const MOCK_CONFIGS: Record<AppMode, AppModeConfig> = {
  production: {
    apiBaseUrl: 'https://api.example.com',
    systemCode: 'ELECTRON_APP',
    sentryDsn: 'https://sentry.example.com/1',
    updaterChannel: 'latest',
  },
  staging: {
    apiBaseUrl: 'https://staging-api.example.com',
    systemCode: 'ELECTRON_APP',
    sentryDsn: 'https://sentry.example.com/1',
    updaterChannel: 'latest',
  },
};

/** 投影键全集（与 packages/main/src/env.ts 的 MODE_ENV_PROJECTION 对齐） */
const PROJECTED_KEYS = [
  'EL_API_BASE_URL',
  'EL_SYSTEM_CODE',
  'EL_SENTRY_DSN',
  'EL_DISTRIBUTION_CHANNEL',
] as const;

describe('runtime app mode resolution and projection', () => {
  const savedEnv: Partial<Record<string, string | undefined>> = {};

  beforeEach(() => {
    for (const key of [...PROJECTED_KEYS, 'EL_APP_MODE']) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of [...PROJECTED_KEYS, 'EL_APP_MODE']) {
      const prev = savedEnv[key];
      if (prev === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = prev;
      }
    }
    vi.restoreAllMocks();
  });

  it('resolves undefined or empty EL_APP_MODE to production', () => {
    expect(resolveAppMode()).toBe('production');
    process.env.EL_APP_MODE = '  ';
    expect(resolveAppMode()).toBe('production');
  });

  it('resolves a valid EL_APP_MODE value', () => {
    process.env.EL_APP_MODE = 'staging';
    expect(resolveAppMode()).toBe('staging');
  });

  it('warns and falls back to production on invalid EL_APP_MODE', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    process.env.EL_APP_MODE = 'qa';

    expect(resolveAppMode()).toBe('production');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Unknown EL_APP_MODE "qa"'));
  });

  it('projects the selected mode config into undefined EL_* slots', () => {
    process.env.EL_APP_MODE = 'staging';
    // mode 参数显式传入：模块级 currentAppMode 在 import 期已求值，无法随 env 变化
    applyModeConfig(MOCK_CONFIGS, 'staging');

    expect(process.env.EL_API_BASE_URL).toBe('https://staging-api.example.com');
    expect(process.env.EL_SYSTEM_CODE).toBe('ELECTRON_APP');
    expect(process.env.EL_SENTRY_DSN).toBe('https://sentry.example.com/1');
    expect(process.env.EL_DISTRIBUTION_CHANNEL).toBe('latest');
  });

  it('does not overwrite existing external process.env values including empty string', () => {
    process.env.EL_API_BASE_URL = 'https://custom.example.com';
    process.env.EL_SENTRY_DSN = '';

    applyModeConfig(MOCK_CONFIGS, 'production');

    expect(process.env.EL_API_BASE_URL).toBe('https://custom.example.com');
    expect(process.env.EL_SENTRY_DSN).toBe('');
    expect(process.env.EL_SYSTEM_CODE).toBe('ELECTRON_APP');
  });

  it('is a no-op when no mode configs are inlined (vitest / bare node)', () => {
    applyModeConfig(undefined, 'production');

    expect(process.env.EL_API_BASE_URL).toBeUndefined();
    expect(process.env.EL_SYSTEM_CODE).toBeUndefined();
  });

  it('exposes appMode in the runtime env snapshot and normalizes empty strings to undefined', () => {
    process.env.EL_API_BASE_URL = 'https://custom.example.com';
    process.env.EL_SYSTEM_CODE = '';
    process.env.EL_DISTRIBUTION_CHANNEL = 'canary';

    const snapshot = getRuntimeEnvSnapshot();

    // vitest 进程未设 EL_APP_MODE：appMode 与模块级 currentAppMode 一致回退 production
    expect(snapshot.appMode).toBe('production');
    expect(snapshot.apiBaseUrl).toBe('https://custom.example.com');
    expect(snapshot.systemCode).toBeUndefined();
    expect(snapshot.channel).toBe('canary');
    expect(snapshot.sentryDsn).toBeUndefined();
  });
});
