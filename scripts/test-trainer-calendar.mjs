import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { build } from 'esbuild';
import React from 'react';
import renderer, { act } from 'react-test-renderer';

const output = await build({
  entryPoints: ['src/trainer/TrainerApp.jsx'],
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'node',
  external: ['react'],
  // Стили компонентов (TabBar тянет tabbar-action.css) тесту не нужны
  loader: { '.css': 'empty' },
  plugins: [{
    name: 'trainer-calendar-stubs',
    setup(bundle) {
      const stub = (filter, path) => bundle.onResolve({ filter }, () => ({ path, namespace: 'calendar-test' }));

      stub(/^\.\/screens\.jsx$/, 'trainer-screens');
      stub(/Metrics\.jsx$/, 'metrics');
      stub(/Dashboard\.jsx$/, 'dashboard');
      stub(/Expenses\.jsx$/, 'expenses');
      stub(/Schedule\.jsx$/, 'schedule');
      stub(/ScheduleStats\.jsx$/, 'schedule');
      stub(/client[\\/]ClientApp\.jsx$/, 'client-app');
      stub(/client[\\/]screens\.jsx$/, 'client-screens');
      stub(/Payments\.jsx$/, 'payments');
      stub(/Library\.jsx$/, 'library');
      stub(/Admin\.jsx$/, 'admin');
      stub(/MyGames\.jsx$/, 'my-games');
      stub(/stories\.jsx$/, 'stories');
      stub(/AuthTransfer\.jsx$/, 'transfer');
      stub(/Invites\.jsx$/, 'invites');
      stub(/TrainerProfile\.jsx$/, 'trainer-profile');
      stub(/Appearance\.jsx$/, 'appearance');
      stub(/version\.js$/, 'version');
      stub(/ui\.jsx$/, 'ui');
      stub(/useData\.js$/, 'data');
      stub(/telegram\.js$/, 'telegram');
      stub(/SplitClose\.jsx$/, 'split-close');
      stub(/icons\.jsx$/, 'icons');
      stub(/api\.js$/, 'api');
      // Чаты (FT-808) — свой список и долгий запрос; календарь их не касается
      stub(/chat[\\/]ChatList\.jsx$/, 'chat');

      bundle.onLoad({ filter: /.*/, namespace: 'calendar-test' }, (args) => {
        if (args.path === 'split-close') return { contents: 'export const SplitSection=()=>null;' };
        if (args.path === 'trainer-screens') return {
          loader: 'jsx',
          contents: `import React from 'react';
            export const Clients = ({ onRefresh, refreshRevision }) => <div data-clients data-revision={String(refreshRevision)}><span>Список клиентов</span><button onClick={onRefresh}>Потянуть вниз</button></div>;
            export const Lost=()=>null;
            export const Logs=()=>null; export const Sheets=()=>null; export const Settings=()=>null; export const ClientManage=()=>null;`,
        };
        // apiPublic нужен не этой проверке, а настройке уведомлений,
        // которая приехала в меню тренера. Заглушка отдаёт пустоту: пуши
        // здесь не проверяются, но и ломать сборку они не должны.
        if (args.path === 'api') return {
          contents: 'export const apiMutate=(action, params)=>globalThis.__calendarRefreshHarness.apiMutate(action, params);'
            + ' export const apiWait=()=>new Promise(()=>{}); export const apiPublic=async()=>({});',
        };
        if (args.path === 'ui') return {
          loader: 'jsx',
          contents: `import React from 'react';
            export const BackButton=()=>null; export const SubNav=({children})=>children; export const Chips=()=>null; export const Segmented=()=>null; export const Empty=()=>null; export const ErrorState=()=>null; export const Loading=()=>null; export const Search=()=>null; export const Note=({children})=><div>{children}</div>;
            export const Drawer=({children})=><div>{children}</div>; export const Section=({children})=><section>{children}</section>; export const Panel=({children})=><div>{children}</div>;`,
        };
        if (args.path === 'icons') return {
          loader: 'jsx',
          contents: `import React from 'react'; const I=()=> <i />;
            export const IconPlus=I; export const IconUsers=I; export const IconChart=I; export const IconLog=I; export const IconSheet=I;
            export const IconSliders=I; export const IconMenu=I; export const IconClose=I; export const IconBack=I;
            export const IconPhone=I; export const IconSearch=I; export const IconMoney=I; export const IconRefresh=I; export const IconPlan=I; export const IconCalendar=I; export const IconKey=I; export const IconProgress=I; export const IconEye=I; export const IconPalette=I; export const IconMoon=I; export const IconSunrise=I; export const IconUserPlus=I; export const IconLink=I;`,
        };
        if (args.path === 'chat') return { loader: 'jsx', contents: `export const ChatInbox=({children})=>children; export const TrainerChats=()=>null; export const IconChats=()=>null; export const useChatBadge=()=>0; export const useChatInbox=()=>({ enabled: false, chats: [], unread: 0, setNavigator: ()=>{} });` };
        if (args.path === 'my-games') return { loader: 'jsx', contents: 'export default () => null;' };
        if (args.path === 'library') return { loader: 'jsx', contents: `export default () => null; export const LIBRARY_PANES = [];` };
        if (args.path === 'admin') return { loader: 'jsx', contents: `export default () => null; export const ADMIN_PANES = [{ value: 'stats', label: 'Stats' }]; export const ADMIN_GROUPS = [{ value: 'analytics', label: 'Stats', panes: ['stats'] }]; export const adminGroupOf = () => ADMIN_GROUPS[0]; export const adminPanesOf = () => ADMIN_PANES;` };
        if (args.path === 'metrics') return { loader: 'jsx', contents: `export const Finance=()=>null; export const Clients=()=>null; export const Processes=()=>null;` };
        if (args.path === 'dashboard') return { loader: 'jsx', contents: `export const Dashboard=()=>null;` };
        if (args.path === 'schedule') return { loader: 'jsx', contents: `export default () => null;` };
        if (args.path === 'expenses') return { loader: 'jsx', contents: `export const Expenses=()=>null;` };
        if (args.path === 'client-screens') return { contents: `export const Overview=()=>null; export const Plan=()=>null; export const Progress=()=>null; export const Nutrition=()=>null; export const WorkoutJournal=()=>null;` };
        if (args.path === 'client-app') return { loader: 'jsx', contents: `export default function ClientApp(){ return null; }` };
        if (args.path === 'payments') return { loader: 'jsx', contents: `export const Payments=()=>null;` };
        if (args.path === 'stories') return { loader: 'jsx', contents: `export const Stories=()=>null;` };
        if (args.path === 'transfer') return { loader: 'jsx', contents: `export const TelegramTransferCard=()=>null;` };
        if (args.path === 'invites') return { loader: 'jsx', contents: `export const Invites=()=>null;` };
        if (args.path === 'trainer-profile') return { loader: 'jsx', contents: `export default () => null;` };
        if (args.path === 'appearance') return { loader: 'jsx', contents: `export default () => null;` };
        if (args.path === 'version') return { contents: `export const APP_VERSION='test';` };
        if (args.path === 'data') return { contents: `export const useData=()=>({loading:false,data:{clients:[]},error:null,reload(){}});` };
        if (args.path === 'telegram') return { contents: `export const haptic=()=>{}; export const getThemeMode=()=> 'auto'; export const setThemeMode=(value)=>value;` };
        return null;
      });
    },
  }],
});

