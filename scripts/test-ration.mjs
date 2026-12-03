import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RECIPES, FOOD, MAIN_GRAMS } from '../src/nutrition/recipes.js';
import {
  rankRecipes, planVariants, shoppingList, dayTotals, splitItems, defaultPantry,
  portionWeight, per100,
} from '../src/nutrition/match.js';

/**
 * Подбор рациона: проверяется счёт, а не экран.
 *
 * Тест здесь стоит дороже обычного: ошибка в подборе не падает и не рисует
 * ничего странного — она просто предлагает человеку съесть не то. Заметить
 * это глазами нельзя, сколько ни открывай демо.
 *
 * Модуль чистый и без React, поэтому импортируется напрямую: ни esbuild, ни
 * поддельного DOM, ни localStorage. Запуск: npm run test:ration.
 */

const norm = { kcal: 2000, protein: 140, fat: 65, carbs: 210 };

test('данные блюд сходятся: per пересчитывается из состава', () => {
  for (const recipe of RECIPES) {
    const sum = { kcal: 0, protein: 0, fat: 0, carbs: 0 };
    for (const item of recipe.items) {
      const food = FOOD[item.food];
      assert.ok(food, 'нет в справочнике: ' + item.food + ' (' + recipe.name + ')');
      for (const key of Object.keys(sum)) sum[key] += food[key] * item.grams / 100;
    }
    // Сравниваем с тем, что записано на порцию. Расхождение больше процента
    // означает, что состав или числа правили руками и забыли пересчитать —
    // а именно так справочники калорий и начинают врать.
    const perKcal = sum.kcal / recipe.portions;
    assert.ok(
      Math.abs(perKcal - recipe.per.kcal) / recipe.per.kcal < 0.01,
      recipe.name + ': по составу ' + Math.round(perKcal) + ', записано ' + recipe.per.kcal
    );
  }
});

test('у каждого блюда есть id, приём пищи и хотя бы один основной продукт', () => {
  const ids = new Set();
  for (const recipe of RECIPES) {
    assert.ok(recipe.id && !ids.has(recipe.id), 'повтор id: ' + recipe.id);
    ids.add(recipe.id);
    assert.ok(['завтрак', 'обед', 'ужин', 'перекус'].includes(recipe.meal), recipe.name);
    assert.ok(recipe.portions >= 1);
    assert.ok(splitItems(recipe).main.length > 0, recipe.name + ': одни мелочи');
  }
  assert.equal(RECIPES.length, 31);
});

test('наверху то, что готовится целиком из наличного', () => {
  const pantry = ['овсяные хлопья', 'молоко 2.5%', 'банан'];
  const ranked = rankRecipes(pantry);
  assert.equal(ranked[0].recipe.id, 'ovsyanka-na-moloke-s-bananom');
  assert.deepEqual(ranked[0].missing, []);
  // Мёда дома нет, но он мелочь: на подбор не влияет, в покупки попадает.
  assert.deepEqual(ranked[0].minorMissing, ['мёд']);
  // А наличное перечисляется по всему составу: карточка показывает его
  // целиком, и продукт, который дома есть, не должен там светиться как
  // недостающий только потому, что его в блюде десять граммов.
  assert.deepEqual(ranked[0].have, ['овсяные хлопья', 'молоко 2.5%', 'банан']);
});

test('список отсортирован по числу покупок, а не по проценту', () => {
  const ranked = rankRecipes(['гречка', 'куриная грудка', 'лук репчатый', 'морковь']);
  for (let i = 1; i < ranked.length; i++) {
    assert.ok(
      ranked[i].missing.length >= ranked[i - 1].missing.length,
      'порядок нарушен на ' + ranked[i].recipe.name
    );
  }
});

test('пустой холодильник не даёт пустую колоду', () => {
  const ranked = rankRecipes([]);
  // Колода короче двадцати — и это правильно: когда дома нет ничего, отбор
  // вырождается в «что проще всего купить», и наверху оказываются блюда из
  // трёх продуктов. Важно лишь, что листать есть что.
  assert.ok(ranked.length >= 8, 'в колоде ' + ranked.length);
  assert.ok(ranked[0].missing.length > 0);
});

