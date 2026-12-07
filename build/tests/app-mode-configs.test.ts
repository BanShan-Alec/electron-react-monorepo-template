import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { loadAppModeConfigs } from '../lib/app-mode-configs';

/**
 * 用临时目录驱动模式表校验器：真实仓库根的 .env.production / .env.staging
 * 由构建期与 dev 链路直接消费，不需要也不应该在单测里改写。
 */
function withTempModeFiles(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-mode-configs-'));
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), content);
  }
  tempDirs.push(dir);
  return dir;
}

const tempDirs: string[] = [];

afterAll(() => {
  for (const dir of tempDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const VALID_PRODUCTION = [
  'EL_API_BASE_URL=https://api.example.com',
  'EL_SYSTEM_CODE=ELECTRON_APP',
  'EL_SENTRY_DSN=https://key@sentry.io/1',
  'EL_DISTRIBUTION_CHANNEL=latest',
].join('\n');

const VALID_STAGING = [
  '# 注释与空行应被忽略',
  '',
  'export EL_API_BASE_URL="https://staging-api.example.com"',
  "EL_SYSTEM_CODE='ELECTRON_APP'",
  'EL_SENTRY_DSN=https://key@sentry.io/1',
  'EL_DISTRIBUTION_CHANNEL=latest',
].join('\n');

describe('loadAppModeConfigs', () => {
  it('loads and maps both mode entries, tolerating comments, export prefix and quotes', () => {
    const configs = loadAppModeConfigs(
      withTempModeFiles({
        '.env.production': VALID_PRODUCTION,
        '.env.staging': VALID_STAGING,
      }),
    );

    expect(configs.production.apiBaseUrl).toBe('https://api.example.com');
    expect(configs.staging.apiBaseUrl).toBe('https://staging-api.example.com');
    expect(configs.staging.systemCode).toBe('ELECTRON_APP');
    expect(configs.staging.updaterChannel).toBe('latest');
  });

  it('fails the build when a mode file is missing', () => {
    const dir = withTempModeFiles({ '.env.production': VALID_PRODUCTION });

    expect(() => loadAppModeConfigs(dir)).toThrow('.env.staging 不存在');
  });

  it('fails the build when a required key is missing or empty', () => {
    const missing = VALID_PRODUCTION.replace('EL_SYSTEM_CODE=ELECTRON_APP', '');
    const empty = VALID_PRODUCTION.replace(
      'EL_DISTRIBUTION_CHANNEL=latest',
      'EL_DISTRIBUTION_CHANNEL=  ',
    );
    const dir = withTempModeFiles({
      '.env.production': missing,
      '.env.staging': empty,
    });

    expect(() => loadAppModeConfigs(dir)).toThrow(/缺少键 EL_SYSTEM_CODE/);
    expect(() => loadAppModeConfigs(dir)).toThrow(/EL_DISTRIBUTION_CHANNEL 为空值/);
  });

  it('fails the build on unregistered keys to prevent silent topology drift', () => {
    const extra = `${VALID_PRODUCTION}\nEL_UNKNOWN_FLAG=1`;
    const dir = withTempModeFiles({
      '.env.production': extra,
      '.env.staging': VALID_STAGING,
    });

    expect(() => loadAppModeConfigs(dir)).toThrow(/含未登记键 EL_UNKNOWN_FLAG/);
  });
});
