import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import React from 'react';
import renderer, { act } from 'react-test-renderer';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { shopProductMeasure } from '../src/nutrition/shop-product-model.js';

test('#1: упаковка — только известная единица той же базы', () => {
  const measure = (value, unit, nutritionLabel = 'в 100 г') => shopProductMeasure({ weight: { value, unit }, nutritionLabel });
  assert.deepEqual(measure(6, 'шт'), { unit: 'g', pack: null });
  assert.deepEqual(measure(.4, 'кг'), { unit: 'g', pack: 400 });
  assert.deepEqual(measure(.5, 'л', 'в 100 мл'), { unit: 'ml', pack: 500 });
  assert.deepEqual(measure(400, 'г', 'в 100 мл'), { unit: 'ml', pack: null });
  assert.deepEqual(measure(400, 'мл', 'в 100 г'), { unit: 'g', pack: null });
  assert.deepEqual(measure(6, 'шт', 'в 100 мл'), { unit: 'ml', pack: null });
  for (const value of [0, -1, Infinity, 6000]) assert.equal(measure(value, 'г').pack, null);
});
const bundled = await build({ stdin: { contents: "export { ShopProductCard } from './src/nutrition/ShopProductCard.jsx'; export { SavedShopProduct } from './src/nutrition/SavedShopProduct.jsx';", resolveDir: process.cwd() }, bundle: true, write: false, format: 'cjs', platform: 'node', external: ['react'], plugins: [{ name: 'stubs', setup(b) {
  b.onResolve({ filter: /\/(api|apiConfig|ui|diary-ui)\.(js|jsx)$/ }, a => ({ path: a.path.split('/').at(-1).split('.')[0], namespace: 'stub' }));
  b.onLoad({ filter: /.*/, namespace: 'stub' }, a => ({ contents: ({
    api: 'export const apiMutate=(...a)=>globalThis.__shop.mutate(...a);export const apiPublic=(...a)=>globalThis.__shop.read(...a);',
    apiConfig: 'export const loadApiConfig=()=>globalThis.__shop.config();',
    ui: "import React from 'react';export const Sheet=({children})=><section>{children}</section>;",
    'diary-ui': "import React from 'react';export const Field=()=>null;export const ErrorNote=({error})=><span>{error?.message}</span>;",
  })[a.path], loader: 'jsx' }));
  b.onLoad({ filter: /\.css$/ }, () => ({ contents: '', loader: 'js' }));
} }] });
const mod = { exports: {} };
vm.runInThisContext('(function(require,module,exports){' + bundled.outputFiles[0].text + '\n})')(createRequire(import.meta.url), mod, mod.exports);
const Card = mod.exports.ShopProductCard;
const product = { id: 185, name: 'Творог', nutrition: 'белки 16 г, жиры 5 г, углеводы 3 г; 121 ккал', nutritionLabel: 'в 100 г', weight: { value: 6, unit: 'шт' } };
const button = (r, label) => r.root.findAllByType('button').find(b => b.props['aria-label'] === label || b.children.join('') === label);
async function mount(props) {
  globalThis.__shop = { config: async () => ({ apiUrl: 'https://api.fitness100.ru' }), mutate: async (_, p) => ({ food: { id: 1, ...p } }) };
  let r; await act(async () => { r = renderer.create(React.createElement(Card, props)); }); return r;
}
test('#1: штуки не становятся весом; сохранение напитка следует подписи', async () => {
  const calls = []; let imported;
  const r = await mount({ product: { ...product, nutritionLabel: 'в 100 мл', weight: { value: 400, unit: 'г' } }, meal: 'lunch', onPick: (...a) => calls.push(a) });
  globalThis.__shop.mutate = async (_, p) => { imported = p; return { food: { id: 1, ...p } }; };
  assert.equal(button(r, 'Упаковка').props.disabled, true);
  await act(async () => button(r, 'Добавить в обед · 121 ккал').props.onClick());
  assert.equal(imported.unit, 'ml'); assert.equal(imported.piece, ''); assert.equal(calls[0][1], 100);
  assert.equal(calls[0][0].sourceRef, 'https://vkusvill.ru/goods/185/');
  await act(async () => r.unmount());
});
test('#2: выбор продукта вне дневника сохраняет количество без перекуса; каталог без количества', async () => {
  const calls = [];
  const r = await mount({ product, onPick: (...a) => calls.push(a) });
  await act(async () => button(r, 'Увеличить количество').props.onClick());
  await act(async () => button(r, 'Использовать продукт · 110 г').props.onClick());
  assert.equal(calls[0][1], 110);
  await act(async () => r.unmount());
  const catalog = await mount({ product, withAmount: false, onPick: () => {} });
  assert.equal(button(catalog, 'Увеличить количество'), undefined);
  assert.ok(button(catalog, 'Использовать продукт'));
  await act(async () => catalog.unmount());
});
test('#3: reject конфигурации и неверный URL дают fallback без unhandled rejection', async () => {
  const original = console.error, errors = []; console.error = (...args) => errors.push(args);
  try {
    for (const config of [() => Promise.reject(new Error('offline')), async () => ({ apiUrl: 'invalid' })]) {
      const r = await mount({ product, onPick: () => {} });
      globalThis.__shop.config = config;
      await act(async () => { r.update(React.createElement(Card, { product: { ...product, images: ['https://img.vkusvill.ru/a.webp'] }, onPick: () => {} })); });
      assert.equal(r.root.findAllByType('img').length, 0);
      await act(async () => r.unmount());
    }
    assert.equal(errors.length, 2);
  } finally { console.error = original; }
});

