/**
 * DevTools 入口页：只负责注册「IPC」面板。
 *
 * 面板本体在 panel.html（React），数据链路见 src/background.ts。
 */
chrome.devtools.panels.create('IPC', '', 'panel.html', () => {
  // 面板创建完成；无需在此处做额外处理
});
