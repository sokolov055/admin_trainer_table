import test from 'node:test';
import assert from 'node:assert/strict';
import { scheduledPlan, versionAt, programSize } from '../src/program-timeline.js';

const blocks = [1, 2, 3, 4].map((week) => ({ id: 'b' + week, title: 'Неделя ' + week, week, exercises: [] }));
const cfg = { schedule: 1, startsOn: '2026-10-26', length: 4, rule: 'client', startWeek: 1 };
const at = (day, settings = cfg, list = blocks, sessions = []) => scheduledPlan({ blocks: list, sessions, month: 'Октябрь 2026', cfg: settings, today: new Date(day + 'T12:00:00') });
const current = (p) => p.weeks[p.currentIndex];

test('программа продолжается после месяца и полугода без новых месячных листов', () => {
  assert.equal(current(at('2026-11-02')).week, 2);
  assert.equal(current(at('2026-11-23')).week, 1);
  assert.ok(current(at('2027-08-16')));
});
test('начала среди недели и паузы не дают оценки «не выполнена»', () => {
  const p = at('2026-11-02', { ...cfg, startsOn: '2026-10-28' });
  assert.equal(p.weeks[0].status, 'partial');
  assert.equal(p.pending.length, 0);
  const paused = { ...cfg, pauses: [{ from: '2026-11-02', to: '2026-11-15' }] };
  assert.equal(current(at('2026-11-09', paused)).status, 'paused');
  assert.equal(current(at('2026-11-16', paused)).week, 2);
});
test('срок и запланированная смена прекращают очередь, неделя отдыха сохраняется', () => {
  assert.equal(current(at('2026-11-02', { ...cfg, endsOn: '2026-11-01' })).status, 'expired');
  assert.equal(current(at('2026-10-30', { ...cfg, endsOn: '2026-10-29' })).status, 'expired');
  assert.equal(current(at('2026-11-02', { ...cfg, stopOn: '2026-11-01' })).need, 0);
  const rest = at('2026-11-16', cfg, blocks.slice(0, 3));
  assert.equal(current(rest).week, 4);
  assert.equal(current(rest).status, 'empty');
  assert.equal(programSize(blocks.slice(0, 3), cfg), 4);
});
test('будущая правка не меняет прошлые недели и очередь до даты применения', () => {
  const changed = [{ id: 'new', title: 'Новая', week: 1 }];
  const settings = { ...cfg, effectiveOn: '2026-11-09', startWeek: 1, length: 1,
    history: [{ from: cfg.startsOn, blocks, settings: cfg }] };
  assert.equal(current(at('2026-11-02', settings, changed)).rows[0].block.id, 'b2');
  assert.equal(current(at('2026-11-09', settings, changed)).rows[0].block.id, 'new');
  assert.equal(versionAt(changed, settings, '2026-11-02').blocks[0].id, 'b1');
});
test('правка со среды не появляется в понедельник; старый список не повторяется каждую неделю', () => {
  const changed = [{ id: 'new', title: 'Новая', week: 1 }];
  const settings = { ...cfg, effectiveOn: '2026-11-04', startWeek: 1, length: 1,
    history: [{ from: cfg.startsOn, blocks, settings: cfg }] };
  assert.equal(current(at('2026-11-02', settings, changed)).rows[0].block.id, 'b2');
  assert.equal(current(at('2026-11-04', settings, changed)).rows[0].block.id, 'new');
  const list = [{ id: 'old', title: 'Старая' }];
  const legacy = { ...settings, history: [{ from: cfg.startsOn, blocks: list, settings: { ...cfg, length: 1, legacyList: true } }] };
  const sessions = [{ id: 's-old', status: 'completed', month: 'Октябрь 2026', sourceBlockId: 'old', startedAt: '2026-10-27T12:00:00' }];
  const p = at('2026-11-02', legacy, changed, sessions);
  assert.equal(current(p).status, 'legacy');
  assert.equal(current(p).rows[0].left, 0);
});
test('сделанное по другой программе не засчитывается произвольной новой тренировке', () => {
  const sessions = [{ id: 's1', status: 'completed', sourceBlockId: 'other', month: 'Сентябрь 2026', startedAt: '2026-10-27T12:00:00' }];
  assert.equal(current(at('2026-10-28', cfg, blocks, sessions)).done, 0);
});
test('перенос требует выбора, сохраняет оценку прошлой недели и количество повторов', () => {
  const one = [blocks[0]];
  const base = { ...cfg, length: 1 };
  assert.equal(current(at('2026-11-02', base, one)).need, 1);
  assert.equal(at('2026-11-02', base, one).pending.length, 1);
  const redo = { ...base, rule: 'redo' };
  const p = at('2026-11-09', redo, one);
  assert.equal(p.weeks[0].status, 'missed');
  assert.equal(current(p).need, 3);
});

