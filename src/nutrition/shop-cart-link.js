import { isNativeApp } from '../native-bridge.js';

// В браузере резервируем вкладку в жесте. WebView сохраняет прежний путь ссылки
// target=_blank: системное открытие приложения магазина относится к этапу 5.6.
export function prepareCartWindow({ native = isNativeApp(), browser = window } = {}) {
  const tab = native ? null : browser.open('about:blank', '_blank');
  if (tab) tab.opener = null;
  return {
    open(url) {
      if (native) {
        const link = browser.document.createElement('a');
        link.href = url; link.target = '_blank'; link.rel = 'noopener noreferrer';
        link.click();
      } else {
        if (!tab) throw new Error('Разрешите открытие новой вкладки и повторите.');
        tab.location.replace(url);
      }
    },
    close() { tab?.close(); },
  };
}
