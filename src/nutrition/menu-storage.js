// Отметки покупок принадлежат аккаунту; карточка клиента — следующий сегмент ключа.
export const MENU_HOME_PREFIX = 'nutrition_menu_home_v1:';
export function forgetMenuShopping(account, storage = globalThis.localStorage) {
  if (!account || !storage) return;
  const prefix = MENU_HOME_PREFIX + account + ':';
  const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i));
  for (const key of keys) if (key?.startsWith(prefix)) storage.removeItem(key);
}
