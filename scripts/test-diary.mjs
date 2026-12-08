import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import React from 'react';
import renderer, { act } from 'react-test-renderer';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { totalEntries, withPending, DIARY_MEALS, today, shiftDay, mealNow, dayVerdict } from '../src/nutrition/diary-model.js';
import { palmSnapshot, palmNorm, palmUnit, palmCount } from '../src/nutrition/legacy-palm.js';

const food = { kind: 'food', id: 1, name: 'Йогурт', kcal: 70, protein: 8, fat: 2, carbs: 5, unit: 'g' };
test('КБЖУ: граммы и порции используют разные базы расчёта', () => {
  const t = totalEntries([{ product: food, amount: 150 }, { product: { ...food, unit: 'portion', kcal: 400 }, amount: .5 }]);
  assert.equal(t.kcal, 305);
});
test('очередь не удваивает подтверждённое; чужой день не подмешивается', () => {
  const day = { day: '2026-10-17', entries: [{ requestId: 'one', product: food, amount: 100 }], complete: true };
  const writes = [
    { kind: 'diaryEntry', params: { requestId: 'one', day: day.day, preview: food, amount: 100 } },
    { kind: 'diaryEntry', params: { requestId: 'two', day: day.day, preview: food, amount: 50 }, error: 'Проверьте продукт' },
    { kind: 'diaryEntry', params: { requestId: 'other', day: '2026-10-18', preview: food, amount: 200 } },
  ];
  const result = withPending(day, writes);
  assert.equal(result.entries.length, 2);
  assert.equal(result.totals.kcal, 105);
  assert.equal(result.complete, false);
  assert.equal(result.entries[1].error, 'Проверьте продукт');
});

