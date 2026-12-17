import { test } from 'node:test';
import assert from 'node:assert/strict';

/** Мессенджер (FT-808): подписи времени и статуса, лента, галочки, очередь */
const m = await import('../src/chat/chat-model.js');

const NOW = new Date('2026-11-20T15:00:00');
const at = (s) => new Date(s).toISOString();

test('разделители дней и подписи времени', () => {
  assert.equal(m.dayLabel(at('2026-11-20T09:00:00'), NOW), 'Сегодня');
  assert.equal(m.dayLabel(at('2026-11-19T23:00:00'), NOW), 'Вчера');
  assert.equal(m.dayLabel(at('2026-11-02T10:00:00'), NOW), '2 ноября');
  assert.equal(m.dayLabel(at('2025-12-31T10:00:00'), NOW), '31 декабря 2025');
  assert.equal(m.listTime(at('2026-11-20T12:40:00'), NOW), '12:40');
  assert.equal(m.listTime(at('2026-11-17T12:40:00'), NOW), 'вт');
  assert.equal(m.listTime(at('2026-11-02T12:40:00'), NOW), '02.11');
});

test('статус собеседника, как в Telegram', () => {
  assert.equal(m.peerStatus({ typing: true, online: true }, NOW), 'печатает…');
  assert.equal(m.peerStatus({ online: true }, NOW), 'в сети');
  assert.equal(m.peerStatus({ seenAt: at('2026-11-20T12:40:00') }, NOW), 'был(а) в 12:40');
  assert.equal(m.peerStatus({ seenAt: at('2026-11-19T21:05:00') }, NOW), 'был(а) вчера в 21:05');
  assert.equal(m.peerStatus({ seenAt: null }, NOW), 'был(а) недавно');
});

test('лента: дни, «Непрочитанные» перед первым чужим новым, хвостики', () => {
  const list = [
    { id: 1, from: 'them', text: 'a', at: at('2026-11-19T10:00:00') },
    { id: 2, from: 'me', text: 'b', at: at('2026-11-20T10:00:00') },
    { id: 3, from: 'them', text: 'c', at: at('2026-11-20T10:01:00') },
    { id: 4, from: 'them', text: 'd', at: at('2026-11-20T10:02:00') },
  ];
  const feed = m.buildFeed(list, { myReadUpTo: 2, now: NOW });
  assert.deepEqual(feed.map((x) => x.kind), ['day', 'msg', 'day', 'msg', 'unread', 'msg', 'msg']);
  assert.equal(feed[5].tail, false, 'подряд от того же — без хвостика');
  assert.equal(feed[6].tail, true);
  assert.ok(!m.buildFeed(list, { myReadUpTo: 4 }).some((x) => x.kind === 'unread'));
});

test('галочки и правка 48 часов', () => {
  assert.equal(m.tickOf({ from: 'them', id: 1 }, 5), null);
  assert.equal(m.tickOf({ from: 'me', pending: true }, 5), 'pending');
  assert.equal(m.tickOf({ from: 'me', failed: true }, 5), 'failed');
  assert.equal(m.tickOf({ from: 'me', id: 6 }, 5), 'sent');
  assert.equal(m.tickOf({ from: 'me', id: 5 }, 5), 'read');
  assert.equal(m.canEdit({ from: 'me', id: 1, at: at('2026-11-19T16:00:00') }, NOW), true);
  assert.equal(m.canEdit({ from: 'me', id: 1, at: at('2026-11-18T14:00:00') }, NOW), false);
  assert.equal(m.canEdit({ from: 'them', id: 1, at: at('2026-11-20T14:00:00') }, NOW), false);
});

test('очередь без сети: отправленное уходит из очереди', () => {
  const page = [{ id: 7, localId: 'l1', from: 'me' }];
  const r = m.mergeOutbox(page, [{ localId: 'l1', from: 'me' }, { localId: 'l2', from: 'me', failed: true }]);
  assert.equal(r.messages.length, 2);
  assert.deepEqual(r.outbox.map((x) => x.localId), ['l2']);
  assert.equal(m.previewOf({ from: 'me', text: 'Ок\nдо завтра' }), 'Вы: Ок до завтра');
  assert.equal(m.previewOf({ from: 'them', deleted: true }), 'Сообщение удалено');
  assert.equal(m.initials('Анна Котова'), 'АК');
});

