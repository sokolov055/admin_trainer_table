/**
 * Обзор клиента: первый экран, и единственный, куда заходят без вопроса.
 *
 * Проверяется предупреждение о конце пакета. Оно устроено так, чтобы
 * молчать, — и в этом вся сложность: плашка, висящая всегда, перестаёт
 * быть предупреждением, а не появившаяся вовремя означает, что человек
 * узнает о конце оплаты в тот день, когда пришёл заниматься.
 *
 * Экран собирается настоящий, с настоящим набором компонентов: подменены
 * только сеть и вибрация.
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { build } from 'esbuild';
import React from 'react';
import renderer, { act } from 'react-test-renderer';

/* ==========================================================================
 * Сборка экранов с подменённой сетью
 * ========================================================================== */

const output = await build({
  entryPoints: ['scripts/fixtures/overview-entry.js'],
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'node',
  external: ['react'],
  loader: { '.png': 'dataurl' },
  plugins: [{
    name: 'overview-stubs',
    setup(bundle) {
      bundle.onResolve({ filter: /useData\.js$/ }, () => ({ path: 'data', namespace: 'overview-test' }));
      bundle.onResolve({ filter: /[\\/]api\.js$/ }, () => ({ path: 'api', namespace: 'overview-test' }));
      bundle.onResolve({ filter: /telegram\.js$/ }, () => ({ path: 'telegram', namespace: 'overview-test' }));

      // Стили сюда приезжают за компанию с соседними экранами из того же
      // файла: обзор их не подключает, но живёт с ними под одной крышей.
      bundle.onResolve({ filter: /\.css$/ }, () => ({ path: 'styles', namespace: 'overview-test' }));

      bundle.onLoad({ filter: /.*/, namespace: 'overview-test' }, (args) => {
        if (args.path === 'styles') return { contents: '' };
        if (args.path === 'data') return {
          contents: `export const useData = (action, params) => globalThis.__overview.useData(action, params);`,
        };
        if (args.path === 'api') return {
          contents: `export const apiMutate = (action, params) => globalThis.__overview.apiMutate(action, params);
            export const apiOnce = async () => ({}); export const apiWait=()=>new Promise(()=>{}); export const apiPublic = async () => ({});
            export const apiFresh = async () => ({ data: {}, offline: false, at: 0 });
            export const apiStoredAt = () => 0;
            export const apiPrimary = async () => ({});
            export const logout = () => {};
            export const apiBatch = async () => ({});
            export const apiStale = () => ({ data: null, stale: false, promise: Promise.resolve({}) });
            export const onMutated = () => () => {};`,
        };
        if (args.path === 'telegram') return {
          contents: `export const haptic = () => {};
            export const getThemeMode = () => 'auto';
            export const setThemeMode = (value) => value;
            export const environmentInfo = () => ({ inTelegram: false });
            export const getInitData = () => '';`,
        };
        return null;
      });
    },
  }],
});

const module = { exports: {} };
vm.runInThisContext('(function(require,module,exports){' + output.outputFiles[0].text + '\n})')(
  createRequire(import.meta.url), module, module.exports,
);


const { Overview, Payments, ticketRow, enoughUntil, topGroups } = module.exports;

/* ==========================================================================
 * Инструменты
 * ========================================================================== */

function textOf(node) {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join(' ');
  if (node.children !== undefined) return textOf(node.children);
  if (node.props) return textOf(node.props.children);
  return '';
}

const screen = (tree) => textOf(tree.toJSON()).replace(/\s+/g, ' ');

/** Ответ обзора: только то, что читает экран */
function overview(extra = {}) {
  return {
    name: 'Анна',
    row: 3,
    balance: 20000,
    price: 2000,
    trainingsLeft: 10,
    trainingsThisMonth: 6,
    lastTrainingDate: new Date(Date.now() - 2 * 86400000).toISOString(),
    nextTrainingDate: new Date(Date.now() + 86400000).toISOString(),
    scheduleKnown: true,
    startDate: '2026-01-15',
    birthDate: '1992-03-14',
    lastMeasureStatus: '',
    monthSheetStatus: '',
    currentMonthName: 'Сентябрь 2026',
    hasPersonalSheet: true,
    packageEnding: { known: true, left: 10, perWeek: 2, soon: false, out: false },
    ...extra,
  };
}

function draw(data, props = {}) {
  globalThis.__overview = {
    useData: () => ({ loading: false, data, error: null, reload() {} }),
    apiMutate: () => Promise.resolve({}),
  };

  let tree;
  act(() => { tree = renderer.create(React.createElement(Overview, props)); });
  return tree;
}