const stubs = {
  api: `export const apiPublic=(a,p)=>globalThis.__diary.read(a,p); export const apiStale=(a,p)=>({data:null,promise:globalThis.__diary.read(a,p)}); export const apiMutate=(a,p)=>globalThis.__diary.mutate(a,p);`,
  gestures: `export const useBackGesture=()=>{};`,
  offline: `export const localWrites=async()=>[]; export const onWritesChange=()=>()=>{}; export const queueWrite=async(k,p)=>{globalThis.__diary.queued.push({kind:k,params:p})}; export const isOffline=e=>e?.code===0; export const dropWrite=async()=>{};`,
  account: `export const offlineAccount=()=> 'unit-account';`,
  ui: `import React from 'react'; export const Section=({children})=><section>{children}</section>;export const Panel=({children})=><div>{children}</div>;export const Note=({children})=><aside>{children}</aside>;export const Loading=()=> <div>Загрузка</div>;export const Sheet=({title,children})=><section role="dialog"><h2>{title}</h2>{children}</section>;export const Switch=({children})=><label>{children}</label>;export const formatNumber=n=>String(n);export const useEdgeFade=()=>'';export const plural=(n,a,b,c)=>n%10===1&&n%100!==11?a:n%10>=2&&n%10<=4&&(n%100<12||n%100>14)?b:c;export const Qty=({value,unit})=><span>{value}{unit?' '+unit:''}</span>;export const BackButton=({label,onClick})=><button aria-label={'Назад: '+label} onClick={onClick}>{label}</button>;export const Segmented=({items,value,onChange,label})=><div role="radiogroup" aria-label={label}>{items.map(i=><button key={i.value} role="radio" aria-checked={i.value===value} onClick={()=>onChange(i.value)}>{i.label}</button>)}</div>;export const Chips=({items,value,onChange,label})=><div role="tablist" aria-label={label}>{items.map(i=><button key={i.value} role="tab" aria-selected={i.value===value} onClick={()=>onChange(i.value)}>{i.label}</button>)}</div>;`,
  icons: `import React from 'react';const I=()=> <i/>; export const IconExternal=I,IconArrowDown=I,IconCart=I,IconRefresh=I,IconPlus=I,IconMinus=I,IconClose=I,IconHeart=I,IconCopy=I,IconTrash=I,IconChevron=I,IconGear=I,IconNutrition=I,IconCheck=I,IconSearch=I,IconCamera=I,IconBarcode=I,IconSliders=I,IconScan=I,IconAlert=I,IconStar=I,IconHelp=I;`,
  // Смахивание и «Вернуть» — свои модули с проверками; здесь удаление уходит сразу, чтобы видеть вызов сервера.
  SwipeRow: `import React from 'react'; export default ({children,onDelete,label,disabled})=><div data-swipe={label} data-disabled={disabled?'1':''}><button aria-label={label} onClick={onDelete}>x</button>{children}</div>;`,
  pendingDelete: `export const usePendingDelete=(commit,{onDone,onError}={})=>({remove:(id,payload)=>{globalThis.__diary.removed.push(id);Promise.resolve(commit(payload)).then(()=>onDone&&onDone(payload),e=>onError&&onError(e));},hidden:()=>false,bar:null,flush(){}});`,
};
// «+» нижнего меню: requestQuick — из той же сборки, что и дневник (одна очередь запросов)
const bundle = await build({ stdin: { contents: "export { setRights } from './src/rights.js'; export * from './src/nutrition/Diary.jsx'; export { default } from './src/nutrition/Diary.jsx'; export { ProductPicker } from './src/nutrition/ProductPicker.jsx'; export { requestQuick } from './src/quick-actions.js'; export { DishDeck } from './src/nutrition/IdeasParts.jsx'; export { Recipes } from './src/nutrition/Recipes.jsx';", resolveDir: process.cwd(), loader: 'js' }, bundle: true, write: false, format: 'cjs', platform: 'node', external: ['react'], logLevel: 'silent', plugins: [{ name: 'diary-stubs', setup(b) {
  b.onResolve({ filter: /\/(api|gestures|ui|icons|offline-writes|offline-account|SwipeRow|pendingDelete)\.(js|jsx)$/ }, a => ({ path: ({ 'offline-writes': 'offline', 'offline-account': 'account' })[a.path.split('/').at(-1).split('.')[0]] || a.path.split('/').at(-1).split('.')[0], namespace: 'stub' }));
  b.onLoad({ filter: /.*/, namespace: 'stub' }, a => ({ contents: stubs[a.path], loader: 'jsx' }));
  b.onLoad({ filter: /[\\/]nutrition[\\/]match\.js$/ }, a => ({ contents: readFileSync(a.path, 'utf8').replace('export function planVariants(likedIds, target, { limit = 6, prefer = null } = {}) {', 'export function planVariants(likedIds, target, { limit = 6, prefer = null } = {}) { globalThis.__diary.planCalls = (globalThis.__diary.planCalls || 0) + 1;'), loader: 'js' }));
  b.onLoad({ filter: /\.css$/ }, () => ({ contents: '', loader: 'js' }));
} }] });
const module = { exports: {} };
vm.runInThisContext('(function(require,module,exports){' + bundle.outputFiles[0].text + '\n})')(createRequire(import.meta.url), module, module.exports);
const { setRights, ProductPicker, useDiaryResource, DiaryEntryForm, default: NutritionDiary, requestQuick, DishDeck, Recipes } = module.exports;
globalThis.window = { addEventListener() {}, removeEventListener() {} };
globalThis.document = { activeElement: null, addEventListener() {}, removeEventListener() {} };
globalThis.__diary = { queued: [], removed: [] };
test('поздний ответ прошлого дня не заменяет открытый день', async () => {
  const pending = new Map();
  __diary.read = (_a, p) => new Promise(resolve => pending.set(p.day, resolve));
  const Probe = ({ day }) => { const r = useDiaryResource('diary.get', { day }); return React.createElement('span', null, r.data?.day || 'loading'); };
  let tree;
  await act(async () => { tree = renderer.create(React.createElement(Probe, { day: '2026-10-16' })); });
  await act(async () => tree.update(React.createElement(Probe, { day: '2026-10-17' })));
  await act(async () => pending.get('2026-10-17')({ day: '2026-10-17' }));
  await act(async () => pending.get('2026-10-16')({ day: '2026-10-16' }));
  assert.equal(tree.toJSON().children[0], '2026-10-17');
  tree.unmount();
});
test('новая еда при потере ответа сохраняется в очереди с тем же requestId', async () => {
  let sent, saved;
  __diary.mutate = async (a, p) => { sent = { action: a, params: p }; throw Object.assign(new Error('Нет связи'), { code: 0 }); };
  __diary.queued = [];
  let tree;
  await act(async () => { tree = renderer.create(React.createElement(DiaryEntryForm, { product: food, day: '2026-10-17', meal: 'dinner', onClose() {}, onSaved: text => { saved = text; } })); });
  await act(async () => tree.root.findByType('form').props.onSubmit({ preventDefault() {} }));
  assert.equal(__diary.queued[0].params.requestId, sent.params.requestId);
  assert.equal(__diary.queued[0].params.meal, 'dinner');
  assert.equal(__diary.queued[0].params.preview.name, 'Йогурт');
  assert.ok(saved.includes('телефоне'));
  tree.unmount();
});
test('отказ сервера не маскируется как сохранение без сети', async () => {
  let saved = false;
  __diary.mutate = async () => { throw Object.assign(new Error('Конфликт записи'), { code: 409 }); };
  __diary.queued = [];
  let tree;
  await act(async () => { tree = renderer.create(React.createElement(DiaryEntryForm, { product: food, onClose() {}, onSaved() { saved = true; } })); });
  await act(async () => tree.root.findByType('form').props.onSubmit({ preventDefault() {} }));
  assert.equal(saved, false); assert.equal(__diary.queued.length, 0);
  assert.ok(JSON.stringify(tree.toJSON()).includes('Конфликт записи'));
  tree.unmount();
});
test('«Удалить запись» в форме не трогает сервер сам — отдаёт запись родителю (FT-642)', async () => {
  let removed = null, mutated = 0;
  __diary.mutate = async () => { mutated++; };
  const entry = { id: 7, revision: 2, day: '2026-10-17', meal: 'lunch', amount: 120, product: food };
  let tree;
  await act(async () => { tree = renderer.create(React.createElement(DiaryEntryForm, { entry, onClose() {}, onSaved() {}, onRemove: e => { removed = e; } })); });
  const buttons = tree.root.findAllByType('button').filter(b => Array.isArray(b.props.children) && b.props.children.includes(' Удалить запись'));
  assert.equal(buttons.length, 1);
  await act(async () => buttons[0].props.onClick());
  assert.equal(removed.id, 7); assert.equal(mutated, 0);
  tree.unmount();
});
test('питание: три вкладки и ⚙︎, удаление записи из листа с revision, «План меню» — кнопка в итоге', async () => {
  const calls = [];
  __diary.read = async (a, p) => a === 'diary.get' ? { day: p.day, entries: [{ id: 7, revision: 2, day: p.day, meal: 'lunch', amount: 120, product: food }], totals: totalEntries([{ product: food, amount: 120 }]), targets: { kcal: 2000, protein: 100, fat: 60, carbs: 250 }, complete: false, waterMl: 0, comment: '', revision: 1 } : { products: [] };
  __diary.mutate = async (a, p) => { calls.push([a, p]); return {}; };
  __diary.removed = [];
  let planned = null, tree;
  await act(async () => { tree = renderer.create(React.createElement(NutritionDiary, { onPlan: p => { planned = p; } })); });
  await act(async () => { await new Promise(r => setTimeout(r, 0)); });
  const tabs = tree.root.findAllByProps({ role: 'tab' }).map(t => t.props.children);
  assert.deepEqual(tabs, ['Дневник', 'Меню', 'Итоги']);
  assert.equal(tree.root.findAllByProps({ 'aria-label': 'Настройки питания' }).length, 1, '«Ещё» — шестерёнкой');
  // FT-744: из итога — одна ссылка «Что съесть на …» во вкладку «Рецепты»,
  // подбор из холодильника и «Перекус, который влезет» — строками там
  const next = tree.root.findAllByType('button').find(b => b.props.className === 'diary-next');
  assert.ok(next, 'ссылка «Что съесть на остаток» в итоге дня');
  await act(async () => next.props.onClick());
  await act(async () => tree.root.findByProps({ 'aria-label': 'Настройки меню' }).props.onClick());
  assert.match(screen(tree), /Перекус, который влезет/);
  await act(async () => tree.root.findAll(n => typeof n.type === 'function' && n.type.name === 'Sheet')[0].props.onClose());
  assert.equal(tree.root.findAllByProps({ 'aria-label': 'Из того, что есть дома: открыть холодильник' }).length, 0);
  await act(async () => tree.root.findAllByProps({ role: 'tab' }).find(t => t.props.children === 'Дневник').props.onClick());
  // Макет 20.11: еда — плашками; нажать → лист записи → «Удалить запись»
  await act(async () => tree.root.findByProps({ 'aria-label': 'Изменить: Йогурт' }).props.onClick());
  const del = tree.root.findAllByType('button').find(b => Array.isArray(b.props.children) && b.props.children.includes(' Удалить запись'));
  await act(async () => del.props.onClick());
  await act(async () => { await new Promise(r => setTimeout(r, 0)); });
  assert.deepEqual(__diary.removed, [7]);
  assert.equal(calls[0][0], 'diary.entry.remove'); assert.equal(calls[0][1].id, 7); assert.equal(calls[0][1].revision, 2);
  tree.unmount();
});

