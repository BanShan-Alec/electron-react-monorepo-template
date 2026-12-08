/**
 * 面板偏好持久化（localStorage，按扩展 origin 存）。
 *
 * 只存「重开 DevTools 后仍然想要」的状态：排除通道、载荷可见性开关、详情面板几何。
 * 载荷本身永远不落盘——这里存的只有布尔 / 数字 / 短字符串。
 */
const PREFIX = 'ipc-devtools:';

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function read(key: string): string | null {
  try {
    return storage()?.getItem(`${PREFIX}${key}`) ?? null;
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    storage()?.setItem(`${PREFIX}${key}`, value);
  } catch {
    /* 配额或隐私模式下写不进去：偏好退化为仅本次会话有效 */
  }
}

export function loadFlag(key: string, fallback: boolean): boolean {
  const raw = read(key);
  if (raw === null) return fallback;
  return raw === 'true';
}

export function saveFlag(key: string, value: boolean): void {
  write(key, String(value));
}

export function loadString(key: string, fallback: string): string {
  return read(key) ?? fallback;
}

export function saveString(key: string, value: string): void {
  write(key, value);
}

export function loadNumber(key: string, fallback: number): number {
  const raw = read(key);
  if (raw === null) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function saveNumber(key: string, value: number): void {
  write(key, String(value));
}

export function loadStringList(key: string): string[] {
  const raw = read(key);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string' && item.length > 0);
  } catch {
    return [];
  }
}

export function saveStringList(key: string, value: readonly string[]): void {
  write(key, JSON.stringify(value));
}