test('этап 2: папки «Все», «Непрочитанные», «Сегодня тренировка», «Архив»', () => {
  const chats = [
    { clientRow: 1, name: 'Анна К.', unread: 2, today: true },
    { clientRow: 2, name: 'Игорь', unread: 0, today: false },
    { clientRow: 3, name: 'Ольга', unread: 1, archived: true },
  ];
  assert.deepEqual(m.filterChats(chats, 'all').map((c) => c.clientRow), [1, 2], '«Все» — без архива');
  assert.deepEqual(m.filterChats(chats, 'unread').map((c) => c.clientRow), [1]);
  assert.deepEqual(m.filterChats(chats, 'today').map((c) => c.clientRow), [1]);
  assert.deepEqual(m.filterChats(chats, 'archive').map((c) => c.clientRow), [3]);
  assert.deepEqual(m.filterChats(chats, 'all', 'игор').map((c) => c.clientRow), [2]);
  const labels = m.chatFilters(chats).map((f) => f.label);
  assert.deepEqual(labels, ['Все', 'Непрочитанные 1', 'Сегодня тренировка 1', 'Архив 1']);
  assert.deepEqual(m.chatFilters([{ unread: 0 }]).map((f) => f.value), ['all', 'unread'], 'пустые папки не показываем');
});

test('этап 2: подсветка найденного, «ё» = «е»', () => {
  assert.deepEqual(m.splitHit('Колено ок, но тяжело', 'КОЛЕНО'), ['', 'Колено', ' ок, но тяжело']);
  assert.deepEqual(m.splitHit('Ещё подход', 'еще'), ['', 'Ещё', ' подход']);
  assert.deepEqual(m.splitHit('нет', 'да'), ['нет', '', '']);
});

test('FT-586: черновики и очередь переживают перезапуск только у своего аккаунта', () => {
  const savedWindow = globalThis.window;
  const values = new Map();
  globalThis.window = { localStorage: {
    getItem: (k) => values.get(k) ?? null,
    setItem: (k, v) => values.set(k, v),
    removeItem: (k) => values.delete(k),
  } };
  try {
    const a = m.chatId(null, '', 'account-a');
    const b = m.chatId(null, '', 'account-b');
    values.set('fit:chat-outbox:mine', JSON.stringify([{ localId: 'legacy', text: 'Неизвестный владелец' }]));
    assert.equal(m.saveDraft(a, 'Личный черновик'), true);
    assert.equal(m.saveOutbox(a, [{ localId: 'a1', text: 'Мой текст', pending: true, at: NOW.toISOString() }]), true);
    assert.equal(m.loadDraft(a), 'Личный черновик');
    assert.equal(m.loadDraft(b), '');
    assert.deepEqual(m.loadOutbox(b), []);
    assert.deepEqual(m.loadOutbox(''), []);
    assert.equal(m.loadOutbox(a)[0].failed, true);
    assert.equal(m.loadOutbox(a)[0].pending, false);
    assert.equal(m.loadOutbox(a)[0].localId, 'a1', 'идемпотентный ID сохраняется');
    assert.notEqual(m.chatId(3, 'Анна', 'account-a'), m.chatId(3, 'Борис', 'account-a'));
    assert.equal(m.saveOutbox('', []), false, 'без владельца писать нельзя');
    m.saveOutbox(a, []);
    assert.deepEqual(m.loadOutbox(a), []);
  } finally { globalThis.window = savedWindow; }
});

test('FT-586: переполненное хранилище сообщает об ошибке сохранения', () => {
  const savedWindow = globalThis.window;
  globalThis.window = { localStorage: { setItem() { throw new Error('quota'); } } };
  try {
    const id = m.chatId(null, '', 'a');
    assert.equal(m.saveDraft(id, 'Не терять'), false);
    assert.equal(m.saveOutbox(id, [{ localId: '1', text: 'Не терять' }]), false);
  } finally { globalThis.window = savedWindow; }
});

