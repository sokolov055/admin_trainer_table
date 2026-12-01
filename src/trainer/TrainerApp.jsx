import { useReturnScroll } from '../scroll.js';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Clients, Lost, Settings, ClientManage } from './screens.jsx';
import { Finance, Clients as ClientMetrics } from './Metrics.jsx';
import { Dashboard } from './Dashboard.jsx';
import { Expenses } from './Expenses.jsx';
import ClientApp from '../client/ClientApp.jsx';
import { PlankAccess } from '../plank-access.js';
import { MatchSessionProvider } from '../MatchSession.jsx';
import { Overview, Plan, Progress, Nutrition } from '../client/screens.jsx';
import { Payments } from './Payments.jsx';
import { Stories } from '../stories.jsx';
import { TelegramTransferCard } from '../AuthTransfer.jsx';
import { APP_VERSION } from '../version.js';
import { BackButton, Chips, Drawer, Empty, ErrorState, Loading, Search, Section, Segmented, SubNav } from '../ui.jsx';
import { useData } from '../useData.js';
import { apiMutate } from '../api.js';
import { haptic } from '../telegram.js';
import { useBackGesture, useTabGesture, rememberTab, captureScreen } from '../gestures.jsx';
import TabBar from '../TabBar.jsx';
import { useKeptTabs } from '../keptTabs.js';
import { useViewMotion, byOrder } from '../viewMotion.js';
import NavTabs from '../NavTabs.jsx';
import {
  IconUsers, IconChart, IconSliders, IconMenu, IconClose, IconPhone, IconSearch, IconMoney,
  IconPlan, IconCalendar, IconKey, IconProgress, IconEye, IconPalette, IconPlus, IconUserPlus, IconLink,
} from '../icons.jsx';
import { WorkoutJournal } from '../client/screens.jsx';
import { Deferred, lazyPage } from '../lazy.js';
import Library, { LIBRARY_PANES } from './Library.jsx';
import Schedule from './Schedule.jsx';
import Admin, { ADMIN_PANES, ADMIN_GROUPS, adminGroupOf, adminPanesOf } from './Admin.jsx';
import TrainerProfile from './TrainerProfile.jsx';
import Appearance from '../Appearance.jsx';
import { screensNote } from '../native-bridge.js';
import { useSelfCard, selfPick } from './selfCard.js';
import './trainer.css';
import { ChatInbox, TrainerChats, IconChats, useChatBadge, useChatInbox } from '../chat/ChatList.jsx';
import { accountOf } from '../offline-account.js';

// Игры тяжёлые (картинки, звук) — грузятся, только когда открыли вкладку
const MyGames = lazyPage(() => import('./MyGames.jsx'));

/**
 * Панель тренера.
 *
 * Карточка клиента переиспользует ЭКРАНЫ КЛИЕНТА, передавая им clientRow.
 * Второй набор «то же, но для тренера» пришлось бы править дважды, и рано
 * или поздно две версии разошлись бы.
 *
 * Навигация разложена по частоте обращения, а не по количеству экранов.
 * Внизу — то, что открывают каждый день: список клиентов и показатели.
 * Остальное живёт в боковом меню: логи и листы нужны, когда что-то не
 * сошлось, настройки — один раз. Шесть равноправных вкладок внизу делали
 * вид, что всё это одинаково срочно, и переполняли панель.
 */

/** Разделы и экраны меню: разделы — по порядку, меню — «глубже», справа */
function screenDirection(order) {
  return (prev, next) => {
    const deep = (v) => v === 'card' || v === 'preview';
    if (deep(next)) return 1;
    if (deep(prev)) return -1;
    const a = order.indexOf(prev);
    const b = order.indexOf(next);
    if (b < 0) return 1;
    if (a < 0) return -1;
    return b >= a ? 1 : -1;
  };
}

const visibleMain = () => document.querySelector('#root .app > main:not([hidden])');

const ALL_TABS = [
  { id: 'clients', label: 'Клиенты', Icon: IconUsers },
  // Расписание всех тренеров хранится в Fit Track.
  { id: 'schedule', label: 'Расписание', Icon: IconCalendar },
  // Библиотека: шаблоны программ и тренировок, упражнения. Отсюда
  // программы раскладываются клиентам за минуту (Library.jsx).
  // «Библиотека», а не «Шаблоны» (FT-567): здесь ещё упражнения, тренажёры
  // и блюда — прежнее название их не обещало
  // Переписка с клиентами (FT-808): пятой вкладкой, со счётчиком
  { id: 'chats', label: 'Чаты', Icon: IconChats },
  { id: 'library', label: 'Библиотека', Icon: IconPlan },
  { id: 'dashboard', label: 'Сводка', Icon: IconChart },
];

