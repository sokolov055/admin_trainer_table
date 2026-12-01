import React, { useEffect, useRef, useState } from 'react';
import { ChatInbox, ChatButton, TrainerChatCard, useChatInbox } from '../chat/ChatList.jsx';
import { accountOf } from '../offline-account.js';
import { Overview, Plan, Progress, Nutrition, WorkoutJournal } from './screens.jsx';
import { Deferred } from '../lazy.js';
import { Stories, GuideViewer, guideNote, hasGuide, summaryTopics, useStoryTopics } from '../stories.jsx';
import { haptic } from '../telegram.js';
import { useBackGesture, useTabGesture, rememberTab, captureScreen } from '../gestures.jsx';
import TabBar from '../TabBar.jsx';
import { useKeptTabs } from '../keptTabs.js';
import { useViewMotion } from '../viewMotion.js';
import { IconHome, IconPlan, IconProgress, IconNutrition, IconBack, IconUser, IconUsers, IconMenu, IconClose, IconSliders, IconPhone, IconLink, IconGuide, IconPalette } from '../icons.jsx';
import { canOpenInApp } from '../open-in-app.js';
import { showAppHint } from '../AppHint.jsx';
import { BackButton, Drawer, Section, SignOut, Loading } from '../ui.jsx';
import { APP_VERSION } from '../version.js';
import { screensNote } from '../native-bridge.js';
import Profile from './Profile.jsx';
import PushSetting from '../PushSetting.jsx';
import { pushSupported } from '../push.js';
import DeleteAccount from '../DeleteAccount.jsx';
import PrivacyLink from '../PrivacyLink.jsx';
import Appearance from '../Appearance.jsx';
import RestSignalSetting from '../RestSignalSetting.jsx';
import { Connections, Reminders, Support } from './Settings.jsx';
import { syncReminders, remindersAvailable } from '../native-reminders.js';
import Family from './Family.jsx';
import WatchSuggest from './WatchSuggest.jsx';
import { apiPublic } from '../api.js';
import MyTrainer, { LinkOffers } from './MyTrainer.jsx';
import { ConsentGate } from '../Consent.jsx';
import { accountState, pendingTrainerLink } from '../trainer-link.js';
import PlankGame from '../PlankGame.jsx';
import ScooterGame from '../ScooterGame.jsx';
import MatchGame from '../MatchGame.jsx';
import BliniGame from '../BliniGame.jsx';
import { usePlankAccess } from '../plank-access.js';
import Onboarding from './Onboarding.jsx';
import { signupLead, clearSignupLead } from '../login-route.js';
import { useFirstSteps, FirstHint, FirstRegime } from './FirstSteps.jsx';
import Tour from './Tour.jsx';
import TodayStrip from './TodayStrip.jsx';
import DayCard from './DayReview.jsx';
import Help from './Help.jsx';
import { tourSections, markTourPassed } from './tour-model.js';
import { forgetFocus } from './focus.jsx';
import { isNativeApp, iosApp } from '../native-bridge.js';
import Permissions, { usePermissions, permissionsAsked, appOffer, AppOffer } from './Permissions.jsx';
import { HealthConnectScreen, HealthSettings, useHealthAsk } from './HealthConnect.jsx';
import GameShell from '../GameShell.jsx';
import { GAME_ITEMS } from '../game-icons.jsx';
import GamesHub, { GAMES_HUB, GamesNav } from './GamesHub.jsx';
import CareerHub from '../CareerHub.jsx';
import { useCareer } from '../CareerSession.jsx';
import QuickAdd from './QuickAdd.jsx';
import { requestQuick } from '../quick-actions.js';
import { PlusMoments, PlusStatus, MarketingSwitch } from '../plus.jsx';
import { setRights, useRights } from '../rights.js';
import './overview.css';
import './client-menu.css';

/**
 * Панель клиента.
 *
 * clientRow передаётся, только когда эти же экраны открывает тренер для
 * выбранного клиента: тогда все запросы уходят с номером строки. preview
 * отдельно включает клиентскую видимость — выбранные данные остаются теми
 * же, но тренерские детали не приезжают и не показываются. У самого клиента
 * clientRow нет, и подставить чужой номер он не может: роутер это отклонит.
 */

const TABS = [
  { id: 'overview', label: 'Обзор', Icon: IconHome, Screen: Overview },
  { id: 'plan', label: 'Тренировки', Icon: IconPlan, Screen: Plan },
  // Прогресс и замеры — один экран: это один и тот же разговор, от
  // «что изменилось» к «какие были цифры», и разводить его по двум
  // вкладкам значило заставлять человека складывать их в голове.
  { id: 'progress', label: 'Прогресс', Icon: IconProgress, Screen: Progress },
  { id: 'nutrition', label: 'Питание', Icon: IconNutrition, Screen: Nutrition },
];