test('FT-568: старый обзор использует баланс, занятия и даты общей шапки тренера', () => {
  const client = { row: 3, price: 2250, balance: 54000, trainings: 5, payer: '',
    lastTrainingDate: '2026-10-12T18:00:00', nextTrainingDate: '2026-10-13T06:30:00' };
  const tree = draw(overview({ balance: 58500, price: 2250, trainingsLeft: 26,
    trainingsThisMonth: 4, nextTrainingDate: '2026-10-11T18:00:00' }), { clientRow: 3, trainerClient: client });
  assert.match(screen(tree), /24 тренировки/);
  assert.match(screen(tree), /54 000 ₽ на балансе/);
  assert.doesNotMatch(screen(tree), /58 500|26 тренировок|11\.10\.2026/);
  act(() => tree.update(React.createElement(Overview, { clientRow: 3,
    trainerClient: { ...client, balance: 2250, trainings: 6 } })));
  assert.match(screen(tree), /1 тренировка/);
  assert.match(screen(tree), /Осталась одна оплаченная тренировка/);
  act(() => tree.unmount());
});

test('FT-568: общий снимок сохраняет деньги плательщика и сплита', () => {
  const client = { row: 3, balance: 0, price: 2000, trainings: 5, payer: 'Борис' };
  const tree = draw(overview({ balance: 0, payer: { name: 'Борис', balance: 10000, trainingsLeft: 5 } }),
    { clientRow: 3, trainerClient: client, trainerClients: [{ name: 'Борис', balance: 4000 }] });
  assert.match(screen(tree), /2 тренировки/);
  assert.match(screen(tree), /Борис · 4 000 ₽/);
  act(() => tree.update(React.createElement(Overview, { clientRow: 3,
    trainerClient: { ...client, splitOf: 9, splitPayerName: 'Борис', splitBalance: 12000, splitTrainingsLeft: 3 } })));
  assert.match(screen(tree), /3 тренировки/);
  assert.match(screen(tree), /Борис · 12 000 ₽/);
  act(() => tree.unmount());
});

test('FT-829: свежий бесплатный остаток снимает предупреждение у тренера', () => {
  const client = {
    row: 3, balance: 0, price: 3000, trainings: 0, payer: '',
    freeCount: 6, packageCount: 8,
  };
  const tree = draw(overview({
    balance: 0,
    trainingsLeft: 0,
    freeTrainingsLeft: 0,
    packageEnding: { known: true, left: 0, paid: 0, free: 0, perWeek: 2, soon: false, out: true },
  }), { clientRow: 3, trainerClient: client });
  const text = screen(tree);
  assert.match(text, /Пакет занятий/);
  assert.match(text, /6 тренировок/);
  assert.match(text, /6 бесплатно/);
  assert.doesNotMatch(text, /Тренировки из пакета закончились|Следующая пройдёт в долг|Нужно пополнить/);
  act(() => tree.unmount());
});

test('FT-568: чужая строка не подменяет данные клиентского обзора', () => {
  const tree = draw(overview(), { clientRow: 3, trainerClient: { row: 4, balance: 54000 } });
  assert.match(screen(tree), /20 000 ₽ на балансе/);
  act(() => tree.unmount());
});

/* ==========================================================================
 * Конец пакета
 * ========================================================================== */

test('пока занятий много, о конце пакета молчим', () => {
  const tree = draw(overview());

  assert.doesNotMatch(screen(tree), /продлите|закончились/i, 'предупреждение, висящее всегда, ничего не значит');
});

test('за неделю до конца появляется предупреждение с числом', () => {
  const tree = draw(overview({
    balance: 4000,
    trainingsLeft: 2,
    packageEnding: { known: true, left: 2, perWeek: 2, soon: true, out: false },
  }));

  const text = screen(tree);

  assert.match(text, /Осталось 2 тренировки/);
  assert.match(text, /продлите пакет/i);
});

test('одна тренировка называется одной, а не «1 тренировка»', () => {
  const tree = draw(overview({
    balance: 2000,
    trainingsLeft: 1,
    packageEnding: { known: true, left: 1, perWeek: 2, soon: true, out: false },
  }));

  assert.match(screen(tree), /Осталась одна оплаченная тренировка/);
});

test('кончившийся пакет говорит о долге', () => {
  const tree = draw(overview({
    balance: -2000,
    trainingsLeft: -1,
    packageEnding: { known: true, left: -1, perWeek: 2, soon: false, out: true },
  }));

  const text = screen(tree);

  assert.match(text, /Оплаченные тренировки закончились/);
  assert.match(text, /в долг/);
});