// Дни занятий и старт среди недели (решение владельца 13.11.2026)
const abc = ['A', 'B', 'C'].map((t) => ({ id: t, title: t, week: 1, exercises: [] }));
const wed = { schedule: 1, startsOn: '2026-11-18', length: 1, rule: 'client', startWeek: 1 };
const plan = (settings, day = '2026-11-18', sessions = []) => scheduledPlan({ blocks: abc, sessions, month: 'Ноябрь 2026', cfg: settings, today: new Date(day + 'T12:00:00') });
const titles = (w) => w.rows.map((r) => (r.day ? ['', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'][r.day] + ' ' : '') + r.block.title);

test('старт в среду «по дням» Пн Ср Пт: Ср B, Пт C, A пропущена без долга', () => {
  const p = plan({ ...wed, days: [1, 3, 5], firstWeek: 'days' });
  assert.deepEqual(titles(current(p)), ['Ср B', 'Пт C']);
  assert.equal(current(p).need, 2);
  const next = plan({ ...wed, days: [1, 3, 5], firstWeek: 'days' }, '2026-11-23');
  assert.deepEqual(titles(current(next)), ['Пн A', 'Ср B', 'Пт C']);
  assert.equal(next.pending.length, 0);
});
test('старт в среду «по дням» Пн Вт Пт: только Пт C; Пн Чт Вс: Чт B, Вс C', () => {
  assert.deepEqual(titles(current(plan({ ...wed, days: [5, 1, 2], firstWeek: 'days' }))), ['Пт C']);
  assert.deepEqual(titles(current(plan({ ...wed, days: [1, 4, 7], firstWeek: 'days' }))), ['Чт B', 'Вс C']);
});
test('старт в среду «по порядку»: Ср A, Пт B, C — первой в следующей неделе, без долга', () => {
  const cfg2 = { ...wed, days: [1, 3, 5], firstWeek: 'order' };
  assert.deepEqual(titles(current(plan(cfg2))), ['Ср A', 'Пт B']);
  const next = current(plan(cfg2, '2026-11-23'));
  assert.deepEqual(titles(next), ['Пн A', 'Ср B', 'Пт C']);
  assert.equal(next.need, 4);
  const c = next.rows.find((r) => r.shifted);
  assert.equal(c.block.id, 'C');
  assert.equal(c.required, 2);
  assert.ok(c.carried);
  // через неделю — снова три
  assert.equal(current(plan(cfg2, '2026-11-30')).need, 3);
});
test('«по порядку» без дней — по доле оставшихся дней недели', () => {
  assert.equal(current(plan({ ...wed, firstWeek: 'order' })).need, 2);
  assert.equal(current(plan({ ...wed, startsOn: '2026-11-21', firstWeek: 'order' }, '2026-11-21')).need, 1);
});
test('«успеть всю неделю», старые программы без выбора и старт в понедельник — как раньше', () => {
  assert.deepEqual(titles(current(plan({ ...wed, days: [1, 3, 5], firstWeek: 'all' }))), ['Пн A', 'Ср B', 'Пт C']);
  assert.equal(current(plan(wed)).need, 3);
  const mon = { ...wed, startsOn: '2026-11-16', days: [1, 3, 5], firstWeek: 'days' };
  assert.deepEqual(titles(current(plan(mon))), ['Пн A', 'Ср B', 'Пт C']);
});
test('«по дням» без дней клиента работает как «успеть всю неделю»', () => {
  assert.equal(current(plan({ ...wed, firstWeek: 'days' })).need, 3);
});
test('перенос «по порядку» переживает неделю паузы', () => {
  const cfg2 = { ...wed, days: [1, 3, 5], firstWeek: 'order', pauses: [{ from: '2026-11-23', to: '2026-11-29' }] };
  assert.equal(current(plan(cfg2, '2026-11-23')).status, 'paused');
  assert.equal(current(plan(cfg2, '2026-11-30')).need, 4);
});
test('сделанная в другой день тренировка засчитывается', () => {
  const cfg2 = { ...wed, days: [1, 3, 5], firstWeek: 'days' };
  const s = [{ id: 's1', status: 'completed', month: 'Ноябрь 2026', sourceBlockId: 'B', startedAt: '2026-11-19T10:00:00' }];
  assert.equal(current(plan(cfg2, '2026-11-19', s)).done, 1);
});
test('перенос «по порядку» у тренировок без id (предпросмотр шаблона) — только не поместившиеся', () => {
  const raw = ['A', 'B', 'C'].map((t) => ({ title: t, week: 1, exercises: [] }));
  const p = scheduledPlan({ blocks: raw, sessions: [], month: 'Ноябрь 2026', cfg: { ...wed, days: [1, 3, 5], firstWeek: 'order' }, today: new Date('2026-11-18T12:00:00') });
  assert.deepEqual(p.weeks[1].rows.filter((r) => r.shifted).map((r) => r.block.title), ['C']);
  assert.equal(p.weeks[1].need, 4);
});

// Занятия и ритм (FT-788, 13.11.2026)
const cardio = (id) => ({ id, title: 'Кардио ' + id, week: 1, with: true, exercises: [] });
const joined = [abc[0], cardio('k1'), abc[1], cardio('k2'), abc[2]];
const joinedPlan = (settings, day = '2026-11-16', sessions = [], list = joined) => scheduledPlan({ blocks: list, sessions, month: 'Ноябрь 2026', cfg: settings, today: new Date(day + 'T12:00:00') });
const mon = { schedule: 1, startsOn: '2026-11-16', length: 1, rule: 'client', startWeek: 1 };
const done = (id, day) => ({ id: 's' + id + day, status: 'completed', month: 'Ноябрь 2026', sourceBlockId: id, startedAt: day + 'T10:00:00' });

test('старая программа без with: каждая тренировка — своё занятие, всё как раньше', () => {
  const p = joinedPlan({ ...mon, days: [1, 3, 5] }, '2026-11-16', [], joined.map(({ with: _w, ...b }) => b));
  assert.equal(current(p).need, 5);
  assert.equal(current(p).extraNeed, 0);
  assert.deepEqual(titles(current(p)), ['Пн A', 'Ср Кардио k1', 'Пт B', 'Кардио k2', 'C']);
});
test('силовая + кардио — одно занятие: один день, неделя считает занятия', () => {
  const w = current(joinedPlan({ ...mon, days: [1, 3, 5] }));
  assert.deepEqual(titles(w), ['Пн A', 'Пн Кардио k1', 'Ср B', 'Ср Кардио k2', 'Пт C']);
  assert.equal(w.need, 3);
  assert.equal(w.extraNeed, 2);
});
test('силовая сделана, кардио нет — занятие засчитано, кардио не уходит в долг', () => {
  const s = [done('A', '2026-11-16'), done('B', '2026-11-18'), done('C', '2026-11-20'), done('k1', '2026-11-16')];
  const p = joinedPlan({ ...mon, rule: 'redo' }, '2026-11-23', s);
  assert.equal(p.weeks[0].status, 'done');
  assert.equal(p.weeks[0].extraDone, 1);
  assert.equal(p.weeks[0].missed, 0);
  assert.equal(current(p).need, 3);
  assert.equal(current(p).rows.filter((r) => r.carried).length, 0);
});
test('пропущенное занятие целиком переносится вместе с кардио', () => {
  const s = [done('A', '2026-11-16'), done('C', '2026-11-20'), done('k1', '2026-11-16')];
  const p = joinedPlan({ ...mon, rule: 'redo' }, '2026-11-23', s);
  assert.equal(p.weeks[0].status, 'missed');
  const w = current(p);
  assert.equal(w.rows.find((r) => r.block.id === 'B').required, 2);
  assert.equal(w.rows.find((r) => r.block.id === 'k2').required, 2);
  assert.equal(w.need, 4);
});
test('старт в среду «по дням» с занятиями: Ср B + кардио, Пт C', () => {
  const w = current(joinedPlan({ ...mon, startsOn: '2026-11-18', days: [1, 3, 5], firstWeek: 'days' }, '2026-11-18'));
  assert.deepEqual(titles(w), ['Ср B', 'Ср Кардио k2', 'Пт C']);
});
test('старт в среду «по порядку» с занятиями: занятие не разрывается', () => {
  const p = joinedPlan({ ...mon, startsOn: '2026-11-18', days: [1, 3, 5], firstWeek: 'order' }, '2026-11-18');
  assert.deepEqual(titles(current(p)), ['Ср A', 'Ср Кардио k1', 'Пт B', 'Пт Кардио k2']);
  assert.deepEqual(current(p).deferred.map((b) => b.id), ['C']);
});
test('ритм 3 · 1: A B C | A | B C A | B, очередь по кругу', () => {
  const four = (day) => current(joinedPlan({ ...mon, rhythm: [3, 1] }, day, [], abc)).rows.map((r) => r.block.id).join('');
  assert.equal(four('2026-11-16'), 'ABC');
  assert.equal(four('2026-11-23'), 'A');
  assert.equal(four('2026-11-30'), 'BCA');
  assert.equal(four('2026-12-07'), 'B');
  const w = current(joinedPlan({ ...mon, rhythm: [3, 1] }, '2026-11-23', [], abc));
  assert.equal(w.week, 2);
  assert.equal(w.length, 2);
});
test('ритм 2 при программе на 3: A B | C A | B C', () => {
  const ids = (day) => current(joinedPlan({ ...mon, rhythm: [2] }, day, [], abc)).rows.map((r) => r.block.id).join('');
  assert.deepEqual(['2026-11-16', '2026-11-23', '2026-11-30'].map(ids), ['AB', 'CA', 'BC']);
});
test('ритм считает занятия: 2 занятия = силовая + кардио дважды', () => {
  const w = current(joinedPlan({ ...mon, rhythm: [2], days: [2, 4] }));
  assert.deepEqual(titles(w), ['Вт A', 'Вт Кардио k1', 'Чт B', 'Чт Кардио k2']);
  assert.equal(w.need, 2);
});
test('ритм больше очереди: занятие повторяется в неделе', () => {
  const w = current(joinedPlan({ ...mon, rhythm: [4] }, '2026-11-16', [], abc));
  assert.equal(w.need, 4);
  assert.equal(w.rows.find((r) => r.block.id === 'A').required, 2);
});
test('неделя с одним занятием «всегда одно»: D в лёгкую неделю, ABC не сдвигаются', () => {
  const d = { id: 'D', title: 'D', week: 1, exercises: [] };
  const ids = (day) => current(joinedPlan({ ...mon, rhythm: [3, 1], oneSession: 'D' }, day, [], [...abc, d])).rows.map((r) => r.block.id).join('');
  assert.deepEqual(['2026-11-16', '2026-11-23', '2026-11-30'].map(ids), ['ABC', 'D', 'ABC']);
});
test('у недель ритма свои дни', () => {
  const settings = { ...mon, rhythm: [3, 1], rhythmDays: [[1, 2, 5], [4]] };
  assert.deepEqual(titles(current(joinedPlan(settings, '2026-11-16', [], abc))), ['Пн A', 'Вт B', 'Пт C']);
  assert.deepEqual(titles(current(joinedPlan(settings, '2026-11-23', [], abc))), ['Чт A']);
});
test('ритм продолжается после полной недели паузы и с места queueAt', () => {
  const paused = { ...mon, rhythm: [3, 1], pauses: [{ from: '2026-11-23', to: '2026-11-29' }] };
  assert.equal(current(joinedPlan(paused, '2026-11-30', [], abc)).rows.map((r) => r.block.id).join(''), 'A');
  const resumed = { ...mon, rhythm: [2], queueAt: 1 };
  assert.equal(current(joinedPlan(resumed, '2026-11-16', [], abc)).rows.map((r) => r.block.id).join(''), 'BC');
});
test('ритм по программе на 2 недели: очередь — занятия недели 1, потом недели 2', () => {
  const two = [{ id: 'A', title: 'A', week: 1 }, { id: 'B', title: 'B', week: 1 }, { id: 'C', title: 'C', week: 2 }, { id: 'K', title: 'K', week: 2, with: true }];
  const ids = (day) => current(joinedPlan({ ...mon, length: 2, rhythm: [2] }, day, [], two)).rows.map((r) => r.block.id).join('');
  assert.deepEqual(['2026-11-16', '2026-11-23'].map(ids), ['AB', 'CKA']);
});

// FT-788, этап 4: дни занятий по записям «Расписания»
const three = ['a', 'b', 'c'].map((id) => ({ id, title: id.toUpperCase(), week: 1, exercises: [] }));
const local = (key, h) => new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10)), h, 0).toISOString();
const byBook = { schedule: 1, startsOn: '2026-11-16', length: 1, rule: 'client', startWeek: 1, days: [1, 3, 6] };
const weekOn = (settings) => scheduledPlan({ blocks: three, sessions: [], month: 'Ноябрь 2026', cfg: settings, today: new Date('2026-11-16T12:00:00') }).weeks[0];
const dayOfRow = (w, id) => w.rows.find((r) => r.block.id === id).day;