/*
 * owner — только владельцу сервиса. «Управление» (логи, тренеры) — его хозяйство;
 * другой тренер получил бы на них отказ сервера (api/routes.js, owner).
 */
const MENU = [
  // Журнал тренировок клиента — все его занятия по месяцам, свободные и
  // отменённые; то же занятие, что в «Выполненных» его программы
  // Свои тренировки тренера — как у клиента, но правит он сам. Пока
  // только владельцу: данные о здоровье других тренеров — после
  // юридической проверки (docs/legal/2026-09-28-my-workouts.md)
  { id: 'my-workouts', label: 'Мои тренировки', note: 'Своя программа, прогресс и питание', Icon: IconPlan, owner: true },
  { id: 'journal', label: 'Журнал тренировок', note: 'Все занятия клиента', Icon: IconProgress },
  { id: 'expenses', label: 'Расходы', note: 'Аренда, реклама — всё, что съедает прибыль', Icon: IconMoney },
  // Профиль для каталога (FT-548): клиенты видят его после проверки владельцем
  { id: 'profile', label: 'Мой профиль', note: 'Как вас увидят клиенты в каталоге', Icon: IconUsers },
  // «Клиентская версия» — не в меню, а кнопкой в карточке каждого клиента
  // (решение владельца 01.10.2026): заходят в неё через карточку
  // Панель владельца сервиса (FT-562): аналитика, тренеры, тарифы, флаги,
  // логи. Заявки тренеров и журнал действий теперь здесь же — вкладками
  { id: 'admin', label: 'Управление', note: 'Аналитика, тренеры, тарифы, флаги, вид, версии', Icon: IconKey, owner: true },
  // Тема и персональные цвета (21.10.2026) — тем же экраном, что у клиента
  { id: 'appearance', label: 'Оформление', note: 'Тема и персональные цвета', Icon: IconPalette },
  { id: 'settings', label: 'Настройки', note: 'Уведомления и выход', Icon: IconSliders },
];

/** Клиенты: работающие и ушедшие — один список людей в двух состояниях,
 *  поэтому это подразделы одного раздела, а не соседние вкладки. */
const CLIENT_PANES = [
  { value: 'active', label: 'Текущие' },
  { value: 'lost', label: 'Ушедшие' },
];

/**
 * Сводка: обзор и три стороны одного BSC — деньги, клиенты, процессы.
 * С 20.10.2026 видна каждому тренеру по своим клиентам (сервер отбирает
 * по trainer_id), а не только владельцу. Отмены и переносы — внутри
 * «Процессов» за тот же период, а не отдельной вкладкой.
 */
const DASH_PANES = [
  { value: 'overview', label: 'Обзор' },
  // «Деньги», как и сторона внутри обзора и заголовок вкладки: одно слово
  // на одно и то же (аудит 24.10.2026)
  { value: 'finance', label: 'Деньги' },
  { value: 'clients', label: 'Клиенты' },
];

/**
 * Владелец сервиса или тренер со своими клиентами. Старый сервер флага не
 * присылает — тогда это владелец: тренер был один.
 */
const isOwner = (me) => !me || me.owner !== false;
const forRole = (list, owner) => list.filter((item) => owner || !item.owner);

/**
 * Разделы карточки клиента.
 *
 * «Оплаты» есть только здесь, в панели тренера: это единственное место,
 * где данные меняются, и клиенту такой экран не нужен и не должен быть
 * доступен. Права всё равно проверяет сервер, но и показывать кнопку,
 * которая заведомо откажет, незачем.
 */
const CLIENT_VIEWS = [
  { value: 'overview', label: 'Обзор', Screen: Overview },
  { value: 'payments', label: 'Оплаты', Screen: null },
  { value: 'plan', label: 'Тренировки', Screen: Plan },
  { value: 'progress', label: 'Прогресс', Screen: Progress },
  { value: 'nutrition', label: 'Питание', Screen: Nutrition },
];

/** Чаты (FT-808) — один список на всё приложение: значок вкладки и экран */
export default function TrainerApp(props) {
  return <ChatInbox key={accountOf(props.me)} account={accountOf(props.me)} role="trainer"><TrainerPanel {...props} /></ChatInbox>;
}