/** Цены занятия нет — считать нечего, и выдумывать нельзя */
test('без цены занятия плашки нет', () => {
  const tree = draw(overview({
    price: 0,
    trainingsLeft: null,
    packageEnding: { known: false, left: null, perWeek: null, soon: false, out: false },
  }));

  assert.doesNotMatch(screen(tree), /продлите|закончились/i);
});

/**
 * Старый ответ сервера поля не содержит. Экран обязан открыться: клиент
 * может неделями не обновлять приложение, а обзор — первое, что он видит.
 */
test('ответ без нового поля не ломает экран', () => {
  const data = overview();
  delete data.packageEnding;

  const tree = draw(data);

  assert.match(screen(tree), /Оплачено вперёд/, 'экран цел');
});

test('FT-829: подарочные занятия показываются без запроса оплаты', () => {
  const tree = draw(overview({
    balance: 0,
    trainingsLeft: 4,
    freeTrainingsLeft: 4,
    packageEnding: { known: true, left: 4, paid: 0, free: 4, perWeek: 2, soon: false, out: false },
  }));
  const text = screen(tree);
  assert.match(text, /Пакет занятий/);
  assert.match(text, /4 бесплатно/);
  assert.doesNotMatch(text, /Оплаченные тренировки закончились|Нужно пополнить/);
});

test('FT-829: тренер выдаёт бесплатный пакет отдельным действием', async () => {
  const calls = [];
  globalThis.__overview = {
    useData: () => ({
      loading: false,
      error: null,
      data: { payments: [] },
      reload() {},
    }),
    apiMutate: async (action, params) => {
      calls.push([action, params]);
      return { count: params.count, packageId: 17 };
    },
  };
  let tree;
  act(() => {
    tree = renderer.create(React.createElement(Payments, {
      client: { row: 3, name: 'Анна', price: 3000, count: 8, balance: 6000 },
    }));
  });
  const button = (name) => tree.root.findAllByType('button')
    .find((node) => textOf(node.props.children).replace(/\s+/g, ' ').trim() === name);
  act(() => button('Подарок').props.onClick());
  act(() => button('Выдать бесплатно').props.onClick());
  await act(async () => button('Выдать').props.onClick());
  assert.deepEqual(calls, [['payment.free.create', { clientRow: 3, count: 4 }]]);
  assert.match(screen(tree), /В кассу 0 ₽/);
  act(() => tree.unmount());
});

/* ==========================================================================
 * Главная, этап 1 (макет home-redesign-2026-11-19): «Следующая тренировка»
 * и «Оплачено вперёд» билетиками
 * ========================================================================== */

const buttons = (tree) => tree.root.findAll((n) => n.type === 'button').map((b) => textOf(b.props.children).replace(/\s+/g, ' ').trim());

test('билетики: размер пакета, переплата, долг и слишком длинный пакет', () => {
  assert.deepEqual(ticketRow(4, 8), { total: 8, left: 4, used: 4 });
  assert.deepEqual(ticketRow(10, 8), { total: 10, left: 10, used: 0 }, 'переплата — не меньше остатка');
  assert.deepEqual(ticketRow(3, 0), { total: 3, left: 3, used: 0 }, 'пакет не задан — сколько осталось');
  assert.deepEqual(ticketRow(-1, 8), { total: 8, left: 0, used: 8 }, 'долг — все пройдены');
  assert.equal(ticketRow(24, 30), null, 'больше 12 — без билетиков');
  assert.equal(ticketRow(null, 8), null);
});

test('«хватит до» — по среднему темпу', () => {
  const now = new Date(2026, 10, 19);
  assert.equal(enoughUntil(4, 2, now).getDate(), 3, '4 тренировки по 2 в неделю — две недели, до 3 декабря');
  assert.equal(enoughUntil(4, 2, now).getMonth(), 11);
  assert.equal(enoughUntil(0, 2, now), null);
  assert.equal(enoughUntil(4, 0, now), null);
});

test('две главные группы мышц тренировки', () => {
  const tone = (e) => e.t;
  assert.deepEqual(topGroups([{ t: 'back' }, { t: 'legs' }, { t: 'legs' }, { t: '' }, { t: 'arms' }], tone).map((g) => g.label), ['Ноги', 'Спина']);
  assert.deepEqual(topGroups(undefined, tone), []);
});

test('следующая тренировка: когда и с кем, пакет «из»', () => {
  const tree = draw(overview({ trainerName: 'Анна Смирнова', packageCount: 12 }));
  const text = screen(tree);
  assert.match(text, /Завтра, \d\d:\d\d/);
  assert.match(text, /тренер Анна/);
  assert.match(text, /10 из 12/);
  assert.match(text, /хватит примерно до/);
  assert.ok(buttons(tree).includes('Посмотреть план'));
  act(() => tree.unmount());
});