/**
 * Пункты бокового меню — тем же списком, что у тренера: каждый открывает
 * свой экран в основном окне.
 *
 * Раньше анкета рисовалась прямо в выезжающей панели, а над ней стоял
 * переключатель «Профиль / Настройки». Панель уже экрана, форма в неё не
 * помещалась и на телефоне наезжала на переключатель. Отдельный экран
 * снимает это целиком: у формы вся ширина, а меню остаётся меню.
 *
 * «Кто я» и «как приложение себя ведёт» по-прежнему разные пункты:
 * зашедший включить уведомления не должен листать свой рост и телефон.
 */
const MENU = [
  // Журнала тренировок у клиента в меню нет (решение владельца 01.10.2026):
  // всё проведённое, со свободными тренировками и повторами, — во вкладке
  // «Тренировки» → «Выполненные», свободная тренировка — кнопкой там же.
  // У тренера журнал клиентов в меню остался
  { id: 'profile', label: 'Мои данные', note: 'Рост, телефон, почта, здоровье', Icon: IconUser },
  // Тема и персональные цвета — свой пункт (21.10.2026), а не строка настроек
  { id: 'appearance', label: 'Оформление', note: 'Светлая или тёмная, цвета и темы', Icon: IconPalette },
  { id: 'settings', label: 'Настройки', note: 'Уведомления, подключения, поддержка', Icon: IconSliders },
];

// Игры — общий список с «Моими тренировками» владельца (game-icons.jsx).
// Отдельной группой с заголовком в конце меню (аудит 24.10.2026): пять
// пунктов с картинками 64 px стояли между «Семьёй» и «Моими данными», и
// «Настройки» с «Моим тренером» уходили за край панели.
// С 11.11.2026 в меню один пункт «Игры» (GAMES_HUB), сами игры — экраны за ним
const GAMES = GAME_ITEMS.map((g) => ({ ...g, game: true }));

// Семья — в меню, только если тренер открыл её этому человеку и в ней
// есть кого показать. Пустой пункт «Семья» у одиночки только сбивал бы.
const FAMILY = { id: 'family', label: 'Семья', note: 'Тренировки и прогресс близких', Icon: IconUsers };

// Тренер и ID для привязки — только в своём кабинете: у участника пары и
// у тренера, открывшего карточку, привязываться нечему
const TRAINER = { id: 'trainer', label: 'Мой тренер', note: 'ID и привязка к тренеру', Icon: IconLink };

/**
 * Чат с тренером (FT-808): только в своём кабинете — не в карточке клиента у
 * тренера и не в «смотрю как клиент» (там писал бы тренер сам себе).
 */
export default function ClientApp(props) {
  const { me, clientRow, preview } = props;
  return (
    <ChatInbox key={accountOf(me)} account={accountOf(me)} role="client" enabled={!clientRow && !preview && !(me && me.unlinked)}>
      <ClientCabinet {...props} />
    </ChatInbox>
  );
}