test('день собирается из понравившегося и не пропускает основные приёмы', () => {
  const liked = [
    'ovsyanka-na-moloke-s-bananom',
    'grechka-s-kurinoy-grudkoy-i-ovoschami',
    'treska-zapechennaya-s-kartofelem',
    'tvorog-s-kefirom-i-otrubyami',
  ];
  const variants = planVariants(liked, norm);
  assert.ok(variants.length >= 2, 'вариантов должно быть несколько');

  const best = variants[0];
  const meals = best.dishes.map((d) => d.recipe.meal);
  for (const required of ['завтрак', 'обед', 'ужин']) {
    assert.ok(meals.includes(required), 'пропущен ' + required);
  }
  assert.deepEqual(best.totals, dayTotals(best.dishes));

  // Варианты идут от лучшего к худшему — на этом держится «другой вариант».
  for (let i = 1; i < variants.length; i++) {
    assert.ok(variants[i].score >= variants[i - 1].score);
  }
  // Перекус необязателен: он есть в лучшем варианте только потому, что с ним
  // ближе к норме, и где-то ниже обязан найтись день без него.
  assert.ok(variants.some((v) => v.dishes.length === 3));
});

test('без понравившихся блюд вариантов нет', () => {
  assert.deepEqual(planVariants([], norm), []);
  assert.deepEqual(planVariants(['ovsyanka-na-moloke-s-bananom'], norm), []);
});

test('из всех блюд собирается день, попадающий в норму', () => {
  const variants = planVariants(RECIPES.map((r) => r.id), norm);
  const best = variants[0].totals;
  assert.ok(Math.abs(best.kcal - norm.kcal) < 150, 'калории: ' + best.kcal);
  assert.ok(best.protein > norm.protein * 0.9, 'белок: ' + best.protein);
});

test('когда понравившегося мало, день собирается из того, что есть', () => {
  // Отмечены только завтрак и обед. Ужин выдумывать неоткуда, и функция не
  // должна подставлять на его место непонравившееся блюдо.
  const variants = planVariants(
    ['ovsyanka-na-moloke-s-bananom', 'grechka-s-kurinoy-grudkoy-i-ovoschami'], norm
  );
  assert.equal(variants.length, 1, 'набор блюд один, вариантов больше быть не может');
  assert.equal(variants[0].dishes.length, 2);
  assert.ok(!variants[0].dishes.some((d) => d.recipe.meal === 'ужин'));
});

test('недостижимая норма не прячется: недобор виден', () => {
  // Даже если нравится всё и с добавками, больше 3300 ккал из этого набора
  // не собрать. Экран обязан показать недобор, а не подогнать цифры.
  const variants = planVariants(
    RECIPES.map((r) => r.id), { kcal: 3800, protein: 200, fat: 100, carbs: 400 }
  );
  assert.ok(variants.length > 0, 'вариант всё равно должен быть');
  assert.ok(variants[0].diff.kcal < -400, 'недобор: ' + variants[0].diff.kcal);
});

test('при большой норме появляется добавка, при маленькой её нет', () => {
  const all = RECIPES.map((r) => r.id);

  // Мужская норма: из обычных порций набора столько не собрать при всём
  // желании — максимум дня 1743 ккал. Без добавки раздел показывал бы
  // недобор в шестьсот калорий и выглядел бы сломанным.
  const big = planVariants(all, { kcal: 2400, protein: 150, fat: 75, carbs: 260 });
  assert.ok(big[0].dishes.some((d) => d.servings > 1), 'добавка не предложена');
  assert.ok(big[0].totals.kcal > 2200, 'калории: ' + big[0].totals.kcal);

  // Женская норма собирается обычными порциями, и полторы порции борща ради
  // двадцати калорий здесь были бы навязчивостью.
  const small = planVariants(all, { kcal: 1500, protein: 110, fat: 50, carbs: 150 });
  assert.ok(small[0].dishes.every((d) => d.servings === 1), 'добавка там, где не нужна');
});

test('варианты предлагают разные блюда, а не тот же день в другом объёме', () => {
  const variants = planVariants(RECIPES.map((r) => r.id), { kcal: 2400, protein: 150, fat: 75, carbs: 260 });
  const sets = variants.map((v) => v.dishes.map((d) => d.recipe.id).sort().join('|'));
  assert.equal(new Set(sets).size, sets.length, 'наборы блюд повторяются');
});

test('две порции блюда, которое готовится на одну, — это две готовки', () => {
  const omelette = RECIPES.find((r) => r.id === 'omlet-s-pomidorami-i-zelenyu');
  assert.equal(omelette.portions, 1);
  const eggs = omelette.items.find((i) => i.food === 'яйцо').grams;

  const single = shoppingList([{ recipe: omelette, servings: 1 }], []);
  const double = shoppingList([{ recipe: omelette, servings: 2 }], []);
  assert.equal(single.buy.find((r) => r.food === 'яйцо').grams, eggs);
  assert.equal(double.buy.find((r) => r.food === 'яйцо').grams, eggs * 2);

  // А кастрюли борща хватает и на полторы порции: докупать нечего.
  const borsch = RECIPES.find((r) => r.id === 'borsch-s-govyadinoy');
  const beet = borsch.items.find((i) => i.food === 'свёкла').grams;
  const one = shoppingList([{ recipe: borsch, servings: 1.5 }], []);
  assert.equal(one.buy.find((r) => r.food === 'свёкла').grams, beet);
});

