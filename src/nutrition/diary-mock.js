// Только VITE_MOCK: персистентный стенд без данных настоящих клиентов.
import { FOOD, RECIPES } from './recipes.js';
import { today, shiftDay, totalEntries } from './diary-model.js';
import { PALM, palmSnapshot } from './legacy-palm.js';
import { cycleTargets } from './carbs.js';
// Демо-расписание (FT-709): занятия по понедельникам, средам и пятницам в 18:00
const demoCarbDay = (d, s) => { const train = [1, 3, 5].includes(new Date(d + 'T12:00:00Z').getUTCDay()), percent = s.carbCycle ?? 20; return { kind: train ? 'train' : 'rest', at: train ? '18:00' : null, source: train ? 'calendar' : null, percent, ...(percent ? { base: s.targets } : {}) }; };
import { freeSnapshot } from './diary-extras.js';
const copy = x => JSON.parse(JSON.stringify(x));
const fail = (code, text) => { throw Object.assign(new Error(text), { code }); };
export function diaryMock(action, p = {}) {
  const key = 'nutrition_demo_server:' + (p.clientRow || 3);
  let s;
  try { s = JSON.parse(localStorage.getItem(key)); } catch { /* пустой стенд */ }
  s ||= { days: {}, targets: { kcal: 2000, protein: 130, fat: 65, carbs: 224 }, recipes: [], foods: [{ id: 551, kind: 'food', name: 'Йогурт 2%', kcal: 70, protein: 8, fat: 2, carbs: 5, unit: 'g', source: 'Демо: данные с этикетки' }], likes: ['food:551', 'dish:' + RECIPES[0].id], operations: {} };
  const dayOf = d => { s.days[d] ||= { day: d, entries: [], complete: false, waterMl: 0, comment: '', revision: 0 }; return s.days[d]; };
  const present = d => ({ ...copy(dayOf(d)), totals: totalEntries(dayOf(d).entries), targets: cycleTargets(s.targets, demoCarbDay(d, s).kind, demoCarbDay(d, s).percent), carbDay: demoCarbDay(d, s), settings: s.settings || { mode: 'count', meals: null, chosen: false } });
  const catalog = () => [
    ...s.recipes, ...s.foods,
    ...Object.entries(FOOD).map(([name, f]) => ({ kind: 'ingredient', id: name, name, ...f, unit: 'g', source: 'Справочник · вес до приготовления' })),
    ...RECIPES.map(r => ({ kind: 'dish', id: r.id, name: r.name, ...r.per, unit: 'portion', source: 'Рецепт тренера · одна порция', ingredients: r.items, steps: r.steps, meal: r.meal, minutes: r.minutes, tags: r.minutes && r.minutes <= 20 ? ['быстро'] : [] })),
  ].map(f => ({ ...f, liked: s.likes.includes(f.kind + ':' + f.id) }));
  // «Только калории», «Ладонь» и «без ограничений» (FT-709) — как на сервере (diary-handlers.js resolveProduct)
  const quick = ref => { const kcal = Number(ref.kcal); if (!(kcal >= 1 && kcal <= 5000)) fail(400, 'Калории: от 1 до 5000.'); const m = k => ref[k] === '' || ref[k] == null ? null : Number(ref[k]); const name = String(ref.name || '').trim() || 'Примерно'; return { kind: 'quick', id: 'q-' + name.toLowerCase() + '-' + kcal, name, kcal, protein: m('protein'), fat: m('fat'), carbs: m('carbs'), unit: 'portion', approx: true, source: 'Примерно · без продукта' }; };
  const resolve = ref => ref?.kind === 'free' ? freeSnapshot(ref.id) || fail(400, 'Выберите отметку.') : ref?.kind === 'quick' ? quick(ref) : ref?.kind === 'palm' ? (PALM[ref.id] ? palmSnapshot(ref.id) : fail(400, 'Выберите группу.')) : catalog().find(f => f.kind === ref.kind && String(f.id) === String(ref.id)) || fail(404, 'Продукт не найден.');
  const day = p.day || today();
  if (p.requestId && s.operations[p.requestId]) return copy(s.operations[p.requestId]);
  let result;
  // Демо видит «Фото блюда» (FT-736); ответ модели — заготовленный
  if (action === 'diary.get') result = { ...present(day), photo: true, photoConsent: !!s.photoConsent, photoConsentVersion: '2026-10-25', descriptionConsent: !!s.descriptionConsent, descriptionConsentVersion: '2026-12-02' };
  // Экран-разрешение сканера (FT-752) — как на сервере
  else if (action === 'diary.photo.consent') { if (p.accept !== true) fail(400, 'Нужно отдельное согласие на распознавание фото.'); s.photoConsent = true; result = { consent: true }; }
  else if (action === 'diary.description.consent') { if (p.accept !== true) fail(400, 'Нужно отдельное согласие на описание еды.'); s.descriptionConsent = true; result = { consent: true }; }
  else if (action === 'diary.photo.revoke') { s.photoConsent = false; s.descriptionConsent = false; result = { consent: false }; }
  else if (action === 'diary.describe') {
    if (!s.descriptionConsent) fail(403, 'Сначала разрешите обработку описания еды.');
    if (!String(p.description || '').trim() || p.description.length > 1500) fail(400, 'Опишите еду и порции: от 1 до 1500 символов.');
    const part = { name: 'Гречка варёная', search: 'гречка', grams: 200, per100: { kcal: 110, protein: 4, fat: 1, carbs: 21 }, match: null, options: [] };
    result = { id: 840, source: 'description', kind: 'dish', ms: 300, note: 'Проверьте порции.', utensil: false, angle: 'unknown', shared: false, deep: false,
      items: [{ ...part, confidence: 0.8, ingredients: [part] }] };
  }
  else if (action === 'diary.photo') {
    if (!s.photoConsent) fail(403, 'Сначала разрешите распознавание: откройте «Сканер еды · AI» и подтвердите согласие.');
    if (!/^data:image\/jpeg;base64,/.test(String(p.image || ''))) fail(400, 'Не удалось прочитать фото. Сделайте снимок ещё раз.');
    const grecha = catalog().find(f => f.kind === 'food' && /греч/i.test(f.name)) || null;
    // Состав блюд (FT-749) — как на сервере: справочник ищется по каждому продукту
    const part = (name, search, grams, per100, match = null) => ({ name, search, grams, per100, match, options: match ? [match] : [] });
    const cucumber = part('Огурец свежий', 'огурец', 60, { kcal: 15, protein: 1, fat: 0, carbs: 3 });
    result = { id: 1, ms: 1400, utensil: false, angle: 'angled', shared: false, deep: false, note: '', items: [
      { name: 'Гречка с маслом', search: 'гречка варёная', grams: 180, per100: { kcal: 140, protein: 4, fat: 4, carbs: 21 }, confidence: 0.9, ingredients: [
        part('Гречка варёная', 'гречка варёная', 170, { kcal: 110, protein: 4, fat: 1, carbs: 21 }, grecha),
        part('Масло сливочное', 'масло сливочное', 10, { kcal: 748, protein: 0.5, fat: 82.5, carbs: 0.8 }),
      ] },
      { name: 'Котлета куриная', search: 'котлета куриная', grams: 120, per100: { kcal: 190, protein: 18, fat: 11, carbs: 6 }, confidence: 0.8, ingredients: [
        part('Фарш куриный жареный', 'фарш куриный', 100, { kcal: 190, protein: 20, fat: 11, carbs: 0 }),
        part('Хлеб белый', 'хлеб белый', 12, { kcal: 260, protein: 8, fat: 3, carbs: 50 }),
        part('Масло растительное', 'масло растительное', 8, { kcal: 899, protein: 0, fat: 99.9, carbs: 0 }),
      ] },
      { ...cucumber, confidence: 0.9, ingredients: [cucumber] },
    ] };
  } else if (action === 'diary.photo.label') {
    // FT-748: ответ модели на кадр этикетки — заготовленный
    if (!/^data:image\/jpeg;base64,/.test(String(p.image || ''))) fail(400, 'Не удалось прочитать фото. Наведите камеру ещё раз.');
    result = { readable: true, basis: 'g', label: { kcal: 410, protein: 1, fat: 10.5, carbs: 78 }, portion: null, net: 250, product: 'Зефир «Фисташка»', brand: 'Самокат' };
  } else if (action === 'diary.photo.confirm') result = { ok: true };
  else if (action === 'diary.settings.save') {
    const old = s.settings || { mode: 'count', meals: null };
    if (p.meals && Object.values(p.meals).reduce((a, b) => a + Number(b), 0) !== 100) fail(400, 'Доли приёмов в сумме должны давать 100 %.');
    s.settings = { mode: p.mode ?? old.mode, meals: p.meals === undefined ? old.meals : p.meals, chosen: true }; result = copy(s.settings);
  } else if (action === 'diary.catalog') {
    let all = catalog().filter(f => (f.name + ' ' + (f.brand || '') + ' ' + (f.barcode || '')).toLowerCase().includes(String(p.q || '').toLowerCase()));
    if (p.scope === 'favorites') all = all.filter(f => f.liked);
    if (p.scope === 'recipes') all = all.filter(f => f.kind === 'recipe');
    if (p.scope === 'recent') { const ids = new Set(Object.values(s.days).flatMap(d => d.entries.filter(e => !['quick', 'palm'].includes(e.product.kind)).map(e => e.product.kind + ':' + e.product.id))); all = all.filter(f => ids.has(f.kind + ':' + f.id)); }
    result = { products: all, ownRecipes: s.recipes };
  } else if (action === 'diary.entry.save') {
    const old = p.id ? Object.values(s.days).flatMap(d => d.entries).find(e => e.id === p.id) : null;
    if (old && old.revision !== p.revision) fail(409, 'Запись изменена на другом устройстве.');
    if (p.id && !old) fail(404, 'Запись не найдена.');
    if (old) { dayOf(old.day).entries = dayOf(old.day).entries.filter(e => e.id !== old.id); dayOf(old.day).complete = false; }
    const e = { id: old?.id || p.requestId, day, meal: p.meal, amount: Number(p.amount), product: copy(old?.product || { ...resolve(p.product), ...(String(p.dish || '').trim() ? { dish: String(p.dish).trim().slice(0, 80) } : {}) }), revision: (old?.revision || 0) + 1, requestId: old?.requestId || p.requestId };
    dayOf(day).entries.push(e); dayOf(day).revision++; dayOf(day).complete = false; result = e;
  } else if (action === 'diary.entry.remove') {
    const d = Object.values(s.days).find(d => d.entries.some(e => e.id === p.id));
    if (!d) fail(404, 'Запись не найдена.');
    d.entries = d.entries.filter(e => e.id !== p.id); d.revision++; d.complete = false; result = { removed: p.id };
  } else if (action === 'diary.day.save') {
    const d = dayOf(day); if (d.revision !== p.revision) fail(409, 'День изменился. Обновите дневник.');
    if (p.complete !== undefined) d.complete = p.complete;
    if (p.waterDelta !== undefined) d.waterMl += p.waterDelta;
    if (p.comment !== undefined) d.comment = p.comment;
    d.revision++; result = present(day);
  } else if (action === 'diary.like') {
    const id = p.kind + ':' + p.id; s.likes = s.likes.filter(l => l !== id); if (p.liked) s.likes.push(id); result = { liked: p.liked };
  } else if (action === 'diary.copy') {
    const source = copy(dayOf(p.fromDay).entries.filter(e => !p.fromMeal || e.meal === p.fromMeal));
    if (!source.length) fail(400, 'В выбранном дне нет записей.');
    dayOf(day).entries.push(...source.map((e, i) => ({ ...e, day, meal: p.toMeal || e.meal, id: p.requestId + '-' + i, requestId: p.requestId + '-' + i, revision: 1 })));
    dayOf(day).complete = false; dayOf(day).revision++; result = { copied: source.length };
  } else if (action === 'diary.week') {
    const days = Array.from({ length: 7 }, (_, i) => present(shiftDay(day, i - 6))), full = days.filter(d => d.entries.length > 0);
    result = { days, fullDays: full.length, average: full.length ? Object.fromEntries(['kcal', 'protein', 'fat', 'carbs'].map(k => [k, full.reduce((sum, d) => sum + d.totals[k], 0) / full.length])) : null, weights: (s.weights || []).filter(w => w.day >= days[0].day && w.day <= day) };
  } else if (action === 'diary.target.save') { s.targets = Object.fromEntries(['kcal', 'protein', 'fat', 'carbs'].map(k => [k, Number(p.targets[k])])); if (p.carbCycle !== undefined) s.carbCycle = Number(p.carbCycle) || 0; result = { targets: s.targets, carbCycle: s.carbCycle ?? 20 }; }
  else if (action === 'diary.recipe.save') {
    const ingredients = p.ingredients.map(i => ({ product: resolve(i.product), amount: Number(i.amount) })), total = totalEntries(ingredients), id = p.id || 'recipe-' + p.requestId;
    const old = s.recipes.find(r => r.id === p.id);
    if (p.id && (!old || old.revision !== p.revision)) fail(409, 'Рецепт изменился. Обновите список.');
    const recipe = { kind: 'recipe', id, name: p.name, ingredients, outputGrams: Number(p.outputGrams), revision: (old?.revision || 0) + 1, unit: 'g', source: 'Ваш рецепт · готовый вес', ...Object.fromEntries(Object.entries(total).map(([k, v]) => [k, v * 100 / Number(p.outputGrams)])) };
    s.recipes = s.recipes.filter(r => r.id !== id); s.recipes.push(recipe); s.likes.push('recipe:' + id); result = recipe;
  } else if (action === 'food.search') {
    result = { foods: s.foods.filter(f => (!p.reviewStatus || (f.reviewStatus || 'unverified') === p.reviewStatus) && (f.name + ' ' + (f.brand || '') + ' ' + (f.barcode || '')).toLowerCase().includes(String(p.q || '').toLowerCase())) };
  } else if (action === 'food.review') {
    const old = s.foods.find(f => f.id === p.id);
    if (!old) fail(404, 'Продукт не найден.');
    Object.assign(old, p, { source: 'Этикетка проверена тренером', revision: (old.revision || 1) + 1, reviewStatus: 'verified' });
    result = { food: old };
  } else if (action === 'food.hide') {
    s.foods = s.foods.filter(f => f.id !== p.id); result = { hidden: p.id };
  } else if (action === 'shop.import') {
    const product = { id: 5000 + Number(p.id), kind: 'food', name: 'Творог 5%, 400 г', brand: 'ВкусВилл', barcode: '', preparation: 'as_sold', revision: 1, reviewStatus: 'unverified', unit: p.unit === 'ml' ? 'ml' : 'g', piece: Number(p.piece) || 0, sourceType: 'vkusvill', sourceRef: 'https://vkusvill.ru/goods/' + p.id + '/', source: 'ВкусВилл · цифры подтверждены пользователем, сверьте с упаковкой', ...Object.fromEntries(['kcal', 'protein', 'fat', 'carbs'].map(k => [k, Number(p[k])])) };
    if (!s.foods.some(f => f.id === product.id)) s.foods.push(product);
    result = { food: product, existed: false };
  } else if (action === 'food.add') {
    const old = s.foods.find(f => f.name.toLowerCase() === p.name.toLowerCase() && (f.brand || '') === (p.brand || ''));
    const product = old || { id: Date.now(), kind: 'food', name: p.name, brand: p.brand || '', barcode: p.barcode || '', preparation: p.preparation || 'as_sold', revision: 1, reviewStatus: 'unverified', unit: p.unit === 'ml' ? 'ml' : 'g', source: 'Демо: данные с этикетки', ...Object.fromEntries(['kcal', 'protein', 'fat', 'carbs'].map(k => [k, Number(p[k])])) };
    if (!old) s.foods.push(product); result = { food: product, existed: !!old };
  } else fail(404, 'Нет демо-данных для ' + action);
  if (p.requestId) s.operations[p.requestId] = copy(result);
  localStorage.setItem(key, JSON.stringify(s));
  return copy(result);
}