const module = { exports: {} };
vm.runInThisContext('(function(require,module,exports){' + output.outputFiles[0].text + '\n})')(
  createRequire(import.meta.url), module, module.exports,
);
const TrainerApp = module.exports.default;

test('локальное расписание пересчитывается в фоне при входе и повторный запуск не дублируется', async () => {
  let calls = 0;
  let finish;
  globalThis.__calendarRefreshHarness = {
    apiMutate(action, params) {
      calls += 1;
      assert.equal(action, 'trainer.schedule.refresh');
      assert.deepEqual(params, {});
      return new Promise((resolve) => { finish = resolve; });
    },
  };

  let tree;
  await act(async () => {
    tree = renderer.create(React.createElement(TrainerApp, { me: { name: 'Тренер' } }));
  });

  const clients = () => tree.root.findByProps({ 'data-clients': true });
  assert.equal(calls, 1, 'автоматический запуск происходит один раз');
  assert.equal(clients().props['data-revision'], '0');
  assert.equal(clients().findByType('span').children.join(''), 'Список клиентов', 'панель не заблокирована запросом');

  await act(async () => {
    clients().findByType('button').props.onClick();
    clients().findByType('button').props.onClick();
  });
  assert.equal(calls, 1, 'повторный запуск (страницу потянули вниз) присоединяется к идущему запросу');

  await act(async () => {
    finish({ trainings: 12, clients: 4, mirrorUpdated: true });
    await Promise.resolve();
  });

  assert.equal(clients().props['data-revision'], '1', 'после пересчёта список перечитывается');

  tree.unmount();
  delete globalThis.__calendarRefreshHarness;
});