// План трёх разборов: «Ладонь» и итог дня
test('«Ладонь»: норма в порциях из нормы КБЖУ, подписи порций, счёт по группам', async () => {
  const { palmNorm, palmCount, palmUnit, PALM } = await import('../src/nutrition/legacy-palm.js');
  assert.equal(palmNorm(null), null);
  assert.equal(palmNorm({ kcal: 0 }), null);
  // 1800 ккал, Б 120 / Ж 60 / У 200: 5 ладоней, 8 горстей, (60 − 20) / 9 ≈ 4 пальца, овощей 5
  assert.deepEqual(palmNorm({ kcal: 1800, protein: 120, fat: 60, carbs: 200 }), { protein: 5, carbs: 8, fat: 4, veg: 5 });
  assert.deepEqual(palmNorm({ kcal: 1200, protein: 20, fat: 10, carbs: 10 }), { protein: 2, carbs: 1, fat: 1, veg: 4 });
  assert.equal(palmUnit('protein', 1), 'ладонь');
  assert.equal(palmUnit('protein', 1.5), 'ладони');
  assert.equal(palmUnit('carbs', 5), 'горстей');
  assert.equal(palmUnit('fat', 2), 'больших пальца');
  const entries = [{ amount: 1.5, product: { kind: 'palm', id: 'protein' } }, { amount: 1, product: { kind: 'palm', id: 'protein' } }, { amount: 100, product: food }];
  assert.deepEqual(palmCount(entries), { protein: 2.5, carbs: 0, fat: 0, veg: 0 });
  assert.equal(totalEntries([{ amount: 2, product: { ...PALM.protein, unit: 'portion' } }]).kcal, 270);
});
test('итог дня: в пределах 10 % — норма, меньше и больше — со словами', async () => {
  const { dayVerdict, mealNow } = await import('../src/nutrition/diary-model.js');
  assert.equal(dayVerdict(1700, 1800).tone, 'good');
  assert.equal(dayVerdict(1000, 1800).tone, 'under');
  assert.match(dayVerdict(2200, 1800).text, /на 400 ккал/);
  assert.equal(dayVerdict(500, 0).tone, 'neutral');
  assert.equal(mealNow(8), 'breakfast'); assert.equal(mealNow(13), 'lunch'); assert.equal(mealNow(19), 'dinner'); assert.equal(mealNow(23), 'snack');
});

// Проверка плана трёх разборов (21.10.2026): «+» нижнего меню, правка записей «ладонью» и «примерно», дневник глазами тренера
const settle = () => act(async () => { await new Promise(r => setTimeout(r, 0)); });
const textOf = node => node === null || node === undefined || typeof node === 'boolean' ? '' : typeof node === 'string' || typeof node === 'number' ? String(node) : Array.isArray(node) ? node.map(textOf).join(' ') : node.children !== undefined ? textOf(node.children) : node.props ? textOf(node.props.children) : '';
const screen = tree => textOf(tree.toJSON()).replace(/\s+/g, ' ');
const buttonsText = tree => tree.root.findAllByType('button').map(b => textOf(b.props.children).replace(/\s+/g, ' ').trim()).filter(Boolean);
const dialogTitle = tree => { const d = tree.root.findAll(n => n.type === 'section' && n.props.role === 'dialog'); return d.length ? textOf(d.at(-1).findByType('h2').props.children) : ''; };
const mealLabel = id => DIARY_MEALS.find(m => m.id === id).label;
const dayAnswer = (p, { entries = [], settings, targets = { kcal: 2000, protein: 100, fat: 60, carbs: 250 }, complete = false } = {}) => ({ day: p.day, entries, totals: totalEntries(entries), targets, complete, waterMl: 0, comment: '', revision: 1, ...(settings ? { settings } : {}) });
async function mountDiary(props = {}, opts = {}) {
  __diary.read = async (a, p) => a === 'diary.get' ? dayAnswer(p, opts) : { products: [] };
  let tree;
  await act(async () => { tree = renderer.create(React.createElement(NutritionDiary, props)); });
  await settle();
  return tree;
}
const palmEntry = { id: 11, revision: 1, day: today(), meal: 'lunch', amount: 1.5, product: palmSnapshot('protein') };
const quickEntry = { id: 12, revision: 1, day: today(), meal: 'dinner', amount: 2, product: { kind: 'quick', id: 'q1', name: 'Бизнес-ланч', kcal: 600, protein: 20, fat: 20, carbs: 70, unit: 'portion', approx: true, source: 'Только калории · примерно' } };

