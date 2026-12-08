import { isNativeApp, plugin } from '../native-bridge.js';

export function cartUrl(raw) {
  const url = new URL(raw);
  if (url.protocol !== 'https:' || url.host !== 'vkusvill.ru' || url.username || url.password || url.pathname !== '/mobile' || !url.searchParams.has('basket') || !url.searchParams.get('share')) throw new Error('Не удалось получить ссылку корзины. Повторите.');
  return url.href;
}

export async function openShopLink(url, mode = 'app', { native = isNativeApp(), bridge = plugin('AppReview'), browser = window } = {}) {
  url = cartUrl(url);
  if (native) {
    if (!bridge?.openShop) throw new Error('Обновите Fit Track или скопируйте ссылку корзины.');
    const result = await bridge.openShop({ url, mode });
    if (!result?.opened) throw new Error('Не удалось открыть ВкусВилл. Выберите другой способ.');
  } else {
    if (mode === 'app') throw new Error('Открытие приложения доступно в установленном Fit Track. Выберите «Открыть в браузере».');
    const target = mode === 'store' ? (/iPhone|iPad|iPod/.test(browser.navigator?.userAgent || '') ? 'https://apps.apple.com/app/id1399903464' : 'https://play.google.com/store/apps/details?id=ru.vkusvill') : url;
    // noopener обнуляет возвращаемый WindowProxy даже при успешном открытии.
    browser.open(target, '_blank', 'noopener');
  }
}

// Резервируем вкладку в жесте до асинхронного создания корзины.
export function prepareCartWindow({ native = isNativeApp(), browser = window, bridge = plugin('AppReview') } = {}) {
  const tab = native ? null : browser.open('about:blank', '_blank');
  if (tab) tab.opener = null;
  return {
    async open(raw) {
      const url = cartUrl(raw);
      if (native) await openShopLink(url, 'app', { native, browser, bridge });
      else {
        if (!tab) throw new Error('Разрешите открытие новой вкладки и повторите.');
        tab.location.replace(url);
      }
    },
    close() { tab?.close(); },
  };
}