test('тренер не владелец: календарь не пересчитывается, логов и заявок тренеров в меню нет', async () => {
  let calls = 0;
  globalThis.__calendarRefreshHarness = { apiMutate() { calls += 1; return Promise.resolve({}); } };

  let tree;
  await act(async () => {
    tree = renderer.create(React.createElement(TrainerApp, { me: { name: 'Мария', owner: false } }));
  });

  assert.equal(calls, 0, 'общий пересчёт доступен только владельцу');
  const labels = tree.root.findAll((node) => node.props && node.props.className === 'app-menu__tile-label')
    .map((node) => node.children.join(''));
  assert.ok(!labels.includes('Расходы'));
  assert.ok(!labels.includes('Журнал тренировок'));
  assert.ok(!labels.includes('Оформление'));
  assert.ok(labels.includes('Настройки'));
  assert.ok(!labels.includes('Логи'));
  assert.ok(!labels.includes('Управление'), 'панели владельца у тренера нет');
  assert.ok(labels.includes('Мои тренировки'), 'свои тренировки доступны обычному тренеру');

  tree.unmount();

  await act(async () => {
    tree = renderer.create(React.createElement(TrainerApp, { me: { name: 'Константин', owner: true } }));
  });
  const ownerLabels = tree.root.findAll((node) => node.props && node.props.className === 'app-menu__tile-label')
    .map((node) => node.children.join(''));
  assert.ok(ownerLabels.includes('Управление'), 'у владельца — есть');
  // Логи — вкладкой в «Управлении», отдельного пункта меню нет (FT-562)
  assert.ok(!ownerLabels.includes('Логи'));
  tree.unmount();
  delete globalThis.__calendarRefreshHarness;
});

test('«Мои тренировки»: отдельное согласие не отмечено заранее и открывает раздел после сохранения', async () => {
  let consented = false;
  const calls = [];
  globalThis.__calendarRefreshHarness = {
    apiMutate(action, params) {
      calls.push([action, params]);
      if (action === 'trainer.self.accept') {
        consented = true;
        return Promise.resolve({ consent: true, version: params.version });
      }
      if (action === 'trainer.self' && !consented) return Promise.reject(Object.assign(new Error('Подтвердите согласие.'), { code: 409 }));
      if (action === 'trainer.self') return new Promise(() => {});
      return Promise.resolve({});
    },
  };

  let tree;
  await act(async () => {
    tree = renderer.create(React.createElement(TrainerApp, { me: { name: 'Мария', owner: false } }));
  });
  const mineLabel = tree.root.findAll((node) => node.props && node.props.className === 'app-menu__tile-label')
    .find((node) => node.children.join('') === 'Мои тренировки');
  let action = mineLabel;
  while (action && typeof action.props.onClick !== 'function') action = action.parent;
  assert.ok(action, 'пункт меню кликабельный');
  await act(async () => {
    action.props.onClick();
    await Promise.resolve();
    await Promise.resolve();
  });

  const checkbox = tree.root.findByType('input');
  const button = tree.root.findAllByType('button').find((node) => /Продолжить/.test(node.children.join('')));
  assert.equal(checkbox.props.checked, false, 'галочка пуста');
  assert.equal(button.props.disabled, true, 'кнопка заблокирована без согласия');
  await act(async () => checkbox.props.onChange({ target: { checked: true } }));
  assert.equal(button.props.disabled, false);
  await act(async () => {
    button.props.onClick();
    await Promise.resolve();
    await Promise.resolve();
  });
  assert.deepEqual(calls.find(([action]) => action === 'trainer.self.accept')[1], {
    accept: true, version: '2026-12-01', device: calls.find(([action]) => action === 'trainer.self.accept')[1].device,
  });
  assert.ok(consented);
  tree.unmount();
  delete globalThis.__calendarRefreshHarness;
});
