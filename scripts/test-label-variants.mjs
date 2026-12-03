import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLabelVariants, parseLabel } from '../src/nutrition/label-model.js';
const row = (maker, p = 16, kcal = 157) => `${maker}: белки ${p} г, жиры 9 г, углеводы 3 г; ${kcal} ккал`;
test('FT-842: пять производителей, большинство и отдельный набор', () => {
  const text = ['КОСМОЛ', 'ШЕБЕКИНО', 'КУРСКОЕ МОЛОКО', 'ЛЕБЕДЯНЬМОЛОКО'].map(x => row(x)).concat(row('МИЛКЭКСПРЕСС', 15, 153)).join(' ');
  const result = parseLabelVariants(text);
  assert.equal(result.length, 2);
  assert.deepEqual(result.map(({ kcal, p, count }) => ({ kcal, p, count })), [{ kcal: 157, p: 16, count: 4 }, { kcal: 153, p: 15, count: 1 }]);
  assert.match(result[1].maker, /МИЛКЭКСПРЕСС/);
  assert.equal(parseLabel('на 100 г ' + text).fields.kcal, undefined);
});
test('FT-842: один производитель, десятичные цифры и пустой ответ', () => {
  assert.deepEqual(parseLabelVariants('АО «ТМК»: белки 17,2 г, жиры 9 г, углеводы 2 г; 157,8 ккал'), [{ maker: 'АО «ТМК»', kcal: 157.8, p: 17.2, f: 9, c: 2, count: 1 }]);
  assert.deepEqual(parseLabelVariants('нет цифр'), []);
  assert.deepEqual(parseLabelVariants('белки 0 г, жиры 0 г, углеводы 0 г; 0 ккал')[0].kcal, 0);
});
test('FT-842: равная частота сохраняет порядок изготовителей', () => {
  assert.equal(parseLabelVariants(row('ПЕРВЫЙ', 15, 153) + '<br>' + row('ВТОРОЙ'))[0].maker, 'ПЕРВЫЙ');
});
