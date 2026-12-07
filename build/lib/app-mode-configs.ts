import fs from 'node:fs';
import path from 'node:path';
import {
  APP_MODE_ENV_KEYS,
  APP_MODES,
  type AppMode,
} from '../../packages/shared/src/constants/env';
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
 * - 校验通过后经 getAppModeConfigs() 暴露，由 packages/main/vite.config.ts 经
 *   `define: __APP_MODE_CONFIGS__` 全量内联进主进程 bundle（一份产物拨模式）。
 *
 * 注意：文件名 `.env.production` 会被 Vite loadEnv 按 MODE=production 自动合并进
 * process.env（build/lib/env.ts 的既有行为），这对构建脚本无害；`.env.staging`
 * 永远不会被任何 loadEnv 路径自动加载，只能经本模块显式解析。
 */

/** 期望键全集与派生常量（模块级求值一次，避免校验循环内重复排序/拼接） */
const EXPECTED_KEYS = Object.values(APP_MODE_ENV_KEYS);
const SORTED_EXPECTED_KEYS = [...EXPECTED_KEYS].sort();
const EXPECTED_KEY_LIST = EXPECTED_KEYS.join(' / ');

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
    // 重复键：显式报错而非静默覆盖，避免构建期抓错能力被隐藏
    if (key in result && result[key] !== value) {
      throw new Error(`[app-mode-configs] 模式表键 ${key} 重复声明且值不同`);
    }
    result[key] = value;
  }
  return result;
}

/** 校验单个模式的解析结果：键集精确匹配 + 必填值非空 */
function validateModeEntry(mode: AppMode, values: Record<string, string>): string[] {
  const problems: string[] = [];
  const actualKeys = Object.keys(values).sort();

  const missing = SORTED_EXPECTED_KEYS.filter((key) => !(key in values));
  const extra = actualKeys.filter((key) => !(EXPECTED_KEYS as readonly string[]).includes(key));
  for (const key of missing) problems.push(`.env.${mode} 缺少键 ${key}`);
  for (const key of extra)
    problems.push(`.env.${mode} 含未登记键 ${key}（模式表仅允许 ${EXPECTED_KEY_LIST}）`);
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
    // 单次 readFileSync 触发 ENOENT 即缺文件：避免 existsSync+read 双 stat 的 TOCTOU 窗口
    let content: string;
    try {
      content = fs.readFileSync(filePath, 'utf8');
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      problems.push(
        code === 'ENOENT'
          ? `.env.${mode} 不存在（模式表文件必须入库并成对维护）`
          : `.env.${mode} 读取失败（${code ?? 'unknown'}）：${(err as Error).message}`,
      );
      continue;
    }
    const values = parseModeFile(content);
    problems.push(...validateModeEntry(mode, values));
    configs[mode] = {
      apiBaseUrl: values[APP_MODE_ENV_KEYS.apiBaseUrl] ?? '',
      systemCode: values[APP_MODE_ENV_KEYS.systemCode] ?? '',
      sentryDsn: values[APP_MODE_ENV_KEYS.sentryDsn] ?? '',
      updaterChannel: values[APP_MODE_ENV_KEYS.updaterChannel] ?? '',
    };
  }

  if (problems.length > 0) {
    throw new Error(`[app-mode-configs] 模式表校验失败：\n  - ${problems.join('\n  - ')}`);
  }

  return configs;
}

const configCache = new Map<string, Record<AppMode, AppModeConfig>>();

/**
 * 全量模式表（懒加载并记忆：首次调用时才读取校验真实仓库文件）。
 *
 * 懒加载使单测可以只导入校验函数（loadAppModeConfigs）而不触发对真实
 * 仓库根模式表的 import 副作用；构建链路首次调用时缺文件 / 拓扑漂移
 * 依然直接抛错终止构建。
 */
export function getAppModeConfigs(
  rootDir = findRepoRoot(import.meta.dirname),
): Record<AppMode, AppModeConfig> {
  const cached = configCache.get(rootDir);
  if (cached) return cached;
  const loaded = loadAppModeConfigs(rootDir);
  configCache.set(rootDir, loaded);
  return loaded;
}