test('«+» → «Еда» до открытия дневника: при показе — «Добавить еду» на приём по часам; «Вода» — +250 мл; у тренера запрос не берётся', async () => {
  const calls = [];
  __diary.mutate = async (a, p) => { calls.push([a, p]); return {}; };
  requestQuick('food');
  let tree = await mountDiary({});
  assert.equal(dialogTitle(tree), 'Добавить еду · ' + mealLabel(mealNow()));
  tree.unmount();
  requestQuick('water');
  tree = await mountDiary({});
  await settle();
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'diary.day.save'); assert.equal(calls[0][1].waterDelta, 250); assert.equal(calls[0][1].day, today());
  assert.match(screen(tree), /Вода: \+250 мл\./);
  assert.equal(dialogTitle(tree), '', 'вода — без листа');
  tree.unmount();
  // Тренер в карточке клиента запрос не берёт — он остаётся дневнику клиента
  requestQuick('food');
  tree = await mountDiary({ clientRow: 5, readOnly: true });
  assert.equal(dialogTitle(tree), '');
  assert.equal(calls.length, 1);
  tree.unmount();
  tree = await mountDiary({});
  assert.match(dialogTitle(tree), /^Добавить еду · /);
  tree.unmount();
});

// Плашку анкеты («Норма ещё не посчитана») дневник рисует только без нормы дня:
// норму мог назначить тренер — тогда плашка рядом с «из 2 000 ккал» только путает.
test('плашка анкеты: с нормой от тренера не показывается, без нормы — показывается', async () => {
  const notice = React.createElement('p', { className: 'survey-notice' }, 'Норма ещё не посчитана');
  let tree = await mountDiary({ notice });
  assert.doesNotMatch(screen(tree), /Норма ещё не посчитана/);
  tree.unmount();
  tree = await mountDiary({ notice }, { targets: {} });
  assert.match(screen(tree), /Норма ещё не посчитана/);
  tree.unmount();
});

// Сервер принимает порции ладонью от 0,5 до 10 шагом 0,5 (diary-handlers.js); форма должна отказать сама, не ждать ответа.
// Пока открывается общая DiaryEntryForm с пределом «до 30 порций» — тест красный до правки Diary.jsx.
test('старые записи ладонью видны только для чтения', async () => {
  const calls = [];
  __diary.mutate = async (a, p) => { calls.push([a, p]); return {}; };
  const tree = await mountDiary({}, { entries: [palmEntry] });
  assert.match(screen(tree), /1\.5 ладони · примерно/);
  const button = tree.root.findByProps({ 'aria-label': 'Изменить: Белок · ладонь' });
  assert.equal(button.props.disabled, true);
  await act(async () => button.props.onClick());
  assert.equal(tree.root.findAllByType('form').length, 0);
  assert.equal(calls.length, 0);
  tree.unmount();
});

test('«примерная» запись («Только калории»): правка открывает общую форму с «Количество порций» — текущее поведение', async () => {
  const tree = await mountDiary({}, { entries: [quickEntry] });
  const text = screen(tree);
  assert.match(text, /примерно · ×2/);
  assert.match(text, /≈ 1200 ккал/);
  assert.match(text, /≈ 1200 ккал на глаз/);
  await act(async () => tree.root.findByProps({ 'aria-label': 'Изменить: Бизнес-ланч' }).props.onClick());
  assert.equal(dialogTitle(tree), 'Изменить запись');
  assert.equal(tree.root.findAll(n => n.type === 'span' && n.props.className === 'field__label' && n.props.children === 'Количество порций').length, 1);
  assert.equal(tree.root.findAll(n => n.type === 'input' && n.props.id === 'diary-amount')[0].props.value, '2');
  tree.unmount();
});

