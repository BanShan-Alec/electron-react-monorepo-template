import {
  parseIpcDevtoolsSwitch,
  resolveIpcDevtoolsActivation,
} from '@app/main/modules/ipc-devtools/activation';
import { IPC_DEVTOOLS_ENV } from '@app/main/modules/ipc-devtools/extension-path';
import { describe, expect, it } from 'vitest';

describe('parseIpcDevtoolsSwitch', () => {
  it('未设置或空白视为未表态', () => {
    expect(parseIpcDevtoolsSwitch({})).toBeUndefined();
    expect(parseIpcDevtoolsSwitch({ [IPC_DEVTOOLS_ENV]: '   ' })).toBeUndefined();
  });

  it('真值写法归一为 true（大小写与首尾空格不敏感）', () => {
    for (const value of ['1', 'true', 'ON', ' yes ']) {
      expect(parseIpcDevtoolsSwitch({ [IPC_DEVTOOLS_ENV]: value })).toBe(true);
    }
  });

  it('假值写法归一为 false', () => {
    for (const value of ['0', 'FALSE', 'off', 'no']) {
      expect(parseIpcDevtoolsSwitch({ [IPC_DEVTOOLS_ENV]: value })).toBe(false);
    }
  });

  it('非法值按未设置处理，避免拼错开关静默改变启用语义', () => {
    expect(parseIpcDevtoolsSwitch({ [IPC_DEVTOOLS_ENV]: 'maybe' })).toBeUndefined();
  });
});

describe('resolveIpcDevtoolsActivation', () => {
  it('dev 与打包态默认启用（不再要求显式开关）', () => {
    expect(resolveIpcDevtoolsActivation({ isTest: false, env: {} })).toEqual({
      enabled: true,
      reason: 'default-on',
    });
  });

  it('显式关闭优先于默认启用', () => {
    expect(
      resolveIpcDevtoolsActivation({ isTest: false, env: { [IPC_DEVTOOLS_ENV]: '0' } }),
    ).toEqual({ enabled: false, reason: 'env-off' });
  });

  it('自动化测试环境默认关闭，避免扩展加载干扰用例', () => {
    expect(resolveIpcDevtoolsActivation({ isTest: true, env: {} })).toEqual({
      enabled: false,
      reason: 'test-default-off',
    });
  });

  it('测试环境仍可显式开启', () => {
    expect(
      resolveIpcDevtoolsActivation({ isTest: true, env: { [IPC_DEVTOOLS_ENV]: '1' } }),
    ).toEqual({ enabled: true, reason: 'env-on' });
  });

  it('非法开关值不改变默认启用语义', () => {
    expect(
      resolveIpcDevtoolsActivation({ isTest: false, env: { [IPC_DEVTOOLS_ENV]: 'maybe' } }).enabled,
    ).toBe(true);
  });
});