test('FT-842: сохранённый товар определяется только по ссылке ВкусВилла', async () => {
  const { savedShopProductId } = await import('../src/nutrition/shop-product-model.js');
  assert.equal(savedShopProductId({ sourceRef: 'https://vkusvill.ru/goods/185/' }), 185);
  assert.equal(savedShopProductId({ sourceRef: 'https://vkusvill.ru/goods/tvorog-5-185/' }), 185);
  for (const sourceRef of ['https://evil.test/goods/185/', 'https://vkusvill.ru.evil.test/goods/185/', 'https://x@vkusvill.ru/goods/185/', '', 'https://vkusvill.ru/goods/0/']) assert.equal(savedShopProductId({ sourceRef }), null);
});
test('FT-842: галерея не сбрасывает выбранные КБЖУ; приём и дата передаются в запись', async () => {
  const calls = [];
  const p = { ...product, images: ['https://img.vkusvill.ru/a.webp', 'https://img.vkusvill.ru/b.webp'] };
  const r = await mount({ product: p, meal: 'lunch', day: '2026-12-03', onPick: (...a) => calls.push(a) });
  const first = r.root.findByType('img').props.src;
  await act(async () => button(r, 'Следующее фото товара').props.onClick());
  assert.notEqual(r.root.findByType('img').props.src, first);
  await act(async () => button(r, 'Ужин').props.onClick());
  await act(async () => button(r, 'Добавить в ужин · 121 ккал').props.onClick());
  assert.deepEqual(calls[0][3], { day: '2026-12-03', meal: 'dinner' });
  await act(async () => r.unmount());
});
test('FT-842: открытие сохранённого товара сохраняет выбранный вариант, а не большинство', async () => {
  const p = { ...product, nutrition: 'Никон: белки 16 г, жиры 5 г, углеводы 3 г; 121 ккал Милка: белки 15 г, жиры 5 г, углеводы 3 г; 117 ккал' };
  const r = await mount({ product: p, initialFood: { kcal: 117, protein: 15, fat: 5, carbs: 3 }, initialAmount: 200, meal: 'lunch', onPick: () => {} });
  assert.equal(button(r, 'Милка · 117').props['aria-pressed'], true);
  assert.ok(button(r, 'Добавить в обед · 234 ккал'));
  await act(async () => r.unmount());
});

test('FT-842: без сети сохранённые цифры доступны, повторный импорт не нужен', async () => {
  const calls = []; let imports = 0;
  globalThis.__shop = { read: async () => { throw new Error('offline'); }, mutate: async () => { imports++; throw new Error('Импорт не должен вызываться'); }, config: async () => ({ apiUrl: 'https://api.fitness100.ru' }) };
  let r;
  const food = { id: 5185, name: 'Творог', unit: 'g', piece: 400, kcal: 117, protein: 15, fat: 5, carbs: 3, sourceRef: 'https://vkusvill.ru/goods/185/' };
  await act(async () => { r = renderer.create(React.createElement(mod.exports.SavedShopProduct, { food, meal: 'lunch', day: '2026-12-03', onPick: (...args) => calls.push(args) })); });
  assert.ok(button(r, 'Повторить загрузку'));
  await act(async () => button(r, 'Добавить в обед · 468 ккал').props.onClick());
  assert.equal(calls[0][0].id, 5185); assert.equal(calls[0][1], 400); assert.equal(imports, 0);
  await act(async () => r.unmount());
});
