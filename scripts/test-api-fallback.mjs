import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { build } from 'esbuild';

/**
 * Запасной адрес API (27.09.2026: api.fitness100.ru, запасной — прежний
 * nip.io того же сервера). Основной не соединился — идём на запасной, в
 * том числе за тренировками: это тот же сервер. Не дождались ответа — не
 * идём: запрос мог дойти, и повтор записи задвоил бы её.
 */

const store = new Map();
globalThis.localStorage = new Proxy({
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
}, {
  ownKeys: () => [...store.keys()],
  getOwnPropertyDescriptor: (t, k) => (store.has(k) ? { enumerable: true, configurable: true, value: store.get(k) } : Reflect.getOwnPropertyDescriptor(t, k)),
});
globalThis.window = globalThis.window || { location: { search: '', href: 'https://x/' }, addEventListener() {} };

let mode = 'refused';
const hosts = [];
const methods = [];
globalThis.fetch = (url, init = {}) => {
  if (String(url).includes('config.json')) {
    return Promise.resolve({ ok: true, json: async () => ({ apiUrl: 'https://api.primary.test', fallbackUrl: 'https://spare.test' }) });
  }
  hosts.push(new URL(url).host);
  methods.push(init.method);
  if (String(url).includes('primary')) {
    if (mode === 'refused') return Promise.reject(new TypeError('getaddrinfo ENOTFOUND'));
    if (mode === 'too-big') return Promise.resolve({ ok: false, status: 413, headers: { get: () => 'text/html' }, json: async () => { throw new SyntaxError('not json'); } });
    return new Promise((_, reject) => init.signal && init.signal.addEventListener('abort', () => { const e = new Error('aborted'); e.name = 'AbortError'; reject(e); }));
  }
  return Promise.resolve({ ok: true, json: async () => ({ ok: true, data: { from: 'spare' } }) });
};

const output = await build({ entryPoints: ['src/api.js'], bundle: true, write: false, format: 'cjs', platform: 'node',
  define: { 'import.meta.env.VITE_MOCK': '"0"', 'import.meta.env.VITE_API_URL': '""', 'import.meta.env.PROD': 'false', 'import.meta.env.DEV': 'false' } });
const mod = { exports: {} };
vm.runInThisContext('(function(require,module,exports){' + output.outputFiles[0].text + '\n})')(createRequire(import.meta.url), mod, mod.exports);
const { api, apiMutate, apiPublic } = mod.exports;

test('FT-552: ответы и выключатель только POST на основной сервер, без GET и внешнего резерва', async () => {
  mode = 'refused'; hosts.length = 0; methods.length = 0;
  await assert.rejects(apiMutate('client.onboarding.save', { answers: { goal: 'fitness' }, revision: 0, step: 0 }), /не отвечает/);
  await assert.rejects(apiPublic('client.onboarding.get'), /не отвечает/);
  assert.deepEqual(hosts, ['api.primary.test', 'api.primary.test']);
  assert.deepEqual(methods, ['POST', 'POST']);
});

test('основной не соединился — тренировки и остальное через запасной', async () => {
  mode = 'refused'; hosts.length = 0;
  const res = await api('workout.list', {}, { fresh: true });
  assert.equal(res.from, 'spare');
  assert.deepEqual([...new Set(hosts)], ['api.primary.test', 'spare.test']);
});

test('основной не ответил за 20 с — на запасной не идём, запись не задваивается', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  mode = 'silent'; hosts.length = 0;
  const pending = apiMutate('payment.create', { clientRow: 3, price: 2000, count: 1 }).then(() => null, (e) => e);
  await Promise.resolve();
  for (let i = 0; i < 5; i += 1) { t.mock.timers.tick(5000); await new Promise((r) => setImmediate(r)); }
  const error = await pending;
  assert.match(String(error && error.message), /не отвечает/);
  assert.ok(!hosts.includes('spare.test'), 'оплата не ушла второй раз на запасной адрес');
});

test('16.10.2026: nginx отверг запрос как слишком большой (413) — не повторяем GET-ом и не идём на запасной', async () => {
  mode = 'too-big'; hosts.length = 0; methods.length = 0;
  const error = await apiMutate('plan.save', { clientRow: 15, month: 'Октябрь 2026', blocks: [] }).then(() => null, (e) => e);
  assert.match(String(error && error.message), /Слишком много данных/);
  assert.equal(error.code, 413);
  assert.deepEqual(methods, ['POST'], 'ключ входа и программа не ушли в адрес запроса');
  assert.deepEqual(hosts, ['api.primary.test']);
});

test('FT-586: отказ POST не переносит согласие и переписку в адрес запроса', async () => {
  mode = 'refused'; hosts.length = 0; methods.length = 0;
  for (const action of ['chat.consent', 'chat.send']) {
    await mod.exports.apiOnce(action, { purpose:'direct', text:'Личное' }).catch(() => {});
  }
  assert.ok(methods.length >= 2);
  assert.ok(methods.every(method => method === 'POST'));
});

test('FT-831: создание сплита не переносит имена в адрес запроса', async () => {
  mode = 'refused'; hosts.length = 0; methods.length = 0;
  await apiMutate('trainer.split.create', { members: [{ row: 3 }, { name: 'Юля' }] }).catch(() => {});
  assert.ok(methods.length);
  assert.ok(methods.every(method => method === 'POST'));
});