test('список покупок берёт полный объём блюда и не вычитает домашнее', () => {
  const borsch = RECIPES.find((r) => r.id === 'borsch-s-govyadinoy');
  const { buy, athome } = shoppingList([{ recipe: borsch, servings: 1 }], ['лук репчатый']);

  const svekla = buy.find((r) => r.food === 'свёкла');
  const inRecipe = borsch.items.find((i) => i.food === 'свёкла');
  assert.equal(svekla.grams, inRecipe.grams, 'куплено должно хватить на всю кастрюлю');

  assert.ok(!buy.some((r) => r.food === 'лук репчатый'), 'лук дома, покупать не надо');
  assert.ok(athome.some((r) => r.food === 'лук репчатый'));
});

test('одинаковые продукты из разных блюд складываются', () => {
  const first = RECIPES.find((r) => r.id === 'ovsyanka-na-moloke-s-bananom');
  const second = RECIPES.find((r) => r.id === 'lenivaya-ovsyanka-na-kefire');
  const { buy } = shoppingList(
    [{ recipe: first, servings: 1 }, { recipe: second, servings: 1 }], []
  );
  const flakes = buy.filter((r) => r.food === 'овсяные хлопья');
  assert.equal(flakes.length, 1, 'продукт должен быть одной строкой');
  assert.equal(
    flakes[0].grams,
    first.items.find((i) => i.food === 'овсяные хлопья').grams
      + second.items.find((i) => i.food === 'овсяные хлопья').grams
  );
});

test('мелочи помечены и не спрашиваются как основные', () => {
  const oat = RECIPES.find((r) => r.id === 'ovsyanka-na-moloke-s-bananom');
  const { buy } = shoppingList([{ recipe: oat, servings: 1 }], []);
  const honey = buy.find((r) => r.food === 'мёд');
  assert.equal(honey.minor, true);
  assert.ok(honey.grams < MAIN_GRAMS);
});

test('холодильник начинается с того, что есть у всех', () => {
  const start = defaultPantry();
  assert.ok(start.includes('масло растительное'));
  for (const name of start) assert.ok(FOOD[name], 'нет в справочнике: ' + name);
});

/* ==========================================================================
 * Порция и сто граммов
 *
 * «447 ккал» не говорит, тяжёлое блюдо или просто большое, пока не
 * известен вес порции. На сто граммов — величина, которой человек уже
 * умеет пользоваться: она написана на упаковке, и с ней он и сравнивает.
 *
 * Вес здесь сырой, как и весь справочник: крупы сухие, мясо сырое. Если
 * пересчёт поедет, никто этого не увидит — цифра просто станет неверной.
 * ========================================================================== */

test('вес порции — это состав, делённый на число порций', () => {
  for (const recipe of RECIPES) {
    const total = recipe.items.reduce((sum, item) => sum + item.grams, 0);

    assert.equal(portionWeight(recipe), Math.round(total / recipe.portions), recipe.name);
    assert.ok(portionWeight(recipe) > 0, recipe.name + ': порция не может весить ноль');
  }
});

test('КБЖУ на сто граммов пересчитывается из порции и её веса', () => {
  for (const recipe of RECIPES) {
    const weight = portionWeight(recipe);
    const hundred = per100(recipe);

    // Обратный ход: из ста граммов и веса порции должна получиться сама
    // порция. Расхождение тут — это ошибка в пересчёте, а не округление.
    const back = hundred.kcal * weight / 100;

    assert.ok(
      Math.abs(back - recipe.per.kcal) / recipe.per.kcal < 0.02,
      recipe.name + ': на 100 г ' + hundred.kcal + ', обратно ' + Math.round(back)
        + ', записано ' + recipe.per.kcal,
    );

    for (const key of ['protein', 'fat', 'carbs']) {
      assert.ok(
        Math.abs(hundred[key] * weight / 100 - recipe.per[key]) < 0.6,
        recipe.name + ' · ' + key,
      );
    }
  }
});

/**
 * Домашняя еда — не сгущёнка и не масло: блюдо, у которого на сто граммов
 * вышло за четыреста килокалорий, почти наверняка означает ошибку в весе
 * продукта, а не действительно плотное блюдо.
 */
test('на сто граммов выходят человеческие числа', () => {
  for (const recipe of RECIPES) {
    const hundred = per100(recipe);

    assert.ok(
      hundred.kcal > 20 && hundred.kcal < 400,
      recipe.name + ': ' + hundred.kcal + ' ккал на 100 г — проверьте вес продуктов',
    );
  }
});

