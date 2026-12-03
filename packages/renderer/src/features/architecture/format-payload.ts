/**
 * 把 IPC 返回体渲染成结果区可直接展示的等宽文本（架构演示展示的是渲染端解包后的 data）。
 * 纯函数：无 React / i18n / 主进程依赖，便于单测；架构演示与将来的 IPC 调试面板可共用。
 */
export function formatPayload(payload: unknown): string {
  try {
    return JSON.stringify(payload, null, 2) ?? String(payload);
  } catch {
    // 环形引用、BigInt 等不可序列化的返回体降级为 String，避免结果区整块渲染失败
    return String(payload);
  }
}
