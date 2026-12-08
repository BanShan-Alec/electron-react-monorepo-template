/**
 * 复制到剪贴板：优先 Clipboard API，失败退回 execCommand。
 *
 * 面板是 DevTools 里的 iframe，焦点偶尔不在文档上，Clipboard API 会抛 NotAllowedError；
 * 退回方案用只读 textarea 选中后 execCommand，两条路都失败才返回 false。
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* 落到 execCommand */
  }

  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.readOnly = true;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}
