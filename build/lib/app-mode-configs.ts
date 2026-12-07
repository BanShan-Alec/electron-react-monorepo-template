import fs from 'node:fs';
import path from 'node:path';
import { APP_MODES, type AppMode } from '../../packages/shared/src/constants/env';
import type { AppModeConfig } from '../../packages/shared/src/types/env';
import { findRepoRoot } from './repo-paths';

/**
 * 运行模式表（app mode configs）单一事实源读取器。
 *
 * 数据源为仓库根 `.env.production` / `.env.staging`（入库的拓扑默认值）：
 * - 仅用极简解析器「只解析、不灌 process.env」——模式表是编译期数据，
 *   绝不能把 staging 值写进构建机环境（否则会以外部注入身份压过运行期模式切换）；
 * - 构建期强校验：缺文件 / 键集不一致（缺失、多余或跨模式漂移）/ 必填空值
 *   任一命中即抛错终止构建——这是模式表相对「运行时读文件」的核心安全性质；
 * - 校验通过后导出 `APP_MODE_CONFIGS`，由 packages/main/vite.config.ts 经
 *   `define: __APP_MODE_CONFIGS__` 全量内联进主进程 bundle（一份产物拨模式）。
 *
 * 注意：文件名 `.env.production` 会被 Vite loadEnv 按 MODE=production 自动合并进
 * process.env（build/lib/env.ts 的既有行为），这对构建脚本无害；`.env.staging`
 * 永远不会被任何 loadEnv 路径自动加载，只能经本模块显式解析。
 */

/** 模式表文件键（EL_ 前缀防 OS 冲突；投影时一一对应 AppModeConfig 字段） */
const MODE_FILE_KEYS = {
  apiBaseUrl: 'EL_API_BASE_URL',
  systemCode: 'EL_SYSTEM_CODE',
  sentryDsn: 'EL_SENTRY_DSN',
  updaterChannel: 'EL_DISTRIBUTION_CHANNEL',
} as const satisfies Record<keyof AppModeConfig, string>;

const EXPECTED_KEYS = Object.values(MODE_FILE_KEYS);

/**
 * 极简 KEY=VALUE 解析（仅服务手写维护的模式表文件）。
 * 支持：注释行（#）、空行、`export ` 前缀、成对单/双引号；不支持展开与多行值。
 */
function parseModeFile(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const normalized = line.startsWith('export ') ? line.slice('export '.length) : line;
    const eqIndex = normalized.indexOf('=');
    if (eqIndex === -1) continue;
    const key = normalized.slice(0, eqIndex).trim();
    let value = normalized.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }
  return result;
}

/** 校验单个模式的解析结果：键集精确匹配 + 必填值非空 */
function validateModeEntry(mode: AppMode, values: Record<string, string>): string[] {
  const problems: string[] = [];
  const actualKeys = Object.keys(values).sort();
  const expected = [...EXPECTED_KEYS].sort();

  const missing = expected.filter((key) => !(key in values));
  const extra = actualKeys.filter((key) => !(EXPECTED_KEYS as readonly string[]).includes(key));
  for (const key of missing) problems.push(`.env.${mode} 缺少键 ${key}`);
  for (const key of extra)
    problems.push(`.env.${mode} 含未登记键 ${key}（模式表仅允许 ${EXPECTED_KEYS.join(' / ')}）`);
  for (const key of EXPECTED_KEYS) {
    if (key in values && !values[key].trim()) problems.push(`.env.${mode} 的 ${key} 为空值`);
  }
  return problems;
}

/** 读取并校验全部模式表，返回供 define 内联的完整映射 */
export function loadAppModeConfigs(
  rootDir = findRepoRoot(import.meta.dirname),
): Record<AppMode, AppModeConfig> {
  const problems: string[] = [];
  const configs = {} as Record<AppMode, AppModeConfig>;

  for (const mode of APP_MODES) {
    const filePath = path.join(rootDir, `.env.${mode}`);
    if (!fs.existsSync(filePath)) {
      problems.push(`.env.${mode} 不存在（模式表文件必须入库并成对维护）`);
      continue;
    }
    const values = parseModeFile(fs.readFileSync(filePath, 'utf8'));
    problems.push(...validateModeEntry(mode, values));
    configs[mode] = {
      apiBaseUrl: values[MODE_FILE_KEYS.apiBaseUrl] ?? '',
      systemCode: values[MODE_FILE_KEYS.systemCode] ?? '',
      sentryDsn: values[MODE_FILE_KEYS.sentryDsn] ?? '',
      updaterChannel: values[MODE_FILE_KEYS.updaterChannel] ?? '',
    };
  }

  if (problems.length > 0) {
    throw new Error(`[app-mode-configs] 模式表校验失败：\n  - ${problems.join('\n  - ')}`);
  }

  return configs;
}

/** 全量模式表（构建期求值一次；缺字段 / 拓扑漂移在此时即构建失败） */
export const APP_MODE_CONFIGS: Record<AppMode, AppModeConfig> = loadAppModeConfigs();
