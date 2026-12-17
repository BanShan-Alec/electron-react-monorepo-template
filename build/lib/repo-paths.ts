import fs from 'node:fs';
import path from 'node:path';

/**
 * 仓库物理路径解析（构建期基础设施单一事实源）
 *
 * 所有脚本与 Vite 配置统一从这里取根目录，禁止用 process.cwd() 推导
 * （桌面快捷方式/CI 工作目录偏移会让相对路径失效，见 AGENTS.md 全局红线 3）。
 */

/**
 * 本文件所在目录（ESM 与 CJS 语义加载器双兼容）
 *
 * 优先 `import.meta.dirname`（Node ESM、Vite 配置打包、jiti、tsx、vitest 均提供）；
 * 降级到 `__dirname`（esbuild 式 CJS 输出会把 `import.meta` 换成空对象，取不到 dirname）。
 *
 * 边界：转译后仍保留 `import.meta` 语法的 CJS 加载器（如 Playwright 的 `.ts` 配置转译）
 * 会直接语法报错，本模块无法在那种上下文里使用——那里的配置应改用相对路径或 `__dirname`。
 */
function resolveModuleDir(): string {
  const metaDir: string | undefined = import.meta.dirname;
  if (metaDir) {
    return metaDir;
  }
  if (typeof __dirname === 'string') {
    return __dirname;
  }
  throw new Error('[repo-paths] 当前加载器未提供 import.meta.dirname 或 __dirname，无法锚定仓库根');
}

/**
 * 仓库根目录：由本文件物理位置锚定（`build/lib/` 上溯两级）。
 *
 * 不依赖调用方目录深度，也不需要调用方传自己的目录；模块加载即校验锚点，
 * 文件被挪到别的层级会立刻失败，而不是静默算错根目录。
 */
export const REPO_ROOT = path.resolve(resolveModuleDir(), '../..');

if (
  !fs.existsSync(path.join(REPO_ROOT, 'package.json')) ||
  !fs.existsSync(path.join(REPO_ROOT, 'pnpm-workspace.yaml'))
) {
  throw new Error(
    `[repo-paths] ${REPO_ROOT} 不是仓库根（缺少 package.json 或 pnpm-workspace.yaml）`,
  );
}

/** 打包产物目录：固定 <root>/dist（不支持环境变量覆盖） */
export function getDistDir(rootDir: string): string {
  return path.join(rootDir, 'dist');
}