function TrainerPanel({ me }) {
  const chatBadge = useChatBadge();
  // «Чаты» — только когда сервер их включил (флаг владельца CHAT)
  const chatsOn = useChatInbox().enabled;
  const TABS = chatsOn ? ALL_TABS : ALL_TABS.filter((t) => t.id !== 'chats');
  const owner = isOwner(me);
  // «Управление» — только когда сервер сам сказал owner: true: старый сервер
  // этих действий не знает, и пункт отвечал бы ошибкой
  const MENU_ITEMS = forRole(MENU, owner).filter((m) => m.id !== 'admin' || (me && me.owner === true));
  const VIEWS = TABS.concat(MENU_ITEMS);
  const DASH = forRole(DASH_PANES, owner);
  const [view, setView] = useState('clients');
  const [clientPane, setClientPane] = useState('active');
  const [dashPane, setDashPane] = useState(DASH[0].value);
  const [libPane, setLibPane] = useState('program');
  const [adminPane, setAdminPane] = useState(ADMIN_PANES[0].value);
  // «Управление» двумя уровнями (аудит 24.10.2026): группа в шапке,
  // подраздел — переключателем над экраном. Вернулись в группу — на тот
  // подраздел, где были, а не на первый
  const adminGroup = adminGroupOf(adminPane);
  const adminLast = useRef({});
  adminLast.current[adminGroup.value] = adminPane;
  const pickAdminGroup = (value) => {
    const g = ADMIN_GROUPS.find((x) => x.value === value) || ADMIN_GROUPS[0];
    setAdminPane(adminLast.current[g.value] || g.panes[0]);
    haptic();
  };
  const [menuOpen, setMenuOpen] = useState(false);
  // «+» в шапке «Клиентов»: меню из двух пунктов и что из него открыто
  // ('add' | 'link') — вместо двух кнопок во всю ширину над списком
  // (аудит 24.10.2026)
  const [addMenu, setAddMenu] = useState(false);
  const [adding, setAdding] = useState(null);
  const [openClient, setOpenClient] = useState(null);
  // С какого раздела открыть карточку: из расписания — сразу «Тренировки»
  const [openView, setOpenView] = useState('overview');
  // Откуда открыли — туда и «назад»: из расписания карточка возвращает к занятию
  const [openFrom, setOpenFrom] = useState('К списку');
  const openCard = (client, at = 'overview', from = 'К списку') => {
    captureScreen('client-card'); setOpenView(at); setOpenFrom(from); setOpenClient(client);
  };
  // Карточка в чате (тренировка, замеры, питание) ведёт в раздел карточки клиента
  const chatInbox = useChatInbox();
  const openCardRef = useRef(openCard);
  openCardRef.current = openCard;
  useEffect(() => {
    chatInbox.setNavigator(({ section, clientRow, name }) => {
      if (clientRow) openCardRef.current({ row: clientRow, name }, section, 'К чатам');
    });
    return () => chatInbox.setNavigator(null);
  }, [chatInbox.setNavigator]); // eslint-disable-line react-hooks/exhaustive-deps
  const [previewClient, setPreviewClient] = useState(null);

  // Вкладка, с которой ушли в боковое меню: «назад» из расходов или логов
  // возвращает туда, откуда пришли, а не на первую вкладку.
  const [lastTab, setLastTab] = useState('clients');
  const inMenu = !TABS.some((t) => t.id === view);

  // Смахнуть вправо — назад. Порядок важен только при одновременном
  // открытии: карточка и просмотр глазами клиента перекрывают меню.
  // Назад пальцем — только с экранов бокового меню (на раздел, откуда
  // пришли) и из карточки клиента, открытой внутри раздела. Просмотр
  // глазами клиента ведёт себя как само клиентское приложение: там
  // смахивание листает разделы, а выход — кнопкой «К тренеру».
  useBackGesture(() => setView(lastTab), inMenu && !openClient && !previewClient);
  useBackGesture(() => setAddMenu(false), addMenu && !openClient && !previewClient);

  // Листать «Клиенты» и «Сводку» пальцем — пока открыт раздел, а не
  // карточка или экран меню. Функция перехода объявлена ниже ранних
  // возвратов, поэтому берём её через ref на момент жеста.
  // Разделы, где уже были, не пересобираются — прячутся (см. keptTabs.js)
  const tabs = useKeptTabs(view, TABS.map((t) => t.id));

  const goRef = useRef(null);
  useTabGesture({
    tabs: TABS,
    active: view,
    go: (id) => goRef.current && goRef.current(id),
    // За последним разделом — боковое меню: смахнуть влево открывает его
    openMenu: () => { setMenuOpen(true); haptic(); },
    closeMenu: () => setMenuOpen(false),
    enabled: !inMenu && !openClient && !previewClient,
  });

  // Переходы по нажатию — въезд на 320 мс (viewMotion.js)
  const screen = previewClient ? 'preview' : openClient ? 'card' : view;
  // Из карточки клиента — на то же место в списке клиентов
  useReturnScroll(!!(openClient || previewClient));
  useViewMotion(screen, {
    direction: screenDirection(TABS.map((t) => t.id)),
    target: () => (screen === 'card' || screen === 'preview' ? document.querySelector('#root .app') : visibleMain()),
  });
  const paneTarget = () => { const m = visibleMain(); return m && m.firstElementChild; };
  useViewMotion(clientPane, { direction: byOrder(CLIENT_PANES.map((p) => p.value)), target: paneTarget });
  useViewMotion(dashPane, { direction: byOrder(DASH.map((p) => p.value)), target: paneTarget });
  useViewMotion(libPane, { direction: byOrder(LIBRARY_PANES.map((p) => p.value)), target: paneTarget });
  // Едет экран подраздела, а не переключатель над ним
  useViewMotion(adminPane, {
    direction: byOrder(ADMIN_PANES.map((p) => p.value)),
    target: () => { const m = visibleMain(); return m && (m.querySelector('[data-admin-pane]') || m.firstElementChild); },
  });
  const [scheduleRevision, setScheduleRevision] = useState(0);
  const scheduleRequest = useRef(null);

  // Пересчитываем локальные занятия перед обновлением балансов.
  // Запросы входа и обновления жестом объединяются.
  const runScheduleRefresh = useCallback(() => {
    // Общий пересчёт доступен владельцу; остальные обновляют свои данные.
    if (!owner) return Promise.resolve(null);
    if (scheduleRequest.current) return scheduleRequest.current;

    const request = apiMutate('trainer.schedule.refresh', {}, { quiet: true })
      .then((result) => {
        setScheduleRevision((value) => value + 1);
        return result;
      })
      // Фоновая ошибка не закрывает панель: старые данные полезнее
      // полноэкранного отказа, а повтор — потянуть страницу вниз
      .catch(() => null)
      .finally(() => { scheduleRequest.current = null; });

    scheduleRequest.current = request;
    return request;
  }, [owner]);

  useEffect(() => { runScheduleRefresh(); }, [runScheduleRefresh]);

  if (previewClient) {
    return (
      <PlankAccess.Provider value={previewClient.test === true}>
        <MatchSessionProvider key={previewClient.row}>
        <ClientApp
          me={{ ...me, name: previewClient.name }}
          clientRow={previewClient.row}
          preview={{
            // Открыли из карточки — туда же и возвращаемся: карточка
            // (openClient) под просмотром никуда не делась
            onChange: () => { setPreviewClient(null); haptic(); },
            onExit: () => { setPreviewClient(null); if (!openClient) setView('clients'); haptic(); },
            single: !!openClient,
          }}
        />
        </MatchSessionProvider>
      </PlankAccess.Provider>
    );
  }

  // Карточка клиента — поверх, а панель под ней остаётся на месте, скрытой:
  // раньше список «Клиенты» при каждом возврате из карточки строился заново
  // и перечитывал данные — выглядело как обновление. Свежие данные он и так
  // получит после любой записи (onMutated) и по «потянуть вниз»
  const card = openClient && (
    <ClientDetail
      key={openClient.row + ':' + openView}
      client={openClient}
      initialView={openView}
      backLabel={openFrom}
      onBack={() => setOpenClient(null)}
      onPreview={(client) => { captureScreen('card'); setPreviewClient(client); haptic(); }}
    />
  );

  const current = VIEWS.find((v) => v.id === view) || VIEWS[0];

  const go = (id) => {
    tabs.leave();
    // Раздел, с которого уходят, запоминаем — его покажет листание
    if (!inMenu && id !== view) rememberTab(view);
    if (TABS.some((t) => t.id === id)) setLastTab(id);
    // Уход с вкладки в экран меню — снимок для жеста «назад»
    else if (!inMenu) captureScreen();
    setView(id);
    setMenuOpen(false);
    haptic();
  };
  goRef.current = go;

  const switchPane = (setter) => (value) => {
    setter(value);
    haptic();
  };

  return (
    <>
    {card}
    <div className="app" hidden={!!openClient}>
      <header className="app__header">
        {/* Экран меню закрывает нижние вкладки — видимый путь назад, туда,
            откуда пришли (FT-567); смахнуть вправо делает то же */}
        {inMenu && <BackButton label={(TABS.find((t) => t.id === lastTab) || TABS[0]).label} onClick={() => go(lastTab)} />}
        <div className="app__bar">
          <div className="app__headline">
            {/* Без подписи «Панель тренера · Имя»: она повторялась под каждой
                вкладкой и ничего не сообщала (аудит 24.10.2026) */}
            <h1 className="app__title">{current.label}</h1>
          </div>
          <div className="app__actions">
            {view === 'clients' && clientPane === 'active' && (
              <div className="header-add">
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Новый клиент"
                  aria-haspopup="menu"
                  aria-expanded={addMenu}
                  onClick={() => { setAddMenu((m) => !m); haptic(); }}
                >
                  <IconPlus size={24} />
                </button>
                {addMenu && (
                  <>
                    <div className="header-add__scrim" onClick={() => setAddMenu(false)} aria-hidden="true" />
                    <div className="header-add__menu" role="menu" aria-label="Новый клиент">
                      <button type="button" role="menuitem" className="header-add__item"
                        onClick={() => { setAddMenu(false); setAdding('add'); haptic(); }}>
                        <IconUserPlus size={18} />Добавить клиента
                      </button>
                      <button type="button" role="menuitem" className="header-add__item"
                        onClick={() => { setAddMenu(false); setAdding('link'); haptic(); }}>
                        <IconLink size={18} />Привязать по ID или ссылке
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
            <button
              className="icon-button"
              onClick={() => { setMenuOpen(true); haptic(); }}
              aria-label="Меню"
              aria-expanded={menuOpen}
              aria-haspopup="dialog"
            >
              <IconMenu size={22} />
            </button>
          </div>
        </div>

        {/* Переключатель подразделов живёт в шапке, а не в теле экрана:
            ниже у списков свои фильтры, и два одинаковых ряда подряд
            читались бы как один длинный набор кнопок. */}
        {view === 'clients' && (
          <SubNav>
            <Chips items={CLIENT_PANES} value={clientPane} onChange={switchPane(setClientPane)} variant="nav" />
          </SubNav>
        )}
        {view === 'dashboard' && (
          <Chips items={DASH} value={dashPane} onChange={switchPane(setDashPane)}
            variant="nav" className="summary-nav" label="Разделы сводки" />
        )}
        {view === 'library' && (
          <SubNav>
            <Chips items={LIBRARY_PANES.filter(p => p.value !== 'foods' || owner)} value={libPane} onChange={switchPane(setLibPane)} variant="nav" />
          </SubNav>
        )}
        {view === 'admin' && (
          <SubNav>
            <Chips items={ADMIN_GROUPS} value={adminGroup.value} onChange={pickAdminGroup} variant="nav" label="Группы управления" />
          </SubNav>
        )}
      </header>

      {/* «Клиенты» и «Сводка» — свои страницы, и посещённая не
          пересобирается: спрятанная ждёт с данными и прокруткой, переход
          мгновенный. Внутри раздела подразделы по-прежнему сменяются. */}
      {tabs.shown('clients') && (
        <main
          className="app__body"
          hidden={view !== 'clients'}
          data-kept={tabs.kept('clients') ? '' : undefined}
        >
          <div key={clientPane}>
            {/* Те же сторис и тем же составом, что видят клиенты: тренер
                должен знать, о чём приложение сейчас им рассказывает, не
                заходя в чужую роль и не выспрашивая. Место — список клиентов:
                первый экран панели, ровно как обзор у клиента. */}
            {clientPane === 'active' && <TelegramTransferCard />}
            {/* Приглашения по общей ссылке сняты с экрана: клиент теперь
                заводится из своей карточки персональной ссылкой. Страница,
                на которую ведут уже разосланные приглашения
                (InviteRegistration.jsx), никуда не делась. */}
            {clientPane === 'active' && <Stories role="trainer" />}
            {clientPane === 'active' && (
              <Clients
                onOpenClient={(client) => openCard(client)}
                onRefresh={runScheduleRefresh}
                refreshRevision={scheduleRevision}
                adding={adding}
                onAdding={setAdding}
                onGo={go}
              />
            )}
            {clientPane === 'lost' && <Lost />}
          </div>
        </main>
      )}

      {tabs.shown('schedule') && (
        <main
          className="app__body"
          hidden={view !== 'schedule'}
          data-kept={tabs.kept('schedule') ? '' : undefined}
        >
          <Schedule
            active={view === 'schedule' && !openClient}
            onMenu={() => { setMenuOpen(true); haptic(); }}
            onOpenClient={(client, at) => openCard(client, at, 'К занятию')}
          />
        </main>
      )}

      {tabs.shown('dashboard') && (
        <main
          className="app__body"
          hidden={view !== 'dashboard'}
          data-kept={tabs.kept('dashboard') ? '' : undefined}
        >
          <div key={dashPane} className="summary-content">
            {dashPane === 'overview' && (
              <Dashboard
                onGo={(pane) => switchPane(setDashPane)(['process', 'processes'].includes(pane) ? 'clients' : pane)}
                onOpenClient={(client, at) => openCard(client, at, 'К обзору')}
              />
            )}
            {dashPane === 'finance' && <Finance onExpenses={() => go('expenses')} />}
            {dashPane === 'clients' && <ClientMetrics onOpenClient={(client, at) => openCard(client, at, 'К клиентам')} />}
          </div>
        </main>
      )}

      {tabs.shown('chats') && (
        <main
          className="app__body"
          hidden={view !== 'chats'}
          data-kept={tabs.kept('chats') ? '' : undefined}
        >
          <TrainerChats />
        </main>
      )}

      {tabs.shown('library') && (
        <main
          className="app__body"
          hidden={view !== 'library'}
          data-kept={tabs.kept('library') ? '' : undefined}
        >
          <div key={libPane}>
            <Library pane={libPane} owner={owner} onOpenClient={(client, at) => openCard(client, at, 'К программе')} />
          </div>
        </main>
      )}

      {inMenu && (
      <main className="app__body" key={view}>
        {view === 'my-workouts' && <MyWorkouts />}
        {view === 'journal' && <JournalScreen owner={owner} />}
        {view === 'expenses' && <Expenses />}
        {view === 'profile' && <TrainerProfile />}
        {view === 'admin' && owner && (
          <>
            {adminGroup.panes.length > 1 && (
              <div className="admin-panes">
                <Segmented track label={adminGroup.label} items={adminPanesOf(adminGroup)} value={adminPane} onChange={switchPane(setAdminPane)} />
              </div>
            )}
            <div key={adminPane} data-admin-pane=""><Admin pane={adminPane} /></div>
          </>
        )}
        {view === 'appearance' && <Appearance />}
        {view === 'settings' && <Settings owner={owner} />}
        {view === 'client-preview' && <ClientPreviewPicker onSelect={(client) => { captureScreen('client-preview'); setPreviewClient(client); }} />}
      </main>
      )}

      <TabBar tabs={TABS.map((t) => (t.id === 'chats' ? { ...t, badge: chatBadge } : t))} active={view} onSelect={go} />

      <Drawer open={menuOpen} onClose={() => setMenuOpen(false)} label="Меню">
        <div className="menu__head">
          <span className="menu__title">Ещё</span>
          <button className="icon-button" onClick={() => { setMenuOpen(false); haptic(); }} aria-label="Закрыть меню">
            <IconClose size={20} />
          </button>
        </div>

        <div className="menu__list">
          {MENU_ITEMS.map((m) => {
            const Icon = m.Icon;
            const active = m.id === view;
            return (
              <button
                key={m.id}
                className={'menu__item' + (active ? ' menu__item--active' : '')}
                onClick={() => go(m.id)}
                aria-current={active ? 'page' : undefined}
              >
                <span className="menu__icon"><Icon size={20} /></span>
                <span className="menu__text">
                  <span className="menu__label">{m.label}</span>
                  <span className="menu__note">{m.note}</span>
                </span>
              </button>
            );
          })}
        </div>

        {/* Версия — внизу меню, самой тихой строкой.
            Она нужна не каждый день, а в один конкретный момент: когда
            что-то не показывается и надо понять, та ли это сборка.
            Поэтому место — последнее, а вид — приглушённый. */}
        <p className="menu__version">Версия {APP_VERSION}{screensNote()}</p>
      </Drawer>
    </div>
    </>
  );
}

/**
 * Журнал тренировок из бокового меню (решение владельца 28.09.2026):
 * выбрал клиента по имени — открылся его журнал. Это тот же журнал, что
 * по кнопке во вкладке «Тренировки» карточки: занятие одно, правка в
 * любом месте — правка его же.
 */
function JournalScreen({ owner }) {
  const [client, setClient] = useState(null);
  // Свой журнал владельца — первым в списке («Мои тренировки»)
  const self = useSelfCard(owner);
  if (client) {
    return (
      <Section title={'Журнал · ' + client.name}>
        <Deferred fallback={<Loading lead={false} rows={4} />}>
          <WorkoutJournal key={client.row} clientRow={client.row} launch={null} backLabel="К списку клиентов" onClose={() => setClient(null)} />
        </Deferred>
      </Section>
    );
  }
  return (
    <ClientPicker
      title="Журнал тренировок"
      note="Выберите клиента — откроются все его занятия"
      action="Открыть журнал"
      first={selfPick(self.card)}
      onSelect={setClient}
    />
  );
}

function ClientPreviewPicker({ onSelect }) {
  return (
    <ClientPicker
      title="Выберите клиента"
      note="Откроется его настоящий интерфейс, но вы останетесь тренером"
      action="Открыть клиентское приложение"
      Icon={IconPhone}
      onSelect={onSelect}
    />
  );
}

const MY_VIEWS = [
  { value: 'plan', label: 'Тренировки', Screen: Plan },
  { value: 'progress', label: 'Прогресс', Screen: Progress },
  { value: 'nutrition', label: 'Питание', Screen: Nutrition },
  // Игры, как у клиента (22.10.2026): «Мои тренировки» — только у владельца
  { value: 'games', label: 'Игры', Screen: MyGames },
];

/**
 * «Мои тренировки» (решение владельца 28.09.2026): тренер — сам себе
 * клиент. Те же экраны, что в карточке клиента (программа из шаблона,
 * прогресс с замерами, питание), и те же права тренера; без обзора со
 * следующей тренировкой, оплат и записи. Журнал — в «Журнале тренировок».
 */
function MyWorkouts() {
  const self = useSelfCard(true);
  const [view, setView] = useState('plan');
  const sections = useKeptTabs(view, MY_VIEWS.map((v) => v.value), { keepScroll: false });

  if (self.loading && !self.card) return <Loading lead={false} rows={4} />;
  if (self.error) return <ErrorState error={self.error} onRetry={self.reload} />;
  if (!self.card) return null;

  return (
    <>
      <SubNav className="card-bar">
        <NavTabs items={MY_VIEWS} value={view} onChange={(id) => { sections.leave(); setView(id); haptic(); }} />
      </SubNav>
      {MY_VIEWS.map((v) => sections.shown(v.value) && (
        <div
          key={v.value}
          hidden={view !== v.value}
          data-kept={sections.kept(v.value) ? '' : undefined}
          className="card-section"
          data-view={v.value}
          style={{ marginTop: 'var(--space-4)' }}
        >
          <Deferred fallback={<Loading lead={false} rows={3} />}>
            <v.Screen clientRow={self.card.clientRow} self />
          </Deferred>
        </div>
      ))}
    </>
  );
}

function ClientPicker({ title, note, action, Icon = null, first = null, onSelect }) {
  const { loading, data, error, reload } = useData('trainer.clients', {}, []);
  const [query, setQuery] = useState('');

  if (loading) return <Loading lead={false} rows={5} />;
  if (error) return <ErrorState error={error} onRetry={reload} />;

  const clients = [...(first ? [first] : []), ...(data.clients || [])].filter((client) => (
    !query || client.name.toLowerCase().includes(query.trim().toLowerCase())
  ));

  return (
    <Section title={title} note={note}>
      <Search value={query} onChange={setQuery} placeholder="Поиск по имени" />
      {/* Пусто по разным причинам — разными словами (аудит 24.10.2026) */}
      {clients.length === 0 && (query
        ? (
          <Empty
            icon={IconSearch}
            title="Ничего не нашлось"
            text={'Клиента «' + query.trim() + '» нет в списке.'}
            action={<button type="button" className="button" onClick={() => setQuery('')}>Сбросить</button>}
          />
        )
        : <Empty icon={IconUsers} title="Клиентов пока нет" text="Добавьте клиента кнопкой «+» в разделе «Клиенты»." />)}
      {clients.map((client) => (
        <button
          className="item client-preview-picker__item"
          key={client.row}
          onClick={() => { onSelect(client); haptic(); }}
        >
          <span className="item__top">
            <span className="item__name">{client.name}</span>
            {Icon && <Icon size={18} />}
          </span>
          <span className="item__meta">{client.note || action}</span>
        </button>
      ))}
    </Section>
  );
}

/**
 * Карточка клиента.
 *
 * Вкладки карточки стоят в шапке и выглядят переключателем, а не рядом
 * фишек, — намеренно. Раньше они лежали в теле экрана, и на вкладке
 * «Тренировки» под ними вплотную вставали кнопка журнала и ряд месяцев:
 * три ряда одинаковых пилюль подряд, из которых не прочитать, где ты
 * находишься, где действие, а где фильтр. Навигация и содержимое экрана
 * не должны быть одеты одинаково; месяцы остаются фишками в теле, потому
 * что это и есть фильтр.
 */
function ClientDetail({ client: opened, initialView = 'overview', backLabel = 'К списку', onBack, onPreview }) {
  // Карточка открывается снимком строки списка, а баланс, занятия и цена в
  // нём меняются: тренер провёл оплату — список перечитывается (onMutated),
  // и шапка с «Оплатами» берут строку оттуда, а не прежний снимок (10.10.2026)
  const list = useData('trainer.clients', {}, [], { live: 15000 });
  const fresh = ((list.data && list.data.clients) || []).find((c) => c.row === opened.row);
  const client = fresh ? { ...opened, ...fresh } : opened;
  const [view, setView] = useState(() => (CLIENT_VIEWS.some((v) => v.value === initialView) ? initialView : 'overview'));
  const ids = CLIENT_VIEWS.map((v) => v.value);

  // Разделы карточки — такая же лента, как нижнее меню: смахивание вбок
  // листает их, посещённые не пересобираются (keptTabs.js). Шапка, бар и
  // блок с балансом общие для всех разделов и стоят на месте — едет только
  // содержимое под баром, а по бару за пальцем переезжает таблетка.
  // Назад к списку — смахиванием вправо с первого раздела.
  const sections = useKeptTabs(view, ids, { keepScroll: false });
  const barRef = useRef(null);

  const open = (id) => {
    if (id === view) return;
    sections.leave();
    rememberTab('card:' + view);
    setView(id);
    haptic();
  };

  useTabGesture({
    // Имена с приставкой: снимки разделов хранятся общим списком, а
    // «Обзор» и «Прогресс» есть и у клиентского приложения
    tabs: CLIENT_VIEWS.map((v) => ({ id: 'card:' + v.value, label: v.label })),
    active: 'card:' + view,
    go: (id) => open(id.replace(/^card:/, '')),
    region: () => document.querySelector('.card-section:not([hidden])'),
    neighbour: (id) => document.querySelector(`.card-section[data-view="${id.replace(/^card:/, '')}"]`),
    drag: (pos) => barRef.current && barRef.current.drag(pos),
    release: () => barRef.current && barRef.current.release(),
  });

  useBackGesture(onBack, view === ids[0], 'client-card');
  // С других разделов смахивание вправо листает к предыдущему, а Back
  // Android и браузера — к списку, как «К списку» (FT-567): раньше на
  // «Оплатах» Back Android сворачивал приложение
  useBackGesture(onBack, view !== ids[0], null, { swipe: false });

  useViewMotion(view, {
    direction: byOrder(ids),
    target: () => document.querySelector('.card-section:not([hidden])'),
  });

  return (
    <div className="app">
      <header className="app__header">
        <BackButton label={backLabel} onClick={onBack} />
        <div className="app__bar">
          <div className="app__headline">
            {/* Раздел видно по выделенной вкладке бара — подпись «Карточка
                клиента · Обзор» его только повторяла (аудит 24.10.2026) */}
            <h1 className="app__title">{client.name}</h1>
          </div>
          {/* «Глазами клиента» — значок рядом с именем (FT-613): шапка общая
              у всех разделов, и вход в просмотр не пропадает при переходе */}
          <button
            type="button"
            className="icon-button client-card__preview"
            onClick={() => onPreview(client)}
            aria-label="Глазами клиента"
            title="Глазами клиента"
          >
            <IconEye size={22} />
          </button>
        </div>
      </header>

      <main className="app__body app__body--plain">
        {/* Баланс — главной цифрой «Обзора» и в «Оплатах», связь и
            настройки — в конце «Обзора» (FT-613): над разделами только бар */}
        <SubNav className="card-bar">
          <NavTabs ref={barRef} items={CLIENT_VIEWS} value={view} onChange={open} />
        </SubNav>
        {CLIENT_VIEWS.map((v) => sections.shown(v.value) && (
          <div
            key={v.value}
            hidden={view !== v.value}
            data-kept={sections.kept(v.value) ? '' : undefined}
            className="card-section"
            data-view={v.value}
            style={{ marginTop: 'var(--space-4)' }}
          >
            {v.value === 'overview'
              ? (
                <>
                  <Overview clientRow={client.row} trainerClient={client} trainerClients={list.data?.clients} onCardTab={open} />
                  <ClientManage client={client} />
                </>
              )
              : v.value === 'payments'
              ? <Payments client={client} />
              : <v.Screen clientRow={client.row} />}
          </div>
        ))}
      </main>
    </div>
  );
}