test('FT-839: тренер видит старые записи и норму приёма, завершения и режима Ладонь нет', async () => {
  const entries = [quickEntry, palmEntry, { id: 13, revision: 1, day: today(), meal: 'breakfast', amount: 100, product: food }];
  const tree = await mountDiary({ clientRow: 5, readOnly: true }, { entries, settings: { mode: 'palm', meals: { breakfast: 25, lunch: 35, dinner: 30, snack: 10 }, chosen: true } });
  const text = screen(tree);
  assert.match(text, /примерно · ×2/);
  assert.match(text, /1\.5 ладони · примерно/);
  assert.equal(tree.root.findAll(n => n.type === 'div' && n.props.className === 'palm-summary').length, 0, 'старый режим больше не меняет дневник');
  assert.match(text, /≈ 1403 ккал на глаз/);
  assert.match(text, /Ужин 1200 \/ 600/, 'перебор по приёму — полоской');
  assert.match(text, /Завтрак 70 \/ 500/, 'норма завтрака — 25 % от 2000');
  assert.doesNotMatch(text, /Клиент ещё не завершил этот день/);
  let buttons = buttonsText(tree);
  assert.doesNotMatch(buttons.join(' | '), /Завершить день|Дописать|Как считать|Добавить еду|Отметить порции|Повторить еду|\+ 250 мл/);
  assert.ok(buttons.includes('Назначить цель') && buttons.includes('Сохранить комментарий'), 'тренер назначает цель и пишет комментарий');
  assert.equal(tree.root.findAllByProps({ 'aria-label': 'Добавить в завтрак' }).length, 0);
  assert.equal(tree.root.findByProps({ 'aria-label': 'Изменить: Йогурт' }).props.disabled, true, 'записи клиента тренер не правит');
  await act(async () => tree.root.findByProps({ 'aria-label': 'Настройки питания' }).props.onClick());
  buttons = buttonsText(tree);
  assert.ok(tree.root.findAllByProps({ 'aria-label': 'Норма по приёмам' }).length);
  assert.doesNotMatch(buttons.join(' | '), /Как считать еду/);
  await act(async () => tree.root.findAllByProps({ role: 'tab' }).find(t => t.props.children === 'Итоги').props.onClick());
  assert.ok(tree.root.findAllByProps({ 'aria-label': 'Совет: Как читать этикетку' }).length, 'советы — кружками в «Идеях»');
  tree.unmount();
});

test('границы: итог ровно на 10 % — норма; приём по часам — 11, 16, 21; «Ладонь» — пределы нормы, склонения, счёт', () => {
  assert.equal(dayVerdict(1620, 1800).tone, 'good'); assert.equal(dayVerdict(1619, 1800).tone, 'under');
  assert.equal(dayVerdict(1980, 1800).tone, 'good'); assert.equal(dayVerdict(1981, 1800).tone, 'over');
  assert.match(dayVerdict(1619, 1800).text, /на 181 ккал/); assert.match(dayVerdict(1981, 1800).text, /на 181 ккал/);
  assert.equal(dayVerdict(0, 1800).tone, 'under');
  assert.equal(dayVerdict(100, NaN).tone, 'neutral'); assert.equal(dayVerdict(100, -5).tone, 'neutral'); assert.equal(dayVerdict(100, undefined).tone, 'neutral');
  assert.deepEqual([0, 10, 11, 15, 16, 20, 21, 23].map(mealNow), ['breakfast', 'breakfast', 'lunch', 'lunch', 'dinner', 'dinner', 'snack', 'snack']);
  // Норма в порциях: пределы 2–10 ладоней, 1–12 горстей, 1–10 пальцев; овощей — не меньше ладоней
  assert.deepEqual(palmNorm({ kcal: 3000, protein: 400, fat: 200, carbs: 600 }), { protein: 10, carbs: 12, fat: 10, veg: 10 });
  assert.deepEqual(palmNorm({ kcal: 1500, protein: 100, fat: 10, carbs: 150 }), { protein: 4, carbs: 6, fat: 1, veg: 4 }, 'жира меньше, чем с белком, — всё равно один палец');
  assert.deepEqual(palmNorm({ kcal: '1800', protein: '120' }), { protein: 5, carbs: 1, fat: 1, veg: 5 }, 'строки с сервера и пустые поля');
  assert.equal(palmNorm({ kcal: -1 }), null); assert.equal(palmNorm(undefined), null);
  assert.deepEqual([1, 2, 5, 11, 21, 2.5, 0.5].map(k => palmUnit('protein', k)), ['ладонь', 'ладони', 'ладоней', 'ладоней', 'ладонь', 'ладони', 'ладони']);
  assert.deepEqual([1, 3, 7].map(k => palmUnit('veg', k)), ['кулак', 'кулака', 'кулаков']);
  assert.deepEqual([palmUnit('carbs', 1), palmUnit('fat', 1), palmUnit('fat', 5)], ['горсть', 'большой палец', 'больших пальцев']);
  assert.deepEqual(palmCount([{ amount: '2', product: { kind: 'palm', id: 'veg' } }, { amount: 1, product: { kind: 'palm', id: 'sugar' } }, { amount: 3 }, { amount: 'x', product: { kind: 'palm', id: 'fat' } }]), { protein: 0, carbs: 0, fat: 0, veg: 2 });
  assert.deepEqual(palmSnapshot('veg'), { kind: 'palm', id: 'veg', name: 'Овощи · кулак', kcal: 25, protein: 1.5, fat: 0, carbs: 5, unit: 'portion', approx: true, source: 'Ладонь · примерно' });
});

