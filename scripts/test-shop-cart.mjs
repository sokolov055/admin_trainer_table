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

import { prepareCartWindow } from '../src/nutrition/shop-cart-link.js';
test('ссылка корзины: вкладка браузера резервируется в жесте, ошибка закрывает её', () => {
  const calls = [], tab = { opener: {}, location: { replace: url => calls.push(url) }, close: () => calls.push('close') };
  const target = prepareCartWindow({ native: false, browser: { open: url => { calls.push(url); return tab; } } });
  assert.deepEqual(calls, ['about:blank']);
  assert.equal(tab.opener, null);
  target.open('https://vkusvill.ru/mobile?basket&share=1');
  target.close();
  assert.deepEqual(calls, ['about:blank', 'https://vkusvill.ru/mobile?basket&share=1', 'close']);
  const blocked = prepareCartWindow({ native: false, browser: { open: () => null } });
  assert.throws(() => blocked.open('https://vkusvill.ru'), /Разрешите/);
});
test('iOS/Android: готовая ссылка открывается прежним target=_blank, без пустой вкладки', () => {
  const link = { click() { this.clicked = true; } };
  const target = prepareCartWindow({ native: true, browser: { open() { throw new Error('Пустое окно WebView недопустимо'); }, document: { createElement: () => link } } });
  target.open('https://vkusvill.ru/mobile?basket&share=1');
  assert.equal(link.href, 'https://vkusvill.ru/mobile?basket&share=1');
  assert.equal(link.target, '_blank');
  assert.equal(link.rel, 'noopener noreferrer');
  assert.equal(link.clicked, true);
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
