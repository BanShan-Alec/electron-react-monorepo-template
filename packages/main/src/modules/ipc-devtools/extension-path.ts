import fs from 'node:fs';
import path from 'node:path';

/** DevTools 扩展产物的定位结果 */
export interface IpcDevtoolsPaths {
  /** 未打包扩展目录（含 manifest.json） */
  extensionPath: string;
  /** service worker preload 脚本（CommonJS） */
  swPreloadPath: string;
}

/** 覆盖扩展目录的环境变量：产物不在默认位置时用它指路 */
export const IPC_DEVTOOLS_EXT_ENV = 'IPC_DEVTOOLS_EXT';

/** 关闭面板的环境变量（仍然处于开发态时用） */
export const IPC_DEVTOOLS_DISABLED_ENV = 'IPC_DEVTOOLS';

/**
 * 候选扩展目录，按优先级排列。
 *
 * - `packages/ipc-devtools/dist`：仓库根就是 app.getAppPath() 的场景（electron-vite / vitest）
 * - `../ipc-devtools/dist`：app.getAppPath() 指向 `packages/main` 的场景
 * - `../../ipc-devtools/dist`：app.getAppPath() 指向 `packages/main/dist` 的场景
 */
export function extensionCandidates(
  appPath: string,
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const override = env[IPC_DEVTOOLS_EXT_ENV]?.trim();
  if (override) return [path.resolve(override)];

  return [
    path.join(appPath, 'packages', 'ipc-devtools', 'dist'),
    path.resolve(appPath, '..', 'ipc-devtools', 'dist'),
    path.resolve(appPath, '..', '..', 'ipc-devtools', 'dist'),
  ];
}

/**
 * 定位 DevTools 扩展产物；找不到（没构建过）时返回 null，调用方应静默降级。
 * 纯函数式：只读文件系统，不抛错。
 */
export function resolveExtensionPaths(
  appPath: string,
  env: NodeJS.ProcessEnv = process.env,
): IpcDevtoolsPaths | null {
  for (const dir of extensionCandidates(appPath, env)) {
    const manifest = path.join(dir, 'manifest.json');
    if (!fs.existsSync(manifest)) continue;

    const swPreloadPath = path.join(dir, 'sw-preload.cjs');
    if (!fs.existsSync(swPreloadPath)) continue;

    return { extensionPath: dir, swPreloadPath };
  }
  return null;
}