test('по записям: записи ср и пт — главные, третье занятие на свободный день программы (пн)', () => {
  const w = weekOn({ ...byBook, bySchedule: 1, bookings: [{ id: 'e1', at: local('2026-11-18', 18) }, { id: 'e2', at: local('2026-11-20', 18) }] });
  assert.deepEqual(['a', 'b', 'c'].map((id) => dayOfRow(w, id)), [1, 3, 5]);
  assert.deepEqual(w.booked.map((b) => [b.day, b.time, b.id]), [[3, '18:00', 'e1'], [5, '18:00', 'e2']]);
  assert.equal(w.byBookings, true);
});
test('перенос записи переносит занятие; без «По записям» записи ничего не меняют', () => {
  const moved = weekOn({ ...byBook, bySchedule: 1, bookings: [{ id: 'e1', at: local('2026-11-19', 18) }, { id: 'e2', at: local('2026-11-20', 18) }] });
  assert.deepEqual(['a', 'b', 'c'].map((id) => dayOfRow(moved, id)), [1, 4, 5]);
  const off = weekOn({ ...byBook, bookings: [{ id: 'e1', at: local('2026-11-19', 18) }] });
  assert.deepEqual(['a', 'b', 'c'].map((id) => dayOfRow(off, id)), [1, 3, 6]);
  assert.deepEqual(off.booked, []);
});
test('по записям: правка недели важнее записей, записи вне недели и в паузу не считаются', () => {
  const edited = weekOn({ ...byBook, bySchedule: 1, bookings: [{ id: 'e1', at: local('2026-11-19', 18) }],
    weekEdits: { '2026-11-16': [{ id: 'a', day: 2 }, { id: 'b', day: 4 }, { id: 'c', day: 7 }] } });
  assert.deepEqual(['a', 'b', 'c'].map((id) => dayOfRow(edited, id)), [2, 4, 7]);
  const paused = weekOn({ ...byBook, bySchedule: 1, pauses: [{ from: '2026-11-19', to: '2026-11-19' }], bookings: [{ id: 'e1', at: local('2026-11-19', 18) }, { id: 'x', at: local('2026-11-25', 9) }] });
  assert.deepEqual(paused.booked, []);
});
test('по записям: записей больше, чем занятий, — лишняя запись берёт следующее занятие по очереди', () => {
  const w = weekOn({ ...byBook, bySchedule: 1, bookings: ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19'].map((d, i) => ({ id: 'e' + i, at: local(d, 9) })) });
  assert.equal(w.need, 4);
  assert.deepEqual(w.layout.map((x) => [x.id, x.day]), [['a', 1], ['b', 2], ['c', 3], ['a', 4]]);
});

// Занятия «сам» (владелец 14.11.2026): вт с тренером, ср сам, чт и вс с тренером
const four = ['a', 'b', 'c', 'd'].map((id) => ({ id, title: id.toUpperCase(), week: 1, exercises: [] }));
const soloCfg = { schedule: 1, startsOn: '2026-11-16', length: 1, rule: 'client', startWeek: 1, days: [2, 3, 4, 7], bySchedule: 1, solo: ['b'] };
const soloWeek = (bookDays, extra = {}) => scheduledPlan({ blocks: four, sessions: [], month: 'Ноябрь 2026', today: new Date('2026-11-16T12:00:00'),
  cfg: { ...soloCfg, ...extra, bookings: bookDays.map((d, i) => ({ id: 'e' + i, at: local(d, 18) })) } }).weeks[0];
const daysOf = (w) => Object.fromEntries(w.layout.map((x) => [x.id, x.day]));
test('«сам»: записи вт, чт, вс — тренерские A C D на них, B в среду', () => {
  const w = soloWeek(['2026-11-17', '2026-11-19', '2026-11-22']);
  assert.deepEqual(daysOf(w), { a: 2, b: 3, c: 4, d: 7 });
  assert.deepEqual(w.solo, ['b']);
});
test('«сам»: запись перенесли чт → ср — тренерское C в среду, B на четверг', () => {
  assert.deepEqual(daysOf(soloWeek(['2026-11-17', '2026-11-18', '2026-11-22'])), { a: 2, b: 4, c: 3, d: 7 });
});
test('«сам»: отметка недели важнее программы; лишняя запись берёт тренерское', () => {
  const w = soloWeek(['2026-11-17', '2026-11-19', '2026-11-22'], { weekSolo: { '2026-11-16': { b: false, d: true } } });
  assert.deepEqual(w.solo, ['d']);
  assert.equal(daysOf(w).d, 3);
  const more = soloWeek(['2026-11-17', '2026-11-18', '2026-11-19', '2026-11-22']);
  assert.ok(more.layout.filter((x) => x.day).every((x) => x.id !== 'b' || x.day !== 18));
  assert.equal(more.layout.filter((x) => x.id === 'b').length, 1);
});
test('«сам» на дне с записью (ручная правка недели) — занятие с тренером', () => {
  const w = soloWeek(['2026-11-19'], { weekEdits: { '2026-11-16': [{ id: 'a', day: 2 }, { id: 'b', day: 4 }, { id: 'c', day: 6 }] } });
  assert.equal(daysOf(w).b, 4);
  assert.deepEqual(w.solo, []);
});

test('FT-835: постоянный выбор начала меняет будущие недели, сохраняет историю и перенос', () => {
  const list = [{ id: 'functional', title: 'Функциональная', week: 1 }, { id: 'strength', title: 'Силовая', week: 1 }];
  const previous = { schedule: 1, startsOn: '2026-11-30', length: 1, days: [1, 4], rule: 'skip' };
  const settings = { ...previous, effectiveOn: '2026-12-07', firstSessionId: 'strength',
    history: [{ from: previous.startsOn, blocks: list, settings: previous }] };
  const plan = scheduledPlan({ blocks: list, sessions: [], month: 'Декабрь 2026', cfg: settings, today: new Date('2026-12-07T12:00:00') });
  const ids = (week) => week.rows.map((r) => r.block.id);
  assert.deepEqual(ids(plan.weeks.find((w) => w.start === '2026-11-30')), ['functional', 'strength']);
  assert.deepEqual(ids(current(plan)), ['strength', 'functional']);
  assert.deepEqual(current(plan).rows.map((r) => r.day), [1, 4]);
  const fallback = at('2026-12-07', { ...previous, firstSessionId: 'removed' }, list);
  assert.deepEqual(ids(current(fallback)), ['functional', 'strength']);
  const edited = at('2026-12-07', { ...settings, weekEdits: { '2026-12-07': [{ id: 'functional', day: 4 }] } }, list);
  assert.deepEqual(ids(current(edited)), ['functional']);
});

test('FT-835: ритм продолжает выбранную очередь после паузы', () => {
  const list = ['a', 'b', 'c'].map((id) => ({ id, week: 1 }));
  const settings = { schedule: 1, startsOn: '2026-11-30', length: 1, rhythm: [2], firstSessionId: 'b', rule: 'skip',
    pauses: [{ from: '2026-12-07', to: '2026-12-13' }] };
  assert.deepEqual(current(at('2026-11-30', settings, list)).rows.map((r) => r.block.id), ['b', 'c']);
  assert.deepEqual(current(at('2026-12-14', settings, list)).rows.map((r) => r.block.id), ['a', 'b']);
});

test('FT-835: лишняя запись продолжает многонедельную очередь без повторения выбранного начала', () => {
  const list = ['a', 'b', 'c', 'd'].map((id, i) => ({ id, week: i < 2 ? 1 : 2 }));
  const settings = { schedule: 1, startsOn: '2026-12-14', length: 2, days: [1, 4], firstSessionId: 'b', bySchedule: 1,
    bookings: [14, 15, 16].map((day) => ({ id: day, at: '2026-12-' + day + 'T12:00:00Z' })) };
  assert.deepEqual(current(at('2026-12-14', settings, list)).layout.map((s) => s.id), ['b', 'a', 'c']);
});

test('FT-835: непрерывная программа Верх/Низ/Верх/Низ идёт со второго занятия по ритму 1/3', () => {
  const list = ['Верх','Низ','Верх','Низ'].map((title,i) => ({id:'p'+i,title,week:1}));
  const settings = {schedule:1,startsOn:'2026-12-21',length:1,firstSessionId:'p1',rhythm:[1,3],rhythmDays:[[4],[1,5,7]],rule:'skip'};
  const plan = at('2026-12-21', settings, list);
  assert.deepEqual(plan.weeks.slice(0,4).map(w=>w.layout.map(s=>s.id)), [['p1'],['p2','p3','p0'],['p1'],['p2','p3','p0']]);
  assert.deepEqual(plan.weeks.slice(0,2).map(w=>w.rows.map(r=>r.day)), [[4],[1,5,7]]);
});