// Углеводы по дням тренировок (FT-709): цель дня с пояснением, «Рецепты» по дню, переключатель тренера
const carbDay = { kind: 'train', at: '18:00', source: 'calendar', percent: 20, base: { kcal: 2000, protein: 100, fat: 60, carbs: 250 } };
const carbDishes = [
  { kind: 'dish', id: 'kasha', name: 'Каша с бананом', meal: 'завтрак', kcal: 400, protein: 12, fat: 8, carbs: 70, unit: 'portion' },
  { kind: 'dish', id: 'omlet', name: 'Омлет с сыром', meal: 'завтрак', kcal: 400, protein: 28, fat: 30, carbs: 5, unit: 'portion' },
];
const carbRead = async (a, p) => a === 'diary.get' ? { ...dayAnswer(p, { targets: { kcal: 2000, protein: 100, fat: 47, carbs: 300 } }), carbDay } : { products: carbDishes };
test('углеводы по дням: клиент видит цель дня с пояснением, «Рецепты» сначала с углеводами и строкой почему', async () => {
  __diary.read = carbRead;
  let tree;
  await act(async () => { tree = renderer.create(React.createElement(NutritionDiary, {})); });
  await settle();
  assert.match(screen(tree), /День тренировки: углеводов на 20 % больше, жиров меньше — калории и белок те же\./);
  assert.match(screen(tree), /углеводы 0 \/ 300 г/, 'цель дня — уже со сдвигом');
  await act(async () => tree.root.findAllByProps({ role: 'tab' }).find(t => t.props.children === 'Меню').props.onClick());
  await settle();
  // Подбор сохраняет предпочтение углеводов, условия доступны в настройках меню.
  const deck = () => screen(tree);
  assert.match(deck(), /Каша с бананом/);
  assert.doesNotMatch(deck(), /Омлет с сыром/, 'в день тренировки по умолчанию — блюда с углеводами');

  await act(async () => tree.root.findAll(n => n.type === 'button' && n.props['aria-label'] === 'Настройки меню')[0].props.onClick());
  assert.match(screen(tree), /Сегодня тренировка в 18:00 — больше углеводов, особенно в перекус до неё и в ужин после\./);
  assert.match(screen(tree), /Углеводов много/);
  await act(async () => tree.root.findAll(n => n.type === 'button' && n.props.children === 'Любые')[0].props.onClick());
  assert.match(deck(), /Омлет с сыром/);
  tree.unmount();
});
test('углеводы по дням: тренер открывает цель с базовыми цифрами, видит дни и отправляет процент', async () => {
  const calls = [];
  __diary.read = carbRead;
  __diary.mutate = async (a, p) => { calls.push([a, p]); return {}; };
  let tree;
  await act(async () => { tree = renderer.create(React.createElement(NutritionDiary, { clientRow: 5, readOnly: true })); });
  await settle();
  await act(async () => tree.root.findAll(n => n.type === 'button' && textOf(n.props.children) === 'Назначить цель')[0].props.onClick());
  const text = screen(tree);
  assert.match(text, /Углеводы по дням тренировок/);
  assert.match(text, /День тренировки: У 300 г · Ж 38 г/, 'предпросмотр из базовой цели 250 г, а не из цели дня');
  assert.match(text, /День отдыха: У 200 г · Ж 82 г/);
  await act(async () => tree.root.findAll(n => n.type === 'button' && n.props.children?.join?.('') === '±10 %')[0].props.onClick());
  await act(async () => tree.root.findByType('form').props.onSubmit({ preventDefault() {} }));
  const [action, params] = calls.find(c => c[0] === 'diary.target.save');
  assert.equal(action, 'diary.target.save');
  assert.equal(params.carbCycle, 10);
  assert.equal(Number(params.targets.carbs), 250, 'уходит базовая цель, не цель дня');
  tree.unmount();
});


test('FT-840: пустой приём повторяет вчера одним нажатием без листа подтверждения', async () => {
  const calls = [];
  __diary.read = async (action, params) => action === 'diary.get' ? dayAnswer(params, { entries: params.day === shiftDay(today(), -1) ? [{ id: 'yesterday', product: food, amount: 100, meal: 'breakfast' }] : [] }) : { products: [] };
  __diary.mutate = async (action, params) => { calls.push({ action, params }); return {}; };
  let tree;
  await act(async () => { tree = renderer.create(React.createElement(NutritionDiary, {})); });
  await settle();
  const repeat = tree.root.findAllByType('button').find(button => textOf(button.props.children) === 'Как вчера?');
  assert.ok(repeat);
  await act(async () => repeat.props.onClick());
  assert.equal(calls.length, 1);
  assert.equal(calls[0].action, 'diary.copy');
  assert.equal(calls[0].params.fromMeal, 'breakfast');
  assert.equal(calls[0].params.toMeal, 'breakfast');
  assert.equal(calls[0].params.fromDay, shiftDay(today(), -1));
  assert.equal(calls[0].params.skipArchived, true);
  assert.equal(dialogTitle(tree), '');
  tree.unmount();
});

test('FT-840: единый лист и отдельное согласие на описание; AI не записывает еду без проверки', async () => {
  const calls = [];
  let agreed = false;
  __diary.read = async (action, params) => action === 'diary.get' ? { ...dayAnswer(params), photo: true, photoConsent: true, descriptionConsent: agreed, descriptionConsentVersion: '2026-12-02' } : { products: [] };
  const part = { name: 'Гречка варёная', search: 'гречка', grams: 200, per100: { kcal: 110, protein: 4, fat: 1, carbs: 21 }, match: null, options: [] };
  __diary.mutate = async (action, params) => {
    calls.push({ action, params });
    if (action === 'diary.description.consent') { agreed = true; return { consent: true }; }
    if (action === 'diary.describe') return { id: 840, source: 'description', kind: 'dish', items: [{ ...part, ingredients: [part] }], note: '', utensil: false, angle: 'unknown' };
    return {};
  };
  let tree;
  await act(async () => { tree = renderer.create(React.createElement(NutritionDiary, {})); });
  await settle();
  await act(async () => tree.root.findByProps({ className: 'nt-add nt-add--unified' }).findByType('button').props.onClick());
  assert.match(dialogTitle(tree), /^Добавить еду/);
  assert.ok(buttonsText(tree).includes('Мои блюда'));
  assert.ok(buttonsText(tree).includes('Новый продукт'));
  assert.ok(buttonsText(tree).includes('Только калории'));
  await act(async () => tree.root.findAllByType('button').find(button => textOf(button.props.children) === 'Описать словами').props.onClick());
  assert.equal(dialogTitle(tree), 'Описание еды · AI');
  const allow = () => tree.root.findAllByType('button').find(button => textOf(button.props.children) === 'Разрешить и описать');
  assert.equal(allow().props.disabled, true);
  await act(async () => tree.root.findByProps({ type: 'checkbox' }).props.onChange({ target: { checked: true } }));
  await act(async () => allow().props.onClick());
  assert.equal(dialogTitle(tree), 'Описать еду');
  await act(async () => tree.root.findByType('textarea').props.onChange({ target: { value: 'Гречка 200 г' } }));
  await act(async () => tree.root.findByType('form').props.onSubmit({ preventDefault() {} }));
  await settle();
  assert.match(dialogTitle(tree), /AI-распознавание/);
  assert.ok(tree.root.findAll(node => node.type === 'input' && node.props.value === 'Гречка варёная').length);
  assert.doesNotMatch(screen(tree), /Сделать снимок|Выбрать фото/);
  assert.equal(calls.filter(call => call.action === 'diary.entry.save').length, 0);
  tree.unmount();
});


