import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  extensionCandidates,
  IPC_DEVTOOLS_EXT_ENV,
  resolveExtensionPaths,
} from '@app/main/modules/ipc-devtools/extension-path';
import { afterEach, describe, expect, it } from 'vitest';

const tempDirs: string[] = [];

function makeExtensionDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ipc-devtools-'));
  tempDirs.push(dir);
  fs.writeFileSync(path.join(dir, 'manifest.json'), '{}');
  fs.writeFileSync(path.join(dir, 'extension-bridge.cjs'), '');
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('extensionCandidates', () => {
  it('默认按 app.getAppPath() 的三种形态依次推导', () => {
    const candidates = extensionCandidates('/repo/packages/main', {});

    expect(candidates).toEqual([
      path.join('/repo/packages/main', 'packages', 'ipc-devtools', 'dist'),
      path.resolve('/repo/packages/main', '..', 'ipc-devtools', 'dist'),
      path.resolve('/repo/packages/main', '..', '..', 'ipc-devtools', 'dist'),
    ]);
  });

  it('环境变量覆盖时只返回覆盖路径', () => {
    const candidates = extensionCandidates('/repo', { [IPC_DEVTOOLS_EXT_ENV]: '  /custom/ext  ' });

    expect(candidates).toEqual([path.resolve('/custom/ext')]);
  });

  it('传入 resourcesPath 时把打包态落点排在最前', () => {
    const candidates = extensionCandidates('/app/resources/app.asar', {}, '/app/resources');

    expect(candidates[0]).toBe(path.join('/app/resources', 'ipc-devtools'));
    expect(candidates).toHaveLength(4);
  });
});

describe('resolveExtensionPaths', () => {
  it('找不到产物时返回 null（调用方静默降级）', () => {
    expect(resolveExtensionPaths('/nowhere', {})).toBeNull();
  });

  it('manifest 与 extension-bridge.cjs 都在时才返回路径', () => {
    const dir = makeExtensionDir();
    fs.rmSync(path.join(dir, 'extension-bridge.cjs'));

    expect(resolveExtensionPaths('/nowhere', { [IPC_DEVTOOLS_EXT_ENV]: dir })).toBeNull();
  });

  it('命中覆盖目录时返回扩展目录与 preload 路径', () => {
    const dir = makeExtensionDir();

    const resolved = resolveExtensionPaths('/nowhere', { [IPC_DEVTOOLS_EXT_ENV]: dir });

    expect(resolved).toEqual({
      extensionPath: dir,
      extensionBridgePath: path.join(dir, 'extension-bridge.cjs'),
    });
  });

  it('未覆盖时从候选列表里命中 app.getAppPath() 下的产物', () => {
    const appPath = fs.mkdtempSync(path.join(os.tmpdir(), 'ipc-devtools-app-'));
    tempDirs.push(appPath);
    const dist = path.join(appPath, 'packages', 'ipc-devtools', 'dist');
    fs.mkdirSync(dist, { recursive: true });
    fs.writeFileSync(path.join(dist, 'manifest.json'), '{}');
    fs.writeFileSync(path.join(dist, 'extension-bridge.cjs'), '');

    expect(resolveExtensionPaths(appPath, {})).toEqual({
      extensionPath: dist,
      extensionBridgePath: path.join(dist, 'extension-bridge.cjs'),
    });
  });

  it('打包态从 resources/ipc-devtools 命中（app.asar 旁的真实目录）', () => {
    const resourcesPath = fs.mkdtempSync(path.join(os.tmpdir(), 'ipc-devtools-res-'));
    tempDirs.push(resourcesPath);
    const dist = path.join(resourcesPath, 'ipc-devtools');
    fs.mkdirSync(dist, { recursive: true });
    fs.writeFileSync(path.join(dist, 'manifest.json'), '{}');
    fs.writeFileSync(path.join(dist, 'extension-bridge.cjs'), '');

    expect(resolveExtensionPaths('/nowhere/app.asar', {}, resourcesPath)).toEqual({
      extensionPath: dist,
      extensionBridgePath: path.join(dist, 'extension-bridge.cjs'),
    });
  });
});
