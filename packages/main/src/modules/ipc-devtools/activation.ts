import { IPC_DEVTOOLS_ENV } from './extension-path';

/** 开关取值显式开/关；未设置或非法值一律视为「未表态」 */
export function parseIpcDevtoolsSwitch(env: NodeJS.ProcessEnv): boolean | undefined {
  const raw = env[IPC_DEVTOOLS_ENV]?.trim().toLowerCase();
  if (!raw) return undefined;
  if (raw === '1' || raw === 'true' || raw === 'on' || raw === 'yes') return true;
  if (raw === '0' || raw === 'false' || raw === 'off' || raw === 'no') return false;
  return undefined;
}

/** 启用判定结果的原因码（用于日志，避免调用方自行拼接口径） */
export type IpcDevtoolsActivationReason = 'default-on' | 'env-on' | 'env-off' | 'test-default-off';

export interface IpcDevtoolsActivation {
  enabled: boolean;
  reason: IpcDevtoolsActivationReason;
}

export interface IpcDevtoolsActivationInput {
  /** 是否处于自动化测试环境（默认取 env 模块的 isTest） */
  isTest: boolean;
  env: NodeJS.ProcessEnv;
}

/**
 * 是否启用 IPC 调试面板。
 *
 * - dev 与打包态：**默认启用**（扩展随包分发在 `resources/ipc-devtools`）
 * - 自动化测试（E2E / Vitest）：默认关闭，避免无谓的扩展加载拖慢并干扰用例
 * - `IPC_DEVTOOLS=0` / `=1` 显式覆盖一切，含测试环境
 */
export function resolveIpcDevtoolsActivation(
  input: IpcDevtoolsActivationInput,
): IpcDevtoolsActivation {
  const flag = parseIpcDevtoolsSwitch(input.env);
  if (flag === false) return { enabled: false, reason: 'env-off' };
  if (flag === true) return { enabled: true, reason: 'env-on' };
  if (input.isTest) return { enabled: false, reason: 'test-default-off' };
  return { enabled: true, reason: 'default-on' };
}