test('занятий впереди нет — карточка с выходом, а не «не назначена» строкой', () => {
  const tree = draw(overview({ nextTrainingDate: null }), {});
  const text = screen(tree);
  assert.match(text, /Следующая не назначена/);
  assert.match(text, /Последняя — /);
  const list = buttons(tree);
  assert.ok(list.some((b) => /Попросить время/.test(b)));
  act(() => tree.unmount());
});

test('кончился пакет — одна красная карточка с кнопкой «об оплате»', () => {
  const tree = draw(overview({ balance: -2000, trainingsLeft: -1, packageCount: 8,
    packageEnding: { known: true, left: -1, perWeek: 2, soon: false, out: true } }), { onGo: () => {} });
  const text = screen(tree);
  assert.match(text, /Долг 2 000 ₽/);
  assert.equal((text.match(/Оплаченные тренировки закончились/g) || []).length, 1, 'одна новость — одна карточка');
  assert.doesNotMatch(text, /По балансу числится долг/, 'отдельный раздел «Оплата» ушёл в карточку');
  const pay = tree.root.findAll((n) => n.type === 'button' && /об оплате/.test(textOf(n.props.children)));
  assert.equal(pay.length, 1);
  assert.equal(pay[0].props.disabled, false);
  act(() => tree.unmount());
});

test('у тренера в карточке клиента кнопок клиента нет', () => {
  const tree = draw(overview({ balance: -2000, trainingsLeft: -1,
    packageEnding: { known: true, left: -1, perWeek: 2, soon: false, out: true } }), { clientRow: 3 });
  const list = buttons(tree);
  assert.ok(!list.some((b) => /об оплате|Посмотреть план|Начать/.test(b)), list.join(' | '));
  assert.match(screen(tree), /напомните клиенту об оплате/);
  act(() => tree.unmount());
});

test('«глазами клиента» кнопки видны, но не нажимаются', () => {
  const tree = draw(overview(), { clientRow: 3, clientView: true });
  const plan = tree.root.findAll((n) => n.type === 'button' && /Посмотреть план/.test(textOf(n.props.children)));
  assert.equal(plan.length, 1);
  assert.equal(plan[0].props.disabled, true);
  act(() => tree.unmount());
});

/* ==========================================================================
 * Пауза (заморозка, src/pause/)
 * ========================================================================== */

const PAUSE = { id: 1, kind: 'short', reason: 'vacation', from: '2026-11-20', to: '2026-12-03', approx: null, requestedBy: 'client', extendOnline: false, createdAt: '' };

test('пауза идёт — ледяная карточка вместо «Следующей тренировки»', () => {
  const tree = draw(overview({ pause: { ...PAUSE, state: 'active', daysLeft: 9, dayNo: 6 } }), { onGo: () => {} });
  const text = screen(tree);
  assert.match(text, /Ещё 9 дней/);
  assert.match(text, /Отпуск/);
  assert.doesNotMatch(text, /Посмотреть план/, 'карточки «Следующая тренировка» нет');
  assert.ok(buttons(tree).some((b) => /Потренироваться самому/.test(b)));
  assert.ok(buttons(tree).some((b) => /Разморозить/.test(b)));
  act(() => tree.unmount());
});

test('просьба ждёт тренера — над «Следующей», с «Отозвать»; кнопки «Пауза» нет', () => {
  const tree = draw(overview({ pause: { ...PAUSE, state: 'requested' } }), { onGo: () => {} });
  const text = screen(tree);
  assert.match(text, /Пауза ждёт тренера/);
  assert.match(text, /Посмотреть план/);
  const list = buttons(tree);
  assert.ok(list.includes('Отозвать'));
  assert.ok(!list.some((b) => /^Пауза$/.test(b)));
  act(() => tree.unmount());
});

test('без паузы на «Следующей тренировке» есть «Пауза»', () => {
  const tree = draw(overview(), { onGo: () => {} });
  assert.ok(buttons(tree).some((b) => /Пауза/.test(b)));
  act(() => tree.unmount());
});