test('своё: сникерс вычитается из нормы, и день собирается под остаток', async () => {
  const m = await import('../src/nutrition/match.js');
  const snickers = { name: 'Сникерс', kcal: 507, protein: 9.3, fat: 27.6, carbs: 55.5, piece: 50 };
  const eaten = m.extraTotals([{ product: snickers, grams: 50 }]);
  assert.deepEqual(eaten, { kcal: 254, protein: 4.7, fat: 13.8, carbs: 27.8 });

  const target = { kcal: 2000, protein: 120, fat: 70, carbs: 220 };
  const rest = m.remainingTarget(target, eaten);
  assert.equal(rest.kcal, 1746);
  assert.equal(m.remainingTarget(target, { kcal: 2500, protein: 200, fat: 0, carbs: 0 }).kcal, 0, 'ниже нуля не уходит');

  const all = m.planVariants(RECIPES.map((r) => r.id), target);
  const lighter = m.planVariants(RECIPES.map((r) => r.id), rest);
  assert.ok(lighter[0].totals.kcal < all[0].totals.kcal, 'блюда подобраны легче');
  assert.equal(m.addTotals(lighter[0].totals, eaten).kcal, lighter[0].totals.kcal + 254);
});

test('своё: продукт с упаковки проверяется', async () => {
  const { cleanProduct } = await import('../src/nutrition/match.js');
  assert.deepEqual(cleanProduct({ name: 'Сникерс', kcal: '507', protein: '9,3' }).errors, []);
  assert.ok(cleanProduct({ name: '', kcal: '507' }).errors.length);
  assert.ok(cleanProduct({ name: 'X', kcal: '' }).errors.length);
  assert.ok(cleanProduct({ name: 'X', kcal: 'много' }).errors.length);
});

test('яйца — штуками под выбранный размер, между — диапазоном', async () => {
  const { EGG_SIZES, pieceLabel } = await import('../src/nutrition/pieces.js');
  const [small, medium, large] = EGG_SIZES;
  assert.equal(pieceLabel('яйцо', 55, large), '1 яйцо');
  assert.equal(pieceLabel('яйцо', 110, large), '2 яйца');
  assert.equal(pieceLabel('яйцо', 165, large), '3 яйца');
  assert.equal(pieceLabel('яйцо', 110, medium), '2–3 яйца', '110/47 = 2,3 — между, честнее диапазоном');
  assert.equal(pieceLabel('яйцо', 165, medium), '3–4 яйца');
  assert.equal(pieceLabel('яйцо', 110, small), '3 яйца', '110/40 = 2,75 — почти три');
  assert.equal(pieceLabel('белок яичный', 150, large), '4–5 белков');
  assert.equal(pieceLabel('творог 5%', 180, large), null, 'не штучное — граммами');
});

test('жидкости — миллилитрами по плотности', async () => {
  const { mlLabel } = await import('../src/nutrition/pieces.js');
  assert.equal(mlLabel('молоко 2.5%', 200), '195 мл');
  assert.equal(mlLabel('молоко миндальное', 200), '200 мл');
  assert.equal(mlLabel('масло растительное', 10), '10 мл');
  assert.equal(mlLabel('масло оливковое', 5), '5 мл');
  assert.equal(mlLabel('гречка', 60), null);
});

// FT-841: покупки недели складывают порции до округления до целого блюда.
import { menuShopping } from '../src/nutrition/menu-model.js';
test('FT-841: одинаковые блюда недели и отметки дома есть', () => {
  const recipe = { id: 'week', portions: 4, items: [{ food: 'рис', grams: 400 }] };
  const dishes = Array.from({ length: 7 }, () => ({ recipe, servings: 1 }));
  assert.equal(menuShopping(dishes).buy[0].grams, 800);
  assert.equal(menuShopping(dishes, ['рис']).buy.length, 0);
  assert.equal(menuShopping(dishes, ['рис']).athome[0].grams, 800);
  assert.deepEqual(menuShopping([{ recipe: undefined }]).buy, []);
});

import { forgetMenuShopping } from '../src/nutrition/menu-storage.js';
test('FT-841: удаление аккаунта очищает покупки его карточек и сохраняет чужие', () => {
  const values = new Map([['nutrition_menu_home_v1:alice:self', '[]'], ['nutrition_menu_home_v1:alice:7', '[]'], ['nutrition_menu_home_v1:alice2:self', '[]'], ['auth_token', 'token']]);
  const storage = { get length() { return values.size; }, key: i => [...values.keys()][i], removeItem: k => values.delete(k) };
  forgetMenuShopping('', storage);
  assert.equal(values.size, 4);
  forgetMenuShopping('alice', storage);
  assert.deepEqual([...values.keys()], ['nutrition_menu_home_v1:alice2:self', 'auth_token']);
});
