import fs from 'node:fs';
import path from 'node:path';
import {
  IPC_DEVTOOLS_BRIDGE_FILE,
  IPC_DEVTOOLS_MANIFEST_FILE,
} from '@app/shared/constants/ipc-devtools';

/** DevTools 扩展产物的定位结果 */
export interface IpcDevtoolsPaths {
  /** 未打包扩展目录（含 manifest.json） */
  extensionPath: string;
  /** 扩展桥脚本（CommonJS，注册到扩展 service worker 的 preload） */
  extensionBridgePath: string;
}

/** 覆盖扩展目录的环境变量：产物不在默认位置时用它指路 */
export const IPC_DEVTOOLS_EXT_ENV = 'IPC_DEVTOOLS_EXT';

/**
 * 面板启停开关的环境变量
 *
 * - `IPC_DEVTOOLS=0`：关闭（任何形态）
 * - `IPC_DEVTOOLS=1`：强制开启（含自动化测试环境，那里默认关闭）
 */
export const IPC_DEVTOOLS_ENV = 'IPC_DEVTOOLS';

/** 打包态扩展目录在 resources/ 下的固定落点（electron-builder `extraResources` → `to: 'ipc-devtools'`） */
export const IPC_DEVTOOLS_RESOURCES_DIR = 'ipc-devtools';

/**
 * 候选扩展目录，按优先级排列。
 *
 * - `<resources>/ipc-devtools`：打包态产物落点（由 `resourcesPath` 传入，dev 下不参与）
 * - `packages/ipc-devtools/dist`：仓库根就是 app.getAppPath() 的场景（electron-vite / vitest）
 * - `../ipc-devtools/dist`：app.getAppPath() 指向 `packages/main` 的场景
 * - `../../ipc-devtools/dist`：app.getAppPath() 指向 `packages/main/dist` 的场景
 */
export function extensionCandidates(
  appPath: string,
  env: NodeJS.ProcessEnv = process.env,
  resourcesPath?: string,
): string[] {
  const override = env[IPC_DEVTOOLS_EXT_ENV]?.trim();
  if (override) return [path.resolve(override)];

  const candidates = [
    path.join(appPath, 'packages', 'ipc-devtools', 'dist'),
    path.resolve(appPath, '..', 'ipc-devtools', 'dist'),
    path.resolve(appPath, '..', '..', 'ipc-devtools', 'dist'),
  ];
  if (resourcesPath) {
    candidates.unshift(path.join(resourcesPath, IPC_DEVTOOLS_RESOURCES_DIR));
  }
  return candidates;
}

/**
 * 定位 DevTools 扩展产物；找不到（没构建过 / 打包产物未带上）时返回 null，调用方应静默降级。
 * 纯函数式：只读文件系统，不抛错。
 */
export function resolveExtensionPaths(
  appPath: string,
  env: NodeJS.ProcessEnv = process.env,
  resourcesPath?: string,
): IpcDevtoolsPaths | null {
  for (const dir of extensionCandidates(appPath, env, resourcesPath)) {
    const manifest = path.join(dir, IPC_DEVTOOLS_MANIFEST_FILE);
    if (!fs.existsSync(manifest)) continue;

    const extensionBridgePath = path.join(dir, IPC_DEVTOOLS_BRIDGE_FILE);
    if (!fs.existsSync(extensionBridgePath)) continue;

    return { extensionPath: dir, extensionBridgePath };
  }
  return null;
}