test('тренер: просьба — подтвердить, изменить, отклонить; без паузы — «Заморозить»', () => {
  let tree = draw(overview({ pause: { ...PAUSE, state: 'requested', reason: 'ill' } }), { clientRow: 3 });
  let list = buttons(tree);
  assert.match(screen(tree), /Просит паузу/);
  assert.match(screen(tree), /Болеет/);
  assert.ok(['Подтвердить', 'Изменить даты', 'Отклонить'].every((b) => list.includes(b)), list.join(' | '));
  act(() => tree.unmount());
  tree = draw(overview(), { clientRow: 3 });
  assert.ok(buttons(tree).some((b) => /Заморозить/.test(b)));
  assert.ok(!buttons(tree).some((b) => /^Пауза$/.test(b)), 'клиентской кнопки у тренера нет');
  act(() => tree.unmount());
});

/* ==========================================================================
 * Плитки главной (этап 2)
 * ========================================================================== */

const HOME = {
  weight: { value: 72.4, at: new Date(Date.now() - 3 * 86400000).toISOString(), delta: -1.8, points: [74.2, 73.4, 72.4] },
  measuredAt: new Date(Date.now() - 3 * 86400000).toISOString(),
  month: { month: '2026-11', today: 19, days: [3, 10, 17], streak: 3 },
};

test('плитки: вес со стрелкой, месяц квадратиками; строк «Программа месяца» нет', () => {
  const tree = draw(overview({ home: HOME, monthSheetStatus: '✅ Ноябрь 2026' }), { onGo: () => {} });
  const text = screen(tree);
  assert.match(text, /72,4 кг/);
  assert.match(text, /−1,8/);
  assert.match(text, /3 тренировки/);
  assert.match(text, /в ноябре · серия 3 нед\./);
  assert.doesNotMatch(text, /Программа месяца|Последний замер/);
  act(() => tree.unmount());
});

test('плитки: давно не мерились и нет программы — подсказки', () => {
  const tree = draw(overview({ home: { ...HOME, measuredAt: '2026-01-01T00:00:00.000Z' }, monthSheetStatus: '❌ нет «Ноябрь 2026»' }));
  const text = screen(tree);
  assert.match(text, /пора замер/);
  assert.match(text, /программы нет/);
  act(() => tree.unmount());
});

test('старый сервер без home — прежние строки', () => {
  const tree = draw(overview({ monthSheetStatus: '✅ Ноябрь 2026' }));
  assert.match(screen(tree), /Программа месяца/);
  act(() => tree.unmount());
});

test('у тренера — плитки и строки «Отмены / Переносы»', () => {
  const changes = { month: { cancelClient: 1, cancelTrainer: 0, cancelLate: 0, cancelCharged: 0, moveClient: 0, moveTrainer: 0 },
    total: { cancelClient: 1, cancelTrainer: 0, cancelLate: 0, cancelCharged: 0, moveClient: 0, moveTrainer: 0 } };
  const tree = draw(overview({ home: HOME, scheduleChanges: changes }), { clientRow: 3 });
  const text = screen(tree);
  assert.match(text, /72,4 кг/);
  assert.match(text, /Отмены/);
  assert.doesNotMatch(text, /Программа месяца/);
  act(() => tree.unmount());
});

for (const split of [false, true]) {
  test('FT-831: пакет, остаток и выбор прошлых занятий — ' + (split ? 'сплит' : 'персонально'), async () => {
    const calls = [];
    globalThis.__overview = {
      useData: () => ({ data: { billingClientRow: split ? 8 : 3, billingBalance: 500, payments: [],
        pastTrainingCandidates: [{ id: 'past', title: 'Зал', date: '2026-12-01' }] }, reload() {} }),
      apiMutate: async (action, params) => { calls.push([action, params]); return { amount: 12000, paymentId: 7 }; },
    };
    const client = { row: 3, name: 'Соня', price: 3000, count: 3, balance: 0,
      ...(split ? { splitOf: 8, splitPayerName: 'Юля', splitBalance: 500 } : {}) };
    let tree;
    act(() => { tree = renderer.create(React.createElement(Payments, { client })); });
    const button = (label) => tree.root.findAllByType('button').find(b => b.props['aria-label'] === label
      || textOf(b.props.children).trim() === label);
    assert.match(screen(tree), split ? /Общий/ : /Личный/);
    act(() => button('Добавить занятие').props.onClick());
    assert.match(screen(tree), /После оплаты 12 500/);
    act(() => tree.root.findByProps({ type: 'checkbox' }).props.onChange({ target: { checked: true } }));
    assert.match(screen(tree), /После оплаты 9 500/);
    await act(async () => button('Провести оплату').props.onClick());
    assert.deepEqual(calls, [['payment.create', { clientRow: 3, price: 3000, count: 4,
      trainingEventIds: ['past'], chargeLastTraining: false }]]);
    act(() => tree.unmount());
  });
}