test('FT-840: поздний ответ повтора не закрывает уже открытый лист добавления', async () => {
  let finish;
  __diary.read = async (action, params) => action === 'diary.get' ? dayAnswer(params, { entries: params.day === shiftDay(today(), -1) ? [{ id: 'yesterday-late', product: food, amount: 100, meal: 'breakfast' }] : [] }) : { products: [] };
  __diary.mutate = async () => new Promise(resolve => { finish = resolve; });
  let tree;
  await act(async () => { tree = renderer.create(React.createElement(NutritionDiary, {})); });
  await settle();
  const repeat = tree.root.findAllByType('button').find(button => textOf(button.props.children) === 'Как вчера?');
  await act(async () => { void repeat.props.onClick(); });
  await act(async () => tree.root.findByProps({ className: 'nt-add nt-add--unified' }).findByType('button').props.onClick());
  const title = dialogTitle(tree);
  assert.match(title, /^Добавить еду/);
  await act(async () => finish({ copied: 1 }));
  await settle();
  assert.equal(dialogTitle(tree), title);
  tree.unmount();
});


test('FT-841 ревью #1: поиск меню зависит от данных, а не ссылок и действий листа', async () => {
  const { RECIPES, FOOD } = await import('../src/nutrition/recipes.js');
  const catalog = { dishes: RECIPES, foods: Object.entries(FOOD).map(([name, f]) => ({ name, ...f })) };
  __diary.read = async () => catalog;
  __diary.planCalls = 0;
  const rows = RECIPES.map(r => ({ id: r.id, kind: 'dish', name: r.name, meal: r.meal, ...r.per }));
  const targets = { kcal: 2000, protein: 120, fat: 70, carbs: 230 };
  let tree;
  const props = (extra = {}) => ({ rows, targets, remaining: 1000, day: '2026-12-03', storageScope: 'test:self', onAdd() {}, ...extra });
  try {
    await act(async () => { tree = renderer.create(React.createElement(Recipes, props())); });
    await act(async () => tree.root.findAllByProps({ role: 'tab' }).find(t => t.props.children === 'Неделя').props.onClick());
    await settle();
    const ready = __diary.planCalls;
    assert.ok(ready > 0, 'проверяется реальный planVariants, не заглушка');
    const dates = () => tree.root.findAllByProps({ role: 'tablist', 'aria-label': 'Дни меню' })[0].findAllByProps({ role: 'tab' });
    assert.equal(dates().length, 7);
    assert.equal(tree.root.findAllByProps({ className: 'nt-menu-week__day' }).length, 1);
    await act(async () => dates()[1].props.onClick());
    const secondDay = textOf(tree.root.findByProps({ className: 'nt-menu-week__day' }).props.children);
    await act(async () => dates()[0].props.onClick());
    await act(async () => tree.root.findAllByType('button').find(b => b.props['aria-label'] === 'Пересобрать день').props.onClick());
    await act(async () => dates()[1].props.onClick());
    assert.equal(textOf(tree.root.findByProps({ className: 'nt-menu-week__day' }).props.children), secondDay, 'пересборка первого дня сохраняет второй');

    assert.equal(__diary.planCalls, ready, 'смена показанного варианта не запускает поиск');
    await act(async () => tree.root.findAllByType('button').find(b => b.props['aria-label']?.startsWith('Список покупок')).props.onClick());
    await settle();
    assert.equal(__diary.planCalls, ready, 'открытие покупок не запускает поиск');
    const shopping = tree.root.findAll(n => typeof n.type === 'function' && n.type.name === 'MenuShopping')[0];
    await act(async () => shopping.props.onClose());
    assert.equal(__diary.planCalls, ready, 'закрытие покупок не запускает поиск');
    await act(async () => tree.update(React.createElement(Recipes, props({ rows: rows.map(r => ({ ...r })), targets: { ...targets } }))));
    assert.equal(__diary.planCalls, ready, 'равные данные в новых объектах не запускают поиск');
    await act(async () => tree.update(React.createElement(Recipes, props({ targets: { ...targets, kcal: 2100 } }))));
    assert.equal(__diary.planCalls, ready + 1, 'новая норма пересчитывает меню');
    await act(async () => tree.update(React.createElement(Recipes, props({ rows: rows.slice(1), targets: { ...targets, kcal: 2100 } }))));
    assert.equal(__diary.planCalls, ready + 2, 'изменённый доступный состав пересчитывает меню');
  } finally { await act(async () => tree?.unmount()); }
});