test('FT-586 ревью #1: временная метка переносит все чаты с сохранением постоянной очереди', () => {
  const original = globalThis.window;
  const values = new Map();
  globalThis.window = { localStorage: {
    get length() { return values.size; }, key: i => [...values.keys()][i],
    getItem: k => values.get(k) ?? null, setItem: (k,v) => values.set(k,v), removeItem: k => values.delete(k),
  } };
  try {
    const from = m.chatId(null, '', 'fOld'), to = m.chatId(null, '', 'uNew');
    m.saveDraft(from, 'Старый черновик');
    m.saveOutbox(from, [{ localId: 'one', text: 'Первое' }]);
    m.saveOutbox(to, [{ localId: 'two', text: 'Второе' }]);
    assert.equal(m.adoptChatAccount('fOld', 'uNew'), true);
    assert.equal(m.loadDraft(to), 'Старый черновик');
    assert.deepEqual(m.loadOutbox(to).map(x => x.localId), ['one', 'two']);
    assert.equal(m.loadDraft(from), '');
    assert.equal(m.adoptChatAccount('fOld', 'uNew'), true, 'повтор безопасен');
    assert.equal(m.canAdoptChatAccount({ account: 'fOld', session: 's1', role: 'client' }, { account: 'uNew', session: 's2', role: 'client' }), false, 'между входами перенос запрещён');
    assert.equal(m.canAdoptChatAccount({ account: 'uOld', session: 's1', role: 'client' }, { account: 'uNew', session: 's1', role: 'client' }), false, 'постоянные аккаунты не объединяются');
    assert.equal(m.canAdoptChatAccount({ account: 'fOld', session: 's1', role: 'client' }, { account: 'uNew', session: 's1', role: 'client' }), true);
  } finally { globalThis.window = original; }
});

test('FT-586 ревью #2: постоянный отказ переживает перезапуск и не повторяется автоматически', () => {
  const original = globalThis.window;
  const values = new Map();
  globalThis.window = { localStorage: { getItem: k => values.get(k) ?? null, setItem: (k,v) => values.set(k,v), removeItem: k => values.delete(k) } };
  try {
    const id = m.chatId(null, '', 'uMine');
    m.saveOutbox(id, [{ localId: '403', text: 'Сохранить', ...m.failedDelivery({ code: 403, message: 'Сообщения ограничены.' }) }]);
    const [saved] = m.loadOutbox(id);
    assert.equal(saved.text, 'Сохранить');
    assert.equal(saved.rejected, true);
    assert.equal(saved.error, 'Сообщения ограничены.');
    assert.equal(m.autoRetry(saved), false);
    assert.equal(m.autoRetry({ failed: true, ...m.failedDelivery({ code: 429 }) }), true);
    assert.equal(m.autoRetry({ failed: true, ...m.failedDelivery({ code: 503 }) }), true);
    assert.equal(m.autoRetry({ failed: true, ...m.failedDelivery({ code: 0 }) }), true);
  } finally { globalThis.window = original; }
});

test('FT-586: 408 и 401 допускают повтор после восстановления очереди', () => {
  const original = globalThis.window;
  const values = new Map();
  globalThis.window = { localStorage: { getItem: k => values.get(k) ?? null, setItem: (k,v) => values.set(k,v), removeItem: k => values.delete(k) } };
  try {
    const id = m.chatId(null, '', 'uMine');
    for (const code of [408, 401]) {
      m.saveOutbox(id, [{ localId: 'retry-' + code, text: 'Текст остаётся', ...m.failedDelivery({ code, message: 'Временный отказ' }) }]);
      const [item] = m.loadOutbox(id);
      assert.equal(item.rejected, false, String(code));
      assert.equal(m.autoRetry(item), true, String(code));
      assert.equal(item.localId, 'retry-' + code);
    }
  } finally { globalThis.window = original; }
});

test('FT-586: каталог коллег, первый диалог и отдельные адреса очереди', () => {
  const client = {clientRow:5, member:'', name:'Анна'};
  const peer = {peerId:5,name:'Анна'};
  const chats = [client, peer];
  assert.deepEqual(m.filterChats(chats,'all'),[client]);
  assert.deepEqual(m.filterChats(chats,'trainers','АнН'),[peer]);
  assert.deepEqual(m.filterChats(chats,'clients'),[client]);
  assert.deepEqual(m.chatTarget(peer),{peerId:5});
  assert.notEqual(m.chatKey(peer),m.chatKey(client));
  assert.deepEqual(m.chatFilters(chats,true).map(f=>f.value),['all','trainers','clients','unread']);
  peer.last={text:'Привет'};
  assert.deepEqual(m.filterChats(chats,'all'),chats);
});