function ClientCabinet({ me, clientRow, preview }) {
  const plankEnabled = usePlankAccess();
  const career = useCareer();
  const [view, setView] = useState('overview');

  // Семья — в своём кабинете и в «смотрю как клиент» (тренер проверяет,
  // что увидит клиент). В карточке клиента у тренера её нет: там сами
  // карточки.
  // Не ждём и не показываем ошибок: нет ответа — нет и пункта в меню.
  const [familyMembers, setFamilyMembers] = useState([]);
  // Открытый в «Семье» человек — здесь, а не в Family: «назад» с него ведёт
  // кнопка шапки, одна на экран (аудит 24.10.2026)
  const [familyOpen, setFamilyOpen] = useState(null);
  useEffect(() => {
    if (clientRow && !preview) return undefined;
    let alive = true;
    apiPublic('family.list', clientRow ? { clientRow } : {})
      .then((r) => { if (alive) setFamilyMembers((r && r.members) || []); })
      .catch(() => {});
    return () => { alive = false; };
  }, [clientRow, preview]);
  // Android в браузере — пункт про приложение: вернуть закрытую плашку
  // «Установить / Открыть в приложении» (AppHint.jsx)
  const android = canOpenInApp() ? [{ id: 'android-app', label: 'Приложение для Android', note: 'Шаги и уведомления', Icon: IconPhone, action: showAppHint }] : [];
  const own = !clientRow && !preview && !(me && me.member);
  const rights = useRights();
  const [consented, setConsented] = useState(false);
  const [onboarding, setOnboarding] = useState(null);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const onboardingClosed = useRef(false);
  // Только что зарегистрировался — анкета продолжает шаги регистрации (FT-574)
  const [lead, setLead] = useState(signupLead);
  const dropLead = () => { clearSignupLead(); setLead(0); };
  // Разрешения на телефоне — сразу после регистрации (FT-510): последним
  // шагом анкеты, а без анкеты (выключена, отложена) — отдельным экраном
  const [justSignedUp] = useState(() => !!signupLead());
  const perms = usePermissions();
  const [permsDone, setPermsDone] = useState(false);
  // Выключатель всегда читается с сервера. Возврат из фона и опрос закрывают
  // анкету даже у человека, который оставил её открытой до отключения.
  useEffect(() => {
    if (!own || !me?.unlinked || (me.consentNeeded && !consented)) return undefined;
    let alive = true;
    let reading = false;
    const refresh = async () => {
      if (reading || document.visibilityState === 'hidden') return;
      reading = true;
      try {
        const r = await apiPublic('client.onboarding.get');
        if (!alive) return;
        setOnboarding(r);
        if (!r.enabled || !r.eligible) { setOnboardingOpen(false); dropLead(); }
        else if (!onboardingClosed.current) setOnboardingOpen(true);
      } catch (err) {
        // Старый сервер не знает анкету — прежний кабинет остаётся доступен.
        console.warn('Не удалось проверить доступность анкеты', err.message);
        if (alive) { setOnboardingOpen(false); dropLead(); }
      } finally { reading = false; }
    };
    refresh();
    const timer = setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => { alive = false; clearInterval(timer); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, [own, me?.unlinked, me?.consentNeeded, consented]);
  // Напоминания телефона (пункт 14 плана): пересчёт при открытии и при
  // возврате в приложение — «занятие по плану» узнаёт о переносе. Только
  // свой кабинет в приложении; не чаще раза в 2 минуты, без включённых —
  // почти даром
  useEffect(() => {
    if (!own || !remindersAvailable()) return undefined;
    let last = 0;
    const sync = () => {
      if (document.visibilityState === 'hidden' || Date.now() - last < 120000) return;
      last = Date.now();
      syncReminders().catch(() => {});
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, [own]);
  // Первые шаги (FT-561, FT-510): подсказка первого действия, первый день
  // в режиме, уведомления. Только свой кабинет и не поверх анкеты
  const firstSteps = useFirstSteps(own && !onboardingOpen && !(me && me.consentNeeded && !consented));
  // «Здоровье» при входе (FT-708): один раз, своему кабинету в приложении.
  // Не поверх согласия, анкеты и разрешений после регистрации — там свой
  // экран (Permissions.jsx); только что зарегистрированным — со следующего входа
  const [healthAsk, dropHealthAsk] = useHealthAsk(!clientRow && !preview && !justSignedUp && !lead
    && !onboardingOpen && !(me && me.consentNeeded && !consented));
  const fs = firstSteps.state;
  // Подсказка «Начать тренировку» стоит на «Тренировках» — туда и ведём.
  // Новый сервер вместо неё даёт тур (FT-577): разделы он открывает сам
  const tour = !!fs?.tour;
  const hintPlan = !tour && fs?.hint === 'workout';
  useEffect(() => { if (hintPlan) setView((v) => (v === 'overview' ? 'plan' : v)); }, [hintPlan]);
  // «Как пользоваться» (FT-495) — инструкция из меню, а не только кружком
  // на «Обзоре». Открыта — номер кадра, с которого её смотрят
  const [guideAt, setGuideAt] = useState(null);
  const guideOpen = guideAt !== null;
  // Инструкция — та же, что в кружках: из панели владельца или вшитая (FT-615)
  const storyTopics = useStoryTopics('client');
  // Тур одного раздела, запущенный из «Как пользоваться» (21.10.2026)
  const [helpTour, setHelpTour] = useState(null);

  // Личные истории «Моя неделя» и «Итоги месяца» (FT-493) — в кабинете
  // клиента и у тренера «глазами клиента»: режим для того и есть, чтобы
  // видеть ровно то, что видит клиент. В карточке клиента их нет — там
  // тренер работает, а не смотрит ленту. Ряд кружков ждёт ответа (null —
  // ещё едет), чтобы свои не вставали перед уже открытой новостью.
  const mine = !clientRow || !!preview;
  const [personal, setPersonal] = useState(mine ? null : []);
  useEffect(() => {
    if (!mine) return undefined;
    let alive = true;
    apiPublic('client.summary.stories', clientRow ? { clientRow } : {})
      .then((r) => { if (alive) setPersonal(summaryTopics(r && r.stories)); })
      .catch(() => { if (alive) setPersonal([]); });
    return () => { alive = false; };
  }, [mine, clientRow]);
  // «Как пользоваться» — экран меню: короткие туры по разделам (свой
  // кабинет и «глазами клиента»: туры говорят с клиентом) и инструкция.
  // Часы — только в приложении на iPhone
  const tours = mine ? tourSections({ ios: iosApp() }) : [];
  const guideFrames = ((storyTopics || []).find((t) => t.id === 'guide') || {}).frames || [];
  const guide = { id: 'guide', label: 'Как пользоваться', note: tours.length ? 'Короткие туры и инструкция' : guideNote(storyTopics), Icon: IconGuide };
  // Согласие по новым правилам ещё не подтверждено — сначала оно
  // «Глазами клиента» — меню как у клиента, с «Моим тренером» (03.10.2026)
  const menu = [...(familyMembers.length ? [FAMILY] : []), ...MENU, ...(tours.length || hasGuide(storyTopics) ? [guide] : []), ...(own || (preview && !(me && me.member)) ? [TRAINER] : []), ...android];
  const games = plankEnabled ? GAMES : [];
  const VIEWS = TABS.concat(menu, games, plankEnabled ? [GAMES_HUB] : []);

  // «Мои данные» и «Настройки» открываются из меню поверх вкладок:
  // смахнуть вправо — вернуться на ту вкладку, где был человек
  const [lastTab, setLastTab] = useState('overview');
  useBackGesture(() => setView(lastTab), !onboardingOpen && !TABS.some((t) => t.id === view));

  // Просмотр глазами клиента: лента разделов клиента, а слева от первого —
  // список клиентов тренера, откуда пришли. Смахивание вправо с первого
  // раздела возвращает туда, и список выезжает слева, как при «назад».
  useBackGesture(
    () => preview && preview.onChange(),
    !!preview && view === TABS[0].id,
    'client-preview',
  );

  // Листать разделы нижнего меню пальцем — пока открыт раздел, а не экран
  // поверх него. Функция перехода берётся на момент жеста.
  const goRef = useRef(null);
  useTabGesture({
    tabs: TABS,
    active: view,
    go: (id) => goRef.current && goRef.current(id),
    // За последним разделом — боковое меню: смахнуть влево открывает его
    openMenu: () => { setMenuOpen(true); haptic(); },
    closeMenu: () => setMenuOpen(false),
    enabled: !onboardingOpen && TABS.some((t) => t.id === view),
  });

  // Боковое меню появилось ради «Моих данных»: вкладок внизу четыре, и
  // пятая — про себя, а не про тренировки — сломала бы их ряд. Заодно
  // сюда переехал выход: это конец разговора, а не раздел.
  const [menuOpen, setMenuOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  // Крестик на «+»: снимается в первый кадр ухода листа, а не после него
  const [quickX, setQuickX] = useState(false);
  const quickClose = useRef(null);
  const current = VIEWS.find((v) => v.id === view) || VIEWS[0];
  const onTab = TABS.some((t) => t.id === view);

  // Разделы, где уже были, не пересобираются — прячутся (см. keptTabs.js)
  const tabs = useKeptTabs(view, TABS.map((t) => t.id));

  // Переход по нажатию — въезд на 320 мс (viewMotion.js): разделы по
  // порядку, экраны меню — «глубже», справа
  useViewMotion(view, {
    direction: (prev, next) => {
      const order = TABS.map((t) => t.id);
      const a = order.indexOf(prev);
      const b = order.indexOf(next);
      if (b < 0) return 1;
      if (a < 0) return -1;
      return b >= a ? 1 : -1;
    },
    target: () => document.querySelector('#root .app > main:not([hidden])'),
  });

  const go = (id) => {
    tabs.leave();
    // Раздел, с которого уходят, запоминаем — его покажет листание
    if (TABS.some((t) => t.id === view) && id !== view) rememberTab(view);
    if (TABS.some((t) => t.id === id)) setLastTab(id);
    // Уход с вкладки в экран меню — снимок для жеста «назад»
    else if (TABS.some((t) => t.id === view)) captureScreen();
    setView(id);
    setFamilyOpen(null);
    setMenuOpen(false);
    setQuickOpen(false);
    setQuickX(false);
    haptic();
  };
  goRef.current = go;

  // Карточка в чате ведёт в раздел: тренировка — «Тренировки», замеры — «Прогресс»
  const chatInbox = useChatInbox();
  useEffect(() => {
    chatInbox.setNavigator(({ section }) => { if (goRef.current) goRef.current(section); });
    return () => chatInbox.setNavigator(null);
  }, [chatInbox.setNavigator]); // eslint-disable-line react-hooks/exhaustive-deps

  // «Игры» с экрана завершённой тренировки (Workout.jsx): занятие живёт во
  // вкладке «Тренировки», go ему не передаётся — берёт из контекста
  const openGames = plankEnabled ? () => goRef.current && goRef.current('games') : null;

  // «+» посередине меню — лист быстрой записи (пункт 13 плана, 21.10.2026).
  // Плитка листа переключает вкладку и оставляет ей запрос: форма замера,
  // занятие, дневник открываются там, где живут (quick-actions.js).
  // Пока лист открыт, меню стоит над ним и «+» повёрнут в крестик: лист
  // закрывается тем же местом, откуда появился (как в макете Plus)
  const quickAction = {
    label: quickX ? 'Закрыть быструю запись' : 'Быстрая запись',
    open: quickX,
    raised: quickOpen,
    onClick: () => {
      haptic();
      if (quickOpen) { if (quickClose.current) quickClose.current(); return; }
      setQuickOpen(true);
      setQuickX(true);
    },
  };
  const quickPick = (tab, kind, payload) => {
    go(tab);
    requestQuick(kind, payload);
  };

  // Кнопка раздела в истории (FT-615): вкладка, «Мои данные» или инструкция
  const openFromStory = (section) => {
    if (section === 'guide') { setGuideAt(0); return; }
    if (TABS.some((t) => t.id === section) || section === 'profile') go(section);
  };

  // Здесь, после всех хуков: ранний выход выше сломал бы их порядок
  if (me && me.consentNeeded && own && !consented) {
    return <ConsentGate onDone={() => setConsented(true)} />;
  }

  // После регистрации кабинет не мелькает: ждём ответа об анкете
  if (lead && own && (!me || (me.unlinked && !onboarding))) {
    return <div className="app"><main className="app__body"><Loading rows={3} /></main></div>;
  }

  if (onboardingOpen && onboarding?.eligible) return <Onboarding initial={onboarding} lead={lead} name={me?.name}
    onClose={(r) => { onboardingClosed.current = true; setOnboarding(r); setOnboardingOpen(false); dropLead(); }}
    onDisabled={() => { setOnboarding(null); setOnboardingOpen(false); dropLead(); }}
    onDone={() => { onboardingClosed.current = true; forgetFocus(); setOnboarding(null); setOnboardingOpen(false); dropLead(); setView('overview'); firstSteps.refresh();
      // Пробный «Плюс» включён в конце анкеты (FT-768) — права заново, иначе
      // подарок покажется только при следующем запуске
      apiPublic('tariff.rights', {}).then((r) => r && r.rights && setRights(r.rights)).catch(() => {}); }} />;

  if (own && justSignedUp && !permsDone && !permissionsAsked()) {
    if (perms === null) return <div className="app"><main className="app__body"><Loading rows={3} /></main></div>;
    if (perms) return <Permissions need={perms} onDone={() => setPermsDone(true)} />;
    // В браузере на телефоне — тот же шаг словами и ссылка на приложение (FT-577)
    const platform = appOffer();
    if (platform) return <AppOffer platform={platform} onDone={() => setPermsDone(true)} />;
  }

  // Без тренера («сам по себе») — «видите только вы»
  if (healthAsk) return <HealthConnectScreen scope={healthAsk} self={!!(me && me.unlinked)} onDone={dropHealthAsk} />;

  // Под главной карточкой «Обзора» (Overview, afterLead): силовая с часов
  // без занятия в приложении — «Записать подходы?» (пункт 12 плана трёх
  // разборов, только свой кабинет) и первый день в режиме (FT-561)
  const overviewExtras = (
    <>
      {own && <WatchSuggest trainer={!(me && me.unlinked)} onOpen={go} />}
      {fs && (fs.regime || fs.notify) && (
        <FirstRegime regime={fs.regime} notify={fs.notify}
          onSeen={() => firstSteps.send('client.firstSteps.regimeSeen', {})}
          onNotify={(result) => firstSteps.send('client.firstSteps.notify', { result })} />
      )}
    </>
  );

  // Пункт бокового меню; игры — с картинкой (game-icons.jsx), остальные — значком
  const menuItem = (m) => {
    const Icon = m.Icon;
    const active = m.id === view;
    return (
      <button
        key={m.id}
        className={'menu__item' + (m.game ? ' menu__item--game' : '') + (active ? ' menu__item--active' : '')}
        onClick={() => (m.action ? (setMenuOpen(false), m.action()) : go(m.id))}
        aria-current={active ? 'page' : undefined}
      >
        <span className="menu__icon"><Icon size={m.game ? 44 : 20} /></span>
        <span className="menu__text">
          <span className="menu__label">{m.label}</span>
          <span className="menu__note">{m.note}</span>
        </span>
      </button>
    );
  };

  return (
    <GamesNav.Provider value={openGames}>
    <div className="app">
      {preview && (
        <aside className="client-preview" aria-label="Режим просмотра клиента">
          <div className="client-preview__identity">
            <span className="client-preview__icon"><IconUsers size={19} /></span>
            <span>
              <strong>Вы смотрите как клиент</strong>
              <span className="client-preview__name">{me.name}</span>
            </span>
          </div>
          <div className="client-preview__actions">
            {/* Открыт из карточки клиента — менять некого, выход вернёт в неё */}
            {!preview.single && (
              <button className="button button--ghost client-preview__change" onClick={preview.onChange}>
                Сменить
              </button>
            )}
            <button className="button client-preview__exit" onClick={preview.onExit}>
              <IconBack size={16} />
              {preview.single ? 'К карточке' : 'К тренеру'}
            </button>
          </div>
        </aside>
      )}

      <header className="app__header">
        {onboarding?.enabled && onboarding?.eligible && <button className="button button--block" onClick={() => setOnboardingOpen(true)}>Продолжить подбор программы</button>}
        {/* Экран меню закрывает нижние вкладки — видимый путь назад, туда,
            откуда пришли (FT-567). Здесь главное — где человек, поэтому
            крупно название экрана, а имя — строкой под ним */}
        {!onTab && (view === 'family' && familyOpen
          ? <BackButton label="Семья" onClick={() => { setFamilyOpen(null); haptic(); }} />
          : <BackButton label={(TABS.find((t) => t.id === lastTab) || TABS[0]).label} onClick={() => go(lastTab)} />)}
        <div className="app__bar">
          <div className="app__headline">
            <h1 className="app__title">{onTab ? me.name : current.label}</h1>
            <p className="app__subtitle">{onTab ? current.label : me.name}</p>
          </div>
          <ChatButton />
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
      </header>

      <Drawer open={menuOpen} onClose={() => setMenuOpen(false)} label="Меню">
        <div className="menu__head">
          <span className="menu__title">Ещё</span>
          <button className="icon-button" onClick={() => { setMenuOpen(false); haptic(); }} aria-label="Закрыть меню">
            <IconClose size={20} />
          </button>
        </div>

        {/* Колонка значков одной ширины у всех пунктов (client-menu.css):
            текст не прыгает между строками со значком и с картинкой игры */}
        <div className="menu__list client-menu">
          {menu.map(menuItem)}
        </div>
        {games.length > 0 && (
          <div className="client-menu__group">
            <div className="menu__list client-menu">{menuItem(GAMES_HUB)}</div>
          </div>
        )}

        <p className="menu__version">Версия {APP_VERSION}{screensNote()}</p>
      </Drawer>

      {guideOpen && <GuideViewer topics={storyTopics} start={guideAt} onClose={() => setGuideAt(null)} onOpen={openFromStory} />}

      {tour && onTab && !guideOpen && (
        <Tour unlinked={!!(me && me.unlinked)} action={fs.action} app={isNativeApp()}
          onTab={(id) => { setMenuOpen(false); if (id !== view) go(id); }}
          onDone={(result) => firstSteps.send('client.firstSteps.hint', { result })} />
      )}
      {/* Тур раздела из «Как пользоваться»: сам открывает нужную вкладку;
          дошли до «Готово» — раздел отмечается пройденным на устройстве */}
      {helpTour && !tour && !guideOpen && (
        <Tour key={helpTour} section={helpTour} unlinked={!!(me && me.unlinked)} app={isNativeApp()}
          onTab={(id) => { setMenuOpen(false); if (id !== view) go(id); }}
          onDone={(result) => { if (result === 'done') markTourPassed(helpTour); setHelpTour(null); }} />
      )}
      {!tour && !helpTour && fs?.hint && onTab && !menuOpen && !guideOpen && (fs.hint !== 'workout' || view === 'plan') && (
        <FirstHint key={fs.hint} kind={fs.hint} onDone={(result) => firstSteps.send('client.firstSteps.hint', { result })} />
      )}

      {/* key на контейнере перезапускает появление при смене вкладки:
          экран собирается той же короткой лесенкой, что и при первой
          загрузке, а не подменяется рывком */}
      {/* Каждый раздел — своя страница, и посещённые не пересобираются:
          спрятанный раздел ждёт с данными и прокруткой, переход мгновенный.
          key на странице меню перезапускает появление при её смене. */}
      {TABS.map((t) => tabs.shown(t.id) && (
        <main
          key={t.id}
          className="app__body"
          hidden={view !== t.id}
          data-kept={tabs.kept(t.id) ? '' : undefined}
        >
          {/* Новости об обновлениях — только на обзоре. Экран открывают
              первым, и это единственная вкладка, куда заходят без
              конкретного вопроса; на остальных человек уже занят делом.

              Здесь, а не внутри Overview: тот же экран открывает тренер из
              карточки клиента, и сторис оттуда читались бы как что-то,
              относящееся к этому клиенту. */}
          {t.id === 'overview' && own && ((me && me.unlinked) || pendingTrainerLink()) && <OverviewOffers />}
          {/* Пока личные истории едут — ряд-заглушка той же высоты: истории
              есть всегда (общие вшиты), и вставленный позже ряд толкал вниз
              главную карточку (аудит 24.10.2026) */}
          {t.id === 'overview' && (personal ? <Stories personal={personal} onOpen={openFromStory} /> : <StoriesWait />)}
          {/* «Сегодня» — три числа с подписями (FT-646); только в своём
              кабинете. Пока едет — свой скелетон (TodayStrip) */}
          {/* «Мой день» — кольца и совет (FT-738) вместо «Сегодня»; пока
              только тестовым (me.dayReview), остальным — прежние три числа */}
          {t.id === 'overview' && own && (me && me.dayReview ? <DayCard own /> : <TodayStrip onOpen={go} />)}
          {/* Тренер и последнее сообщение (FT-808) — сразу под «Сегодня» */}
          {t.id === 'overview' && !clientRow && !preview && <TrainerChatCard />}
          {/* Силовая с часов и первый день в режиме бывают не всегда — они
              встают под главной карточкой, а не над ней: появившись позже,
              не сдвигают «Оплачено вперёд» (аудит 24.10.2026) */}
          <t.Screen clientRow={clientRow} clientView={!!preview}
            {...(t.id === 'overview' ? { afterLead: overviewExtras, onTrainer: menu.some((m) => m.id === 'trainer') ? () => go('trainer') : null, onGo: own ? go : null } : {})} />
        </main>
      ))}

      {!onTab && (
      <main className="app__body" key={view}>
        {view === 'career' && plankEnabled && <GameShell kind="career"><CareerHub onClose={() => { career.leave(); go(lastTab); }} onPlay={(game) => go('career-' + game)} /></GameShell>}
        {/* Задание карьеры: та же игра, но с целью ступени; выход — обратно в карьеру */}
        {view === 'career-plank' && plankEnabled && <GameShell kind="plank"><PlankGame career onClose={() => go('career')} /></GameShell>}
        {view === 'career-scooter' && plankEnabled && <GameShell kind="scooter"><ScooterGame immersive career onClose={() => go('career')} /></GameShell>}
        {view === 'career-match' && plankEnabled && <GameShell kind="match"><MatchGame career onClose={() => go('career')} /></GameShell>}
        {view === 'career-blini' && plankEnabled && <GameShell kind="blini"><BliniGame career onClose={() => go('career')} /></GameShell>}
        {view === 'plank-game' && plankEnabled && <GameShell kind="plank"><PlankGame onClose={() => go(lastTab)} /></GameShell>}
        {view === 'scooter-game' && plankEnabled && <GameShell kind="scooter"><ScooterGame immersive onClose={() => go(lastTab)} /></GameShell>}
        {view === 'match-game' && plankEnabled && <GameShell kind="match"><MatchGame onClose={() => go(lastTab)} /></GameShell>}
        {view === 'blini-game' && plankEnabled && <GameShell kind="blini"><BliniGame onClose={() => go(lastTab)} /></GameShell>}
        {view === 'games' && plankEnabled && <GamesHub onOpen={go} />}
        {view === 'profile' && (
          <>
            <p className="small muted">
              Тренеру это нужно, чтобы связаться с вами и точнее считать норму питания.
              Заполнять всё сразу не обязательно.
            </p>
            <Profile clientRow={clientRow} />
            {/* «Плюс» и рассылка (FT-768) — только в своём кабинете и только
                с включёнными тарифами: до TARIFFS обоих блоков нет */}
            {own && rights && rights.on && (
              <Section title="«Плюс» и письма">
                <PlusStatus />
                <MarketingSwitch />
              </Section>
            )}
            {/* Данные о здоровье (FT-708): что читается, подключить, отозвать
                согласие. Путь «Мои данные» → «Здоровье» назван в документах */}
            {(!clientRow || preview) && (
              <Section title="Здоровье">
                {preview
                  ? <PreviewOnly text="Здесь клиент видит, какие данные о здоровье приложение читает с его телефона, подключает их и может отозвать согласие." />
                  : <HealthSettings self={!!(me && me.unlinked)} />}
              </Section>
            )}
          </>
        )}

        {view === 'journal' && (
          <Deferred fallback={<p className="small muted">Открываем журнал…</p>}>
            <WorkoutJournal key={clientRow || 'self'} clientRow={clientRow} clientView={!!preview} launch={null}
              backLabel="К тренировкам" onClose={() => setView('plan')} />
          </Deferred>
        )}

        {view === 'family' && <Family members={familyMembers} preview={!!preview} open={familyOpen} onOpen={setFamilyOpen} />}

        {view === 'guide' && <Help tours={tours} frames={guideFrames} onTour={setHelpTour} onGuide={setGuideAt} />}

        {view === 'trainer' && (preview
          ? <PreviewOnly text="Здесь клиент видит свой ID «FT-…», своего тренера и запросы на привязку." />
          : <MyTrainer />)}

        {/* Оформление — этого телефона: и «глазами клиента» тренер меняет
            свой вид, клиентского выбора отсюда не видно и не тронуть */}
        {view === 'appearance' && <Appearance />}

        {view === 'settings' && (
          <>
            {/* Подключения и напоминания (план трёх разборов, пункт 14):
                «глазами клиента» телефон тренерский — его состояние
                выдавалось бы за клиентское, поэтому только описание */}
            <Section title="Подключения">
              {preview
                ? <PreviewOnly text="Здесь клиент видит, откуда приходят шаги и тренировки с часов." />
                : <Connections />}
            </Section>
            {/* Всё про уведомления — одним разделом (аудит 24.10.2026; было в
                трёх местах): разрешение телефона первой строкой «Напоминаний»,
                сами напоминания, сигнал конца отдыха. Push с сервера — последним:
                на паузе до РКН (PUSH_OFF), но флага на клиенте нет — блок
                прячется только там, где устройство push не умеет */}
            <Section title="Уведомления">
              {preview
                ? <PreviewOnly text="Здесь клиент разрешает уведомления на телефоне и включает напоминания: тренировка по плану, взвешивание, замеры и еда." />
                : <Reminders />}
              <RestSignalSetting />
              {/* В режиме просмотра push нет: кнопка подписала бы на
                  уведомления клиента телефон тренера */}
              {!preview && pushSupported() && <PushSetting clientRow={clientRow} legend="Уведомления с сервера" />}
            </Section>
            <Section title="Поддержка">
              <Support disabled={!!preview} />
            </Section>


            {/* Выход стоит последним: это конец разговора, а не раздел.
                Когда этот же кабинет открывает тренер из карточки клиента,
                выхода быть не должно — он вышел бы из своего. */}
            {!clientRow && <SignOut />}
            {!clientRow && <DeleteAccount unlinked={!!(me && me.unlinked)} />}
            {/* «Глазами клиента» — те же кнопки, но не действуют: выход и
                удаление были бы тренерскими */}
            {preview && (
              <div className="survey__actions">
                <button className="button" disabled>Выйти</button>
                <button className="button" disabled>Удалить аккаунт</button>
              </div>
            )}
            <PrivacyLink />
          </>
        )}
      </main>
      )}

      {quickOpen && onTab && (
        <QuickAdd me={me} clientRow={clientRow} preview={!!preview} tab={view}
          closeRef={quickClose} onLeaving={() => setQuickX(false)}
          onClose={() => { setQuickOpen(false); setQuickX(false); }} onPick={quickPick} />
      )}

      <TabBar tabs={TABS} active={view} onSelect={go} action={quickAction} />
      <PlusMoments enabled={own} />
    </div>
    </GamesNav.Provider>
  );
}

/**
 * Ряд историй, пока личные («Моя неделя», «Итоги месяца») едут: плитки той
 * же высоты, что настоящие (92 px), — главная карточка «Обзора» не
 * съезжает, когда ряд появится (аудит 24.10.2026)
 */
function StoriesWait() {
  return (
    <div className="stories stories--wait" aria-hidden="true">
      {[0, 1, 2, 3].map((i) => <span key={i} className="skeleton stories__wait" />)}
    </div>
  );
}

/** Блок, который в режиме просмотра только описан: действие было бы тренерским */
function PreviewOnly({ text }) {
  return (
    <p className="small muted">
      {text} В режиме просмотра это не нажимается.
    </p>
  );
}

/**
 * Приглашения тренера на обзоре: запрос по ID или открытая ссылка тренера.
 * Нет ни того ни другого — ничего не рисуем и лишний раз не спрашиваем
 * сервер: у клиента с тренером запросов не бывает.
 */
function OverviewOffers() {
  const [requests, setRequests] = useState([]);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let alive = true;
    accountState()
      .then((r) => { if (alive) setRequests((r && r.requests) || []); })
      .catch(() => {});
    return () => { alive = false; };
  }, [revision]);
  if (!requests.length && !pendingTrainerLink()) return null;
  return <LinkOffers requests={requests} onChanged={() => setRevision((n) => n + 1)} />;
}
