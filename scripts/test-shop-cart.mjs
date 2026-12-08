import test from 'node:test';
import assert from 'node:assert/strict';
import { packsFor, replacementQuantity, cartPack, cartTotal, changeCartItem } from '../src/nutrition/shop-cart-model.js';
test('упаковки: вес, объём, неизвестная единица и границы', () => {
  assert.equal(packsFor(750, { weight: { value: .4, unit: 'кг' } }), 2);
  assert.equal(packsFor(1250, { weight: { value: 1, unit: 'л' } }), 2);
  assert.equal(packsFor(750, { weight: { value: 400, unit: 'г' } }), 2);
  assert.equal(packsFor(750, { weight: { value: 6, unit: 'шт' } }), 1);
  assert.equal(packsFor(100000, { weight: { value: 100, unit: 'г' } }), 40);
});
test('стоимость: замена, изменение количества, убрать и вернуть сохраняют остальные строки', () => {
  const initial = [{ status: 'ok', product: { id: 1, price: 150 }, quantity: 2 }, { status: 'none', quantity: 1 }];
  const replaced = changeCartItem(initial, 0, { product: { id: 2, price: 120 }, quantity: 3 });
  assert.equal(cartTotal(initial), 300);
  assert.equal(cartTotal(replaced), 360);
  const removed = changeCartItem(replaced, 0, { status: 'removed' });
  assert.equal(cartTotal(removed), 0);
  assert.equal(cartTotal(changeCartItem(removed, 0, replaced[0])), 360);
  assert.equal(removed[1], initial[1]);
  assert.equal(initial[0].product.id, 1);
});

import { prepareCartWindow, openShopLink } from '../src/nutrition/shop-cart-link.js';
const url = 'https://vkusvill.ru/mobile?basket&share=1';
test('веб резервирует отдельную вкладку без opener, закрывает при ошибке', async () => {
  const calls = [], tab = { opener: {}, location: { replace: u => calls.push(u) }, close: () => calls.push('close') };
  const target = prepareCartWindow({ native: false, browser: { open: u => { calls.push(u); return tab; } } });
  assert.equal(tab.opener, null);
  await target.open(url); target.close();
  assert.deepEqual(calls, ['about:blank', url, 'close']);
  await assert.rejects(prepareCartWindow({ native: false, browser: { open: () => null } }).open(url), /Разрешите/);
});
for (const platform of ['iOS', 'Android']) test(platform + ': мост системного открытия без окна WebView', async () => {
  const calls = [];
  const target = prepareCartWindow({ native: true, browser: { open() { throw Error('WebView'); } }, bridge: { openShop: async args => { calls.push(args); return { opened: true }; } } });
  await target.open(url);
  assert.deepEqual(calls, [{ url, mode: 'app' }]);
});
test('отказ, отсутствие моста и неверная ссылка не считаются успехом', async () => {
  for (const bridge of [null, {}, { openShop: async () => ({ opened: false }) }, { openShop: async () => { throw Error('ошибка'); } }]) {
    await assert.rejects(prepareCartWindow({ native: true, browser: {}, bridge }).open(url));
  }
  for (const bad of ['javascript:alert(1)', 'https://vkusvill.ru.evil/mobile?basket&share=1', 'https://vkusvill.ru/mobile', 'https://user@vkusvill.ru/mobile?basket&share=1']) {
    await assert.rejects(prepareCartWindow({ native: true, browser: {}, bridge: { openShop: () => { throw Error('не должен вызываться'); } } }).open(bad), /ссылк/);
  }
});

test('FT-842: замена сохраняет выбранный объём, включая ручное количество', () => {
  const previous = { product: { name: 'Молоко 1 л', weight: { value: 1.027, unit: 'кг' } }, quantity: 2 };
  const small = { name: 'Молоко 100 мл', weight: { value: 1, unit: 'кг' } };
  assert.equal(replacementQuantity(previous, small, 1200), 20);
  assert.equal(replacementQuantity({ ...previous, quantity: 3 }, small, 1200), 30);
  assert.equal(replacementQuantity({ product: small, quantity: 20 }, previous.product, 1200), 2);
  assert.equal(replacementQuantity(previous, { name: 'Молоко 900 мл', weight: { value: 1, unit: 'кг' } }, 1200), 3);
});
test('FT-842: размеры упаковок, округление и неизвестные данные', () => {
  assert.deepEqual(cartPack({ name: 'Молоко, 0,1&nbsp;л' }), { value: 100, unit: 'ml' });
  assert.deepEqual(cartPack({ name: 'Молоко 100 ml' }), { value: 100, unit: 'ml' });
  assert.equal(cartPack({ name: 'Яйца 6 шт', weight: { value: 6, unit: 'шт' } }), null);
  assert.equal(cartPack({ name: 'Молоко 100 мл × 6' }), null);
  assert.equal(cartPack({ name: 'Продукт', weight: { value: 1, unit: 'constructor' } }), null);
  const previous = { product: { name: 'Сыр 200 г' }, quantity: 3 };
  assert.equal(replacementQuantity(previous, { name: 'Сыр 100 г' }, 250), 6);
  assert.equal(replacementQuantity(previous, { name: 'Сыр 400 г' }, 250), 2);
  assert.equal(replacementQuantity({}, { name: 'Сыр 100 г' }, 250), 3);
  assert.equal(replacementQuantity(previous, {}, 250), 1);
  assert.equal(replacementQuantity({ ...previous, quantity: 40 }, { name: 'Сыр 1 г' }, 250), 40);
});

test('ревью #2: веб не обещает приложение; нативные способы остаются разными', async () => {
  const calls = [], browser = { open: (...args) => calls.push(args) };
  await assert.rejects(openShopLink(url, 'app', { native: false, browser }), /Открытие приложения доступно/);
  assert.deepEqual(calls, []);
  await openShopLink(url, 'browser', { native: false, browser });
  assert.deepEqual(calls, [[url, '_blank', 'noopener']]);
  const nativeCalls = [], bridge = { openShop: async args => { nativeCalls.push(args); return { opened: true }; } };
  for (const mode of ['app', 'store', 'browser']) await openShopLink(url, mode, { native: true, browser, bridge });
  assert.deepEqual(nativeCalls, ['app', 'store', 'browser'].map(mode => ({ url, mode })));
});