test('FT-842: общая карточка сохраняет выбранную порцию без сети с тем же requestId', async () => {
  __diary.queued = [];
  __diary.mutate = async () => { throw Object.assign(new Error('Нет связи'), { code: 0 }); };
  requestQuick('food');
  const tree = await mountDiary({});
  const picker = tree.root.findAll(n => Object.hasOwn(n.props, 'onShopPick') && Object.hasOwn(n.props, 'mealLine'))[0];
  assert.ok(picker);
  await act(async () => { await picker.props.onShopPick(food, 200, 'shop-offline-req', { day: today(), meal: 'dinner' }); });
  assert.equal(__diary.queued.length, 1);
  assert.equal(__diary.queued[0].params.requestId, 'shop-offline-req');
  assert.equal(__diary.queued[0].params.amount, 200);
  assert.equal(__diary.queued[0].params.meal, 'dinner');
  assert.match(screen(tree), /Сохранено на телефоне/);
  tree.unmount();
});


test('FT-842 ревью #1: Блюда и Мои блюда показывают объекты с названием и выбором', async () => {
  const dish = { kind: 'dish', id: 'dish-1', name: 'Творог с ягодами', kcal: 300, unit: 'portion' };
  const recipe = { kind: 'recipe', id: 'recipe-1', name: 'Мои сырники', kcal: 200, unit: 'g' };
  __diary.read = async () => ({ products: [food, dish, recipe] });
  let tree, picked;
  await act(async () => { tree = renderer.create(React.createElement(ProductPicker, { meal: 'lunch', onClose() {}, onPick(p) { picked = p; } })); });
  await settle();
  await act(async () => tree.root.findAllByType('button').find(b => b.props.role === 'radio' && textOf(b.props.children) === 'Блюда').props.onClick());
  await settle();
  assert.ok(tree.root.findAllByType('strong').some(n => textOf(n.props.children) === dish.name));
  assert.ok(!tree.root.findAllByType('strong').some(n => textOf(n.props.children) === food.name));
  await act(async () => tree.root.findAllByType('button').find(b => b.props['aria-label'] === 'Добавить ' + dish.name).props.onClick());
  assert.equal(picked.kind, 'dish');
  await act(async () => tree.root.findAllByType('button').find(b => textOf(b.props.children) === 'Мои блюда').props.onClick());
  await settle();
  assert.ok(tree.root.findAllByType('strong').some(n => textOf(n.props.children) === recipe.name));
  await act(async () => tree.root.findAllByType('button').find(b => b.props['aria-label'] === 'Добавить ' + recipe.name).props.onClick());
  assert.equal(picked.kind, 'recipe');
  tree.unmount();
});

test('FT-842: поиск замены корзины подставляет запрос и возвращает товар без записи еды', async () => {
  const product = { id: 185, name: 'Творог 5%, 400 г', price: 205 };
  const writes = [];
  __diary.read = async action => action === 'shop.search' ? { products: [product] } : { products: [] };
  __diary.mutate = async (...args) => writes.push(args);
  let tree, chosen;
  await act(async () => { tree = renderer.create(React.createElement(ProductPicker, { initialQuery: 'творог', onClose() {}, onCartPick: p => { chosen = p; } })); });
  await act(async () => { await new Promise(r => setTimeout(r, 600)); });
  assert.equal(tree.root.findAll(n => n.type === 'input' && n.props.value === 'творог').length, 1);
  const pick = tree.root.findAllByType('button').find(b => b.props['aria-label'] === 'Проверить: ' + product.name + ' · ВкусВилл');
  assert.ok(pick);
  await act(async () => pick.props.onClick());
  assert.equal(chosen.id, 185);
  assert.deepEqual(writes, []);
  assert.ok(!screen(tree).includes('Новый продукт'));
  tree.unmount();
});


test('FT-842 ревью #1: настройки недели и своих блюд ведут к подбору в Сейчас', async () => {
  let tree;
  try {
    await act(async () => { tree = renderer.create(React.createElement(Recipes, {
      rows: [], remaining: 0, targets: {}, day: '2026-12-04', storageScope: 'review',
      settingsOpen: true, onSettingsClose() {}, onAdd() {},
    })); });
    for (const name of ['Неделя', 'Мои блюда']) {
      await act(async () => tree.root.findAllByProps({ role: 'tab' }).find(t => t.props.children === name).props.onClick());
      assert.doesNotMatch(screen(tree), /Приём пищи|Калорийность порции/);
      const sheet = tree.root.findAll(n => typeof n.type === 'function' && n.type.name === 'Sheet')[0];
      assert.equal(sheet.props.done, 'Готово');
      await act(async () => tree.root.findAllByType('button').find(b => b.props.children === 'Подбор блюд в «Сейчас»').props.onClick());
      assert.match(screen(tree), /Приём пищи/);
      assert.equal(tree.root.findAllByProps({ role: 'tab' }).find(t => t.props.children === 'Сейчас').props['aria-selected'], true);
    }
  } finally { await act(async () => tree?.unmount()); }
});

test('FT-842 ревью #1: тариф без рецептов подписывает шестерёнку Настройки питания', async () => {
  let tree;
  try {
    await act(async () => setRights({ plus: false, sellDigital: true, features: { recipes: false } }));
    tree = await mountDiary({});
    await act(async () => tree.root.findAllByProps({ role: 'tab' }).find(t => t.props.children === 'Меню').props.onClick());
    assert.equal(tree.root.findAllByProps({ 'aria-label': 'Настройки меню' }).length, 0);
    const gear = tree.root.findByProps({ 'aria-label': 'Настройки питания' });
    await act(async () => gear.props.onClick());
    assert.match(screen(tree), /Настройки питания/);
    assert.equal(tree.root.findAll(n => typeof n.type === 'function' && n.type.name === 'Recipes').length, 0);
  } finally {
    await act(async () => tree?.unmount());
    await act(async () => setRights(null));
  }
});
