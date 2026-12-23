/**
 * mock.js — демо-данные для разработки.
 *
 * Подключается ТОЛЬКО при сборке с VITE_MOCK=1 и грузится динамически,
 * поэтому в обычную сборку не попадает. Нужен, чтобы верстать и смотреть
 * экраны, не поднимая Apps Script и не ожидая его по полсекунды на каждый
 * переход, а также чтобы показать приложение до того, как настроен бэкенд.
 *
 * Роль переключается параметром в адресе: ?mockRole=trainer
 * Пустой «Прогресс» (нет замеров и весов) — ?mockEmpty=1: смотреть пустое состояние
 *
 * Вход по коду здесь тоже настоящий — с экраном, кодом и ожиданием. Не
 * хватает только человека с телефоном, поэтому демо-сервер подтверждает
 * код сам через пару опросов. Пройти этот путь глазами важнее, чем
 * сэкономить четыре секунды: экран входа — первое, что видит человек.
 */

import { chatMock } from './chat/chat-mock.js';
import { BUILTIN_IDS } from './setup-stickers-search.js';
import { dateKey, nextMonday, versionAt, addDays, monday, sessionQueue, scheduledPlan } from './program-timeline.js';
import { withLength, monthWeeks } from './plan-weeks.js';
import { RECIPES as RECIPES_DEMO, FOOD as FOOD_DEMO } from './nutrition/recipes.js';
import { workoutMock } from './workout-mock.js';
import { onboardingMock, firstStepsMock, focusMock, setMockGoal, mockGoalOf } from './onboarding-mock.js';
import { isoDay, addOnlineMonths } from './online.js';
import { diaryMock } from './nutrition/diary-mock.js';

const daysAgo = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 19);
};

/** Ближайшее занятие — с временем: на экране оно показывается по часам */
const daysAhead = (n, time) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10) + 'T' + time + ':00';
};

// Правки расписания в демо живут до перезагрузки страницы. Этого хватает,
// чтобы проверить создание и перетаскивание тем же путём, что в приложении.
const DEMO_SCHEDULE_CHANGES = new Map();
const DEMO_FREE_PACKAGES = [];

/** Профиль демо-клиента: пустой, чтобы экран показывал именно заполнение */
const demoProfile = {
  birthAt: '', sex: '', height: '', phone: '', email: '', telegram: '', telegramUrl: '',
};

const MEASURE_ROWS = [
  { date: daysAgo(150), 'Вес': 82.4, 'Талия': 94, 'Грудь': 104, 'Бедро': 59, 'Рука': 34, 'Ягодицы': 101, 'Плечи': 118 },
  { date: daysAgo(120), 'Вес': 81.1, 'Талия': 92.5, 'Грудь': 104.5, 'Бедро': 59.5, 'Рука': 34.5, 'Ягодицы': 100.5, 'Плечи': 118.5 },
  { date: daysAgo(90), 'Вес': 79.8, 'Талия': 90, 'Грудь': 105, 'Бедро': 60, 'Рука': 35, 'Ягодицы': 100, 'Плечи': 119 },
  { date: daysAgo(60), 'Вес': 78.9, 'Талия': 88.5, 'Грудь': 105.5, 'Бедро': 60.5, 'Рука': 35.5, 'Ягодицы': 99.5, 'Плечи': 120 },
  { date: daysAgo(30), 'Вес': 77.6, 'Талия': 87, 'Грудь': 106, 'Бедро': 61, 'Рука': 36, 'Ягодицы': 99, 'Плечи': 120.5 },
  { date: daysAgo(4), 'Вес': 76.9, 'Талия': 85.5, 'Грудь': 106.5, 'Бедро': 61.5, 'Рука': 36.5, 'Ягодицы': 98.5, 'Плечи': 121 },
];

/** Подписи «Обзора» как у сервера (handlers.js monthSheetStatus, measures.js) */
function currentMonthLabelLike(now = new Date()) {
  const name = now.toLocaleDateString('ru-RU', { month: 'long' });
  return name.charAt(0).toUpperCase() + name.slice(1) + ' ' + now.getFullYear();
}
function demoMonthStatus() {
  const label = currentMonthLabelLike();
  return MONTHS.includes(label) ? '✅ ' + label : '❌ нет "' + label + '"';
}
function measureStatusLike(rows, now = new Date()) {
  const last = rows.map((r) => String(r.date).slice(0, 10)).sort().pop();
  if (!last) return '❌ нет замеров';
  const month = now.toISOString().slice(0, 7);
  return (last.slice(0, 7) === month ? '✅ ' : '❌ ') + last.split('-').reverse().join('.');
}

const FIELDS = ['Вес', 'Талия', 'Ягодицы', 'Грудь', 'Рука', 'Бедро', 'Плечи'];

/** Какие месяцы тренер скрыл от клиента. Демо начинает с одного скрытого:
 *  оба состояния кнопки должны быть видны без лишних нажатий. */
let hiddenMonths = ['Июль 2026'];
// Программа по неделям в демо (IDEA-7): ?mockWeeks=1 — тренировки по неделям
// 1, 1, 2…, вторая неделя лёгкая; правило и выборы — по месяцам
const mockWeeksOn = typeof location !== 'undefined' && new URLSearchParams(location.search).get('mockWeeks') === '1';
const demoWeeks = {};
// Один раз при запуске: дальше недели правит тренер, plan.save их хранит
let demoWeeksSeeded = false;
const withDemoWeeks = (blocks) => {
  if (mockWeeksOn && !demoWeeksSeeded) {
    demoWeeksSeeded = true;
    blocks.forEach((b, i) => { b.week = i < 2 ? 1 : 2; if (i >= 2) b.load = 'light'; });
  }
  return blocks;
};

// Тренеры сервиса: владелец, одна заявка и работающий тренер
let mockTrainers = [
  { id: 1, email: 'owner@fittrack.demo', name: 'Константин Соколов', status: 'active', owner: true, clients: 23, appliedAt: null,
    tier: 'owner', tierTitle: 'Владелец', activeClients: 23, clientLimit: null, lastSeenAt: daysAgo(0), workouts30: 64, sessions30: 81 },
  { id: 2, email: 'maria@fittrack.demo', name: 'Мария Ковалёва', status: 'pending', stage: 'test_sent', owner: false, clients: 0, appliedAt: daysAgo(2),
    lastSeenAt: null, workouts30: 0, sessions30: 0 },
  { id: 3, email: 'igor@fittrack.demo', name: 'Игорь Власов', status: 'active', owner: false, clients: 6, appliedAt: daysAgo(12),
    tier: 'start', tierTitle: 'Старт', activeClients: 4, clientLimit: 3, overLimit: true, lastSeenAt: daysAgo(3), workouts30: 9, sessions30: 12,
    profileReview: 'pending', profilePublished: false, profileHidden: false, openReports: 0 },
];

// Доступ к играм выбранным клиентам — «Управление → Игры» (Games.jsx)
let mockGameClients = [
  { row: 3, name: 'Анна Морозова', trainer: 'Константин Соколов', test: false, games: true },
  { row: 4, name: 'Олег Смирнов', trainer: 'Константин Соколов', test: false, games: false },
  { row: 9, name: 'Тестовый клиент', trainer: 'Константин Соколов', test: true, games: true },
];

/* Отбор тренеров и профили (FT-548): справочники и демо-данные как у сервера */
const MOCK_DICTS = {
  specialties: ['Снижение веса', 'Набор мышечной массы', 'Сила', 'Выносливость', 'Функциональный тренинг', 'Для начинающих', 'Подготовка к соревнованиям'],
  formats: { gym: 'В зале', online: 'Онлайн', outdoor: 'На улице' },
  reportReasons: { fake: 'Неправда о себе, чужие фото', unsafe: 'Опасные советы, обещания вылечить', rude: 'Грубость, оскорбления', spam: 'Реклама, спам, мошенничество', other: 'Другое' },
};
let mockTest = {
  passPercent: 80,
  questions: [
    { id: 'q1', kind: 'choice', text: 'Клиент во время приседа жалуется на резкую боль в колене. Что делаете?', options: ['Снижаю вес и продолжаем', 'Останавливаю упражнение, выясняю характер боли; при острой боли — советую обратиться к врачу', 'Делаем растяжку и продолжаем'], correct: 1 },
    { id: 'q2', kind: 'choice', text: 'Оценка усилия RPE 8 означает:', options: ['8 повторений', 'В запасе остаётся примерно 2 повторения', '80 % от максимума'], correct: 1 },
    { id: 'o1', kind: 'open', text: 'Как проходит ваша первая встреча с новым клиентом?' },
  ],
};
const mockProfileOf = (name, city) => ({
  name, photo: '', city, formats: ['gym', 'online'], gyms: 'X-Fit Сокол', experience: 6, specialties: ['Сила', 'Снижение веса'],
  about: 'Тренирую шесть лет. Ставлю технику, подбираю нагрузку под график и не обещаю чудес за месяц.', priceFrom: 2500,
});
const mockEmptyProfile = { review: 'none', reviewNote: '', docsChecked: false, hidden: false, hiddenReason: '' };
let mockProfiles = {
  1: { ...mockEmptyProfile, draft: mockProfileOf('Константин Соколов', 'Москва'), published: mockProfileOf('Константин Соколов', 'Москва'), docsChecked: true },
  2: { ...mockEmptyProfile, draft: mockProfileOf('Мария Ковалёва', 'Казань'), published: null },
  3: { ...mockEmptyProfile, draft: mockProfileOf('Игорь Власов', 'Москва'), published: null, review: 'pending' },
};
let mockApplications = {
  2: {
    decisionNote: '', anketaAt: daysAgo(2), ownerNote: '',
    private: { phone: '+7 900 123-45-67', callTime: 'будни после 18:00', education: 'КГАФКСиТ', certificates: 'FPA, 2021', workplace: 'X-Fit', clientsNow: 9, why: 'Хочу вести клиентов онлайн', links: '' },
    test: { at: daysAgo(1), score: 1, total: 2, passPercent: 80, passed: false, items: [
      { id: 'q1', kind: 'choice', text: mockTest.questions[0].text, options: mockTest.questions[0].options, correct: 1, picked: 1, right: true },
      { id: 'q2', kind: 'choice', text: mockTest.questions[1].text, options: mockTest.questions[1].options, correct: 1, picked: 2, right: false },
      { id: 'o1', kind: 'open', text: mockTest.questions[2].text, answer: 'Знакомимся, спрашиваю о цели, опыте и травмах, смотрю базовые движения: присед, наклон, отжимание.' },
    ] },
  },
};
let mockReports = [
  { id: 1, trainerId: 1, trainerName: 'Константин Соколов', from: 'client', reason: 'spam', reasonTitle: 'Реклама, спам, мошенничество', text: 'Проверка жалобы в демо', status: 'open', createdAt: daysAgo(0), resolvedAt: null },
];

function mockProfileState(id) {
  const p = mockProfiles[id] || { ...mockEmptyProfile, draft: mockProfileOf('', ''), published: null };
  return { ...p, gaps: [], changed: !!p.published && JSON.stringify(p.published) !== JSON.stringify(p.draft), ...MOCK_DICTS };
}

function mockOwnerTrainer(id) {
  const t = mockTrainers.find((x) => x.id === Number(id));
  const app = mockApplications[t.id] || { decisionNote: '', anketaAt: null, ownerNote: '', private: {}, test: null };
  return {
    id: t.id, name: t.name, email: t.email, status: t.status,
    application: { ...app, stage: t.stage || null, profile: mockProfileState(t.id).draft },
    profile: mockProfileState(t.id),
    reports: mockReports.filter((r) => r.trainerId === t.id),
    ...MOCK_DICTS,
  };
}

let mockCandidateState = {
  stage: new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '').get('mockStage') || 'anketa',
  profile: { ...mockProfileOf('Мария Ковалёва', ''), about: '', specialties: [] },
  private: { phone: '', callTime: '', education: '', certificates: '', workplace: '', clientsNow: null, why: '', links: '' },
};

function mockCandidate() {
  const s = mockCandidateState;
  return {
    status: 'pending', stage: s.stage, name: 'Мария Ковалёва', email: 'maria@fittrack.demo', note: '',
    profile: s.profile, private: s.private, anketaAt: null, testAt: null,
    ...(s.stage === 'test' ? { test: { questions: mockTest.questions.map(({ correct, ...q }) => q) } } : {}),
    ...MOCK_DICTS,
  };
}

/** Фото профиля в демо — data-URL сразу в черновик (library.js, uploadProfilePhoto) */
export function mockProfilePhoto(url) {
  mockProfiles[1] = { ...mockProfiles[1], draft: { ...mockProfiles[1].draft, photo: url } };
}

// Панель «Управление» (Admin.jsx): тарифы, флаги и аналитика демо-сервера
let mockTariffSettings = {
  tiers: [
    { key: 'start', title: 'Старт', upTo: 3, price: 0 },
    { key: 'growth', title: 'Рост', upTo: 15, price: 490 },
    { key: 'pro', title: 'Про', upTo: 50, price: 990 },
    { key: 'studio', title: 'Студия', upTo: 150, price: 1990 },
  ],
  overPerClient: 10, plusPrice: 299, plusTrialDays: 14, programSwitchDays: 28, catalogFeePercent: 10, catalogFeeMonths: 3,
};
const FLAG_TEXT = {
  trainerSignup: {
    env: 'TRAINER_SIGNUP', title: 'Регистрация тренеров', riskyTo: true,
    on: 'Тренеры подают заявку сами на странице входа, кабинет — после вашего одобрения',
    off: 'Входят только тренеры из TRAINER_EMAILS и уже одобренные',
    caution: 'Новый тренер — новый участник обработки данных клиентов: включать после юридической проверки (docs/legal).',
  },
  tariffs: {
    env: 'TARIFFS', title: 'Тарифы', riskyTo: true,
    on: 'Лимит активных клиентов по ступени тренера, рацион — в «Плюсе»',
    off: 'Открыто всё, как до тарифов; ступени только считаются',
    caution: 'Включать одним днём с оплатами и сборкой iPhone (FT-559): без оплат тренеру нечем снять лимит.',
  },
  pushOff: {
    env: 'PUSH_OFF', title: 'Пауза push-уведомлений', riskyTo: false,
    on: 'Уведомления не уходят: ни Google, ни Apple данных не получают',
    off: 'Уведомления уходят через Google (Android, Chrome) и Apple',
    caution: 'Снимать паузу — только после ответа Роскомнадзора по трансграничной передаче (ст. 12 152-ФЗ).',
  },
};
const mockStories = { topics: null, at: null, history: [] };

// Темы файлом (22.10.2026): загруженные лежат в том же хранилище, что и у
// приложения (palettes.js, THEMES_KEY), — чтобы демо и снимки скилла
// app-theme (shots.mjs кладёт тему туда заранее) показывали её после
// обновления списка, а не теряли
const mockThemes = { history: [] };
const readMockThemes = () => {
  try { return JSON.parse(localStorage.getItem('app_themes_v1')) || { themes: [], closed: [] }; } catch (_) { return { themes: [], closed: [] }; }
};
const mockThemeDoc = () => {
  if (!mockThemes.doc) {
    const pub = readMockThemes();
    mockThemes.doc = { themes: (pub.themes || []).map((t) => ({ ...t, closed: !!t.closed, at: new Date().toISOString(), by: 'owner@fittrack.demo' })), closed: pub.closed || [] };
  }
  return mockThemes.doc;
};
const mockThemesState = () => ({ ...mockThemeDoc(), max: 20, history: mockThemes.history });
const mockThemeLog = (text) => mockThemes.history.unshift({ at: new Date().toISOString(), text: text + ' · owner@fittrack.demo' });
// Стикерпак настройки тренажёров (16.11.2026)
const mockStickers = { list: [], hidden: [] };
const mockStickersState = () => ({ stickers: mockStickers.list, hidden: mockStickers.hidden, usage: {}, builtin: [...BUILTIN_IDS] });
// Наборы для игр (22.10.2026): как на сервере, демо-тренер — владелец
const mockPacks = { history: [] };
const mockPackDoc = () => {
  if (!mockPacks.list) {
    try { mockPacks.list = (JSON.parse(localStorage.getItem('app_game_packs_v1')) || {}).packs || []; } catch (_) { mockPacks.list = []; }
    mockPacks.list = mockPacks.list.map((p) => ({ ...p, closed: !!p.closed, at: new Date().toISOString(), by: 'owner@fittrack.demo' }));
  }
  return mockPacks.list;
};
const mockPackSummary = (p) => (p.game === 'plank' ? `${(p.questions || []).length} вопр.` : `${(p.levels || []).length} ур.`);
const mockPacksState = () => ({ packs: mockPackDoc().map((p) => ({ ...p, summary: mockPackSummary(p) })), max: 30, history: mockPacks.history });
const mockPackLog = (text) => mockPacks.history.unshift({ at: new Date().toISOString(), text: text + ' · owner@fittrack.demo' });
const mockVersions = {
  appStore: { version: '1.5', build: 22, url: 'https://apps.apple.com/ru/app/id6816619723', source: 'lookup', at: '2026-10-18T18:52:49Z' },
  testflight: { version: '1.6', build: 25, url: 'itms-beta://beta.itunes.apple.com/v1/app/6816619723', source: 'build', at: '2026-10-21T12:00:00Z', visible: true },
  builds: [{ version: '1.6', build: 25 }, { version: '1.6', build: 24 }, { version: '1.5', build: 22 }],
  lookup: { ok: true, version: '1.5', at: '2026-10-22T09:00:00Z' },
  history: [],
};
const mockStoriesState = () => ({
  topics: mockStories.topics, updatedAt: mockStories.at, updatedBy: mockStories.at ? 'owner@fittrack.demo' : null,
  limits: { topics: 8, frames: 24, label: 24, caption: 80, heading: 90, body: 700, date: 30 },
  history: mockStories.history.slice(0, 10),
});

const mockFlags = {
  trainerSignup: { value: false, envValue: false },
  tariffs: { value: false, envValue: false },
  pushOff: { value: true, envValue: true },
};
const mockFlagHistory = [];
const mockFlagState = () => ({
  flags: Object.keys(FLAG_TEXT).map((key) => ({
    key,
    ...FLAG_TEXT[key],
    value: mockFlags[key].value,
    envValue: mockFlags[key].envValue,
    overridden: !!mockFlags[key].setAt,
    setBy: mockFlags[key].setAt ? 'owner@fittrack.demo' : null,
    setAt: mockFlags[key].setAt || null,
  })),
  history: mockFlagHistory.slice(0, 10),
});
const mockTariffs = () => ({
  on: mockFlags.tariffs.value,
  settings: mockTariffSettings,
  trainers: mockTrainers.filter((t) => t.status === 'active').map((t) => ({
    id: t.id, email: t.email, name: t.name, owner: t.owner, tier: t.tier, title: t.tierTitle, paidUntil: t.paidUntil || null,
    activeClients: t.activeClients, clientLimit: t.clientLimit, overLimit: !!t.overLimit,
    needed: t.owner ? { key: 'pro', title: 'Про', price: 990 } : { key: 'growth', title: 'Рост', price: 490 },
  })),
});
const mockStats = () => ({
  at: new Date().toISOString(),
  people: { clients: { withTrainer: 27, selfOnly: 5, archived: 9 }, trainers: { owner: 1, active: 1, pending: 1 } },
  seen: { clients: { day: 9, week: 21, month: 29 }, trainers: { day: 1, week: 2, month: 2 } },
  training: {
    week: { workouts: 18, sets: 342, clients: 11, withTrainer: 24 },
    month: { workouts: 71, sets: 1388, clients: 19, withTrainer: 93 },
  },
  growth: [3, 1, 4, 2, 6, 3, 5, 4].map((clients, i) => {
    const end = Date.now() - (7 - i) * 7 * 86400000;
    const link = Math.floor(clients / 3);
    const trainer = Math.ceil(clients / 2);
    return {
      from: new Date(end - 7 * 86400000).toISOString().slice(0, 10),
      to: new Date(end - 1).toISOString().slice(0, 10),
      clients,
      bySource: { trainer, link, self: clients - trainer - link },
      trainers: i === 6 ? 1 : 0,
    };
  }),
  retention: {
    ever: 34,
    active: 21,
    cohorts: ['2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10']
      .map((month, i) => ({ month, started: [4, 3, 5, 6, 9, 7][i], active: [2, 1, 3, 4, 6, 5][i] })),
  },
  versions: [
    { platform: 'ios', devices: 12, latest: '1.5 (20)', outdated: 3, versions: [
      { version: '1.5 (20)', devices: 9, latest: true }, { version: '1.4 (18)', devices: 3, latest: false }] },
    { platform: 'android', devices: 6, latest: '1.5 (8)', outdated: 0, versions: [{ version: '1.5 (8)', devices: 6, latest: true }] },
  ],
  errors: [
    { message: 'Не удалось отправить письмо', error: 'Connection timeout', where: 'POST /', fatal: false, count: 2, firstAt: daysAgo(1), lastAt: daysAgo(0) },
  ],
  alerts: { on: true, sentToday: 1, lastAt: daysAgo(0), lastError: null },
});

const mockEmpty = () => new URLSearchParams(window.location.search).has('mockEmpty');

const PLAN_BLOCKS = [
  {
    title: 'Тренировка 1 — верх',
    exercises: [
      { name: 'Жим лёжа', weight: '72.5', prevWeight: '70', sets: '4', reps: '8', rpe: '8' },
      // Типы упражнений (track) — как их отдаёт сервер: дропсет, вес
      // одной гантели, свой вес с добавкой
      { name: 'Тяга штанги в наклоне', weight: '65', prevWeight: '62.5', sets: '4', reps: '10', rpe: '7', technique: 'dropset' },
      // Из базы, с ключевым словом «Коротко» (FT-792) — подпись в ленте карточки
      { name: 'Жим гантелей сидя', weight: '24', prevWeight: '24', sets: '3', reps: '12', rpe: '8', track: { kind: 'strength', machine: '', unilateral: false, perSide: true },
        exercise: { name: 'Жим гантелей сидя', shortName: 'Жим гантелей сидя', muscle: 'Плечи', equipment: 'Гантели', media: { kind: 'animation', url: 'Dumbbell_Shoulder_Press' },
          // Лист упражнения (15.11.2026): шаг с пояснением после «;», ошибки — метками
          notes: 'Спина прижата к спинке; гантели на уровне ушей, локти под кистями.\nВыжимайте вверх до почти прямых рук; внизу — без паузы.\nОшибка: прогибать поясницу, сводить гантели со стуком или опускать локти ниже плеч.',
          muscles: { primary: ['front-deltoids'], secondary: ['triceps'] }, machines: [], alternatives: [], noteKey: 'e:жим гантелей сидя', setup: '' } },
      { name: 'Подтягивания', weight: '+5', prevWeight: '0', sets: '4', reps: 'макс', rpe: '9', track: { kind: 'bodyweight', machine: '', unilateral: false, perSide: false } },
    ],
  },
  {
    title: 'Тренировка 2 — низ',
    exercises: [
      // Кардио-разминка: время, скорость, наклон
      { name: 'Беговая дорожка', weight: '', prevWeight: '', sets: '1', reps: '', rpe: '', track: { kind: 'cardio', machine: 'treadmill', unilateral: false, perSide: false },
        cardio: { machine: 'treadmill', metrics: ['time', 'distance'], targets: { time: '10', distance: '1.2', kcal: '', pulse: '' }, settings: { speed: '6', incline: '5', level: '' }, intervals: null } },
      // Из базы: карточка с техникой и проверенной инструкцией «Как настроить»
      // startSets/lastRun — как посчитал бы сервер (lib/effort.js): в
      // последний раз лесенка 60 · 80 · 95 · 95 · 95 на 5 и «легко» —
      // сегодня рабочим +10
      { name: 'Присед со штангой', weight: '95', prevWeight: '90', lastWeight: '95', sets: '5', reps: '5', rpe: '8', exerciseId: 3,
        startSets: [['70', 'work'], ['90', 'work'], ['105', 'work'], ['105', 'work'], ['105', 'work']].map(([weight, kind]) => ({ weight, reps: '5', kind })),
        lastRun: { date: '2026-09-29', weights: ['60', '80', '95', '95', '95'], reps: ['5', '5', '5', '5', '5'], planReps: '5', effort: 'easy', streak: 0, action: 'up', step: 10 },
        // Тренажёры и замены (FT-478, FT-479): прошлый раз — на раме у окна
        machine: { uid: 'rack01', name: 'Силовая рама у окна' },
        notes: { 'm:rack01|приседания со штангой': 'Крюки на 4-й, упоры на 2-й' },
        exercise: { name: 'Приседания со штангой', shortName: 'Присед со штангой', muscle: 'Ноги', equipment: 'Штанга', media: { kind: 'animation', url: 'Barbell_Squat' },
          notes: 'Гриф на верх трапеций; лопатки сведены, взгляд вперёд.\nВниз — таз назад, колени по линии носков; вверх — на выдохе.\nОшибка: колени заваливаются внутрь, пятки отрываются от пола.',
          machines: [
            { uid: 'rack01', name: 'Силовая рама у окна', photo: `${(import.meta.env && import.meta.env.BASE_URL) || '/'}anim/Barbell_Squat/0.jpg`, setup: 'Крюки — переставляются по отметкам на стойках.\nСтраховочные упоры — штыри, вынимаются наружу.' },
            { uid: 'smith1', name: 'Стойка у зеркала', photo: '', setup: '' },
          ],
          alternatives: [{ id: 10, name: 'Жим ногами' }],
          noteKey: 'e:приседания со штангой',
          setup: 'Стойки — крюки на уровне середины груди.\nСтраховочные упоры — чуть ниже нижней точки приседа.\nОшибка: упоры выше нижней точки — штанга на них ляжет.' } },
      // Повторы другие: в последний раз 100 × 3, сегодня 10 — пересчёт
      { name: 'Румынская тяга', weight: '85', prevWeight: '80', sets: '4', reps: '10', rpe: '7',
        startSets: ['82.5', '82.5', '82.5', '82.5'].map((weight) => ({ weight, reps: '10', kind: 'work' })),
        lastRun: { date: '2026-09-26', weights: ['100', '100', '100'], reps: ['3', '3', '3'], planReps: '10', effort: 'ok', streak: 1, action: 'scaled', step: 0, scaled: '82.5' } },
      // Суперсет: в таблице это объединённая ячейка «Подходы», здесь —
      // общая группа. Демо должно показывать и его, иначе увидеть эту
      // часть экрана можно только на живом клиенте.
      { name: 'Выпады с гантелями', weight: '20', prevWeight: '20', sets: '3', reps: '12', rpe: '8', supersetGroup: 'superset-9-10', track: { kind: 'strength', machine: '', unilateral: true, perSide: true } },
      { name: 'Подъём на носки', weight: '40', prevWeight: '40', sets: '3', reps: '15', rpe: '7', supersetGroup: 'superset-9-10' },
    ],
  },
  {
    // Кардио отдельным днём: цели по калориям и пульсу, интервалы
    title: 'Кардио — интервалы',
    exercises: [
      { name: 'Эллипс', weight: '', prevWeight: '', sets: '1', reps: '', rpe: '', track: { kind: 'cardio', machine: 'elliptical', unilateral: false, perSide: false },
        cardio: { machine: 'elliptical', metrics: ['time', 'kcal', 'pulse'], targets: { time: '30', distance: '', kcal: '300', pulse: '130–150' }, settings: { speed: '', incline: '', level: '6' },
          intervals: { rounds: 6, fast: { time: '1:00', speed: '', incline: '', level: '12' }, slow: { time: '2:00', speed: '', incline: '', level: '5' } } } },
    ],
  },
];

/**
 * Карта мышц в демо (FT-491) — как угадал бы сервер (lib/muscle-map.js):
 * [основные, синергисты]. Правки тренера — в demoMuscleEdits по названию.
 */
const DEMO_MUSCLE_MAP = {
  'жим лёжа': [['chest'], ['triceps', 'front-deltoids']],
  'жим гантелей лёжа': [['chest'], ['triceps', 'front-deltoids']],
  'тяга штанги в наклоне': [['lats', 'trapezius'], ['back-deltoids', 'biceps']],
  'тяга верхнего блока к груди': [['lats'], ['biceps', 'back-deltoids']],
  'жим гантелей сидя': [['front-deltoids'], ['triceps', 'trapezius']],
  'подтягивания': [['lats'], ['biceps', 'back-deltoids']],
  'беговая дорожка': [[], ['quadriceps', 'hamstrings', 'calves']],
  'присед со штангой': [['quadriceps', 'glutes'], ['hamstrings', 'adductors', 'calves']],
  'приседания со штангой': [['quadriceps', 'glutes'], ['hamstrings', 'adductors', 'calves']],
  'румынская тяга': [['hamstrings', 'glutes'], ['lower-back']],
  'выпады с гантелями': [['quadriceps', 'glutes'], ['hamstrings', 'adductors', 'calves']],
  'подъём на носки': [['calves'], []],
  'эллипс': [[], ['quadriceps', 'glutes']],
  'ягодичный мост со штангой': [['glutes'], ['hamstrings']],
  'махи гантелями в стороны': [['front-deltoids', 'back-deltoids'], ['trapezius']],
  'подъём гантелей на бицепс': [['biceps'], ['forearms']],
  'планка': [['abs'], ['obliques', 'front-deltoids']],
  'бёрпи': [['quadriceps', 'glutes', 'front-deltoids'], ['chest', 'lats', 'abs', 'hamstrings', 'triceps']],
  'жим ногами': [['quadriceps', 'glutes'], ['hamstrings', 'adductors', 'calves']],
};
const demoMuscleEdits = new Map();
function demoMuscles(name) {
  const key = String(name || '').trim().toLowerCase();
  if (demoMuscleEdits.has(key)) return { muscles: demoMuscleEdits.get(key), musclesCustom: true };
  const [primary, secondary] = DEMO_MUSCLE_MAP[key] || [[], []];
  return { muscles: { primary, secondary } };
}
const withDemoMuscles = (blocks) => blocks.map((b) => ({ ...b, exercises: b.exercises.map((e) => ({ ...e, ...demoMuscles(e.name), ...(e.muscles ? { muscles: e.muscles } : {}) })) }));

const MONTHS = ['Сентябрь 2026', 'Август 2026', 'Июль 2026', 'Июнь 2026'];
try {
  const saved = JSON.parse(localStorage.getItem('ft775-program-demo') || 'null');
  if (saved) { PLAN_BLOCKS.splice(0, PLAN_BLOCKS.length, ...saved.blocks); Object.assign(demoWeeks, saved.weeks); if (!MONTHS.includes(saved.month)) MONTHS.unshift(saved.month); }
} catch { /* Демо остаётся доступным при закрытом хранилище. */ }
// Редактор по неделям (FT-788) в демо: ?mockSchedule=1 — программа по датам
// с прошлого понедельника, Пн Ср Пт; у тренировок id, как на сервере
const demoBlockId = (i) => 'b' + (i + 1).toString(16).padStart(16, '0');
if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('mockSchedule') === '1') {
  PLAN_BLOCKS.forEach((b, i) => { b.id = b.id || demoBlockId(i); b.week = 1; delete b.load; });
  const startsOn = addDays(monday(dateKey()), -7);
  demoWeeks[MONTHS[0]] = { schedule: 1, startsOn, effectiveOn: startsOn, length: 1, rule: 'client', startWeek: 1, days: [1, 3, 5], choices: {} };
  // ?mockBook=1 — этап 4: дни по записям, записи ср и пт этой недели в 18:00
  if (new URLSearchParams(location.search).get('mockBook') === '1') {
    const at = (d, h) => { const [y, m, dd] = addDays(monday(dateKey()), d).split('-').map(Number); return new Date(y, m - 1, dd, h).toISOString(); };
    Object.assign(demoWeeks[MONTHS[0]], { bySchedule: 1, solo: [PLAN_BLOCKS[1].id], days: [1, 3, 6], bookings: [{ id: 'demo-b1', at: at(2, 18) }, { id: 'demo-b2', at: at(4, 18) }] });
  }
}
function saveDemoProgram(params, blocks) {
  const was = demoWeeks[params.month] || {};
  const next = { ...was, ...(params.weeks || {}) };
  if (was.schedule === 1) {
    const from = params.effectiveOn || nextMonday();
    if (from !== (was.effectiveOn || was.startsOn)) {
      const { history, ...settings } = was;
      next.history = [...(history || []), { from: was.effectiveOn || was.startsOn, blocks: structuredClone(PLAN_BLOCKS), settings }];
    }
    const timeline = scheduledPlan({blocks:PLAN_BLOCKS,sessions:[],month:params.month,cfg:was,today:new Date(from+'T12:00:00')});
    const cycle = timeline.weeks[timeline.currentIndex];
    if (cycle?.rhythm) {
      next.queueAt = cycle.queueAt;
      next.rhythmAt = cycle.phase;
    }
    next.effectiveOn = from;
  }
  const patch = params.weeks || {};
  const restart = ('firstSessionId' in patch && patch.firstSessionId !== (was.firstSessionId || ''))
    || (was.oneSession && 'oneSession' in patch && !patch.oneSession);
  if (restart) {
    delete next.queueAt;
    delete next.rhythmAt;
  } else if ('rhythm' in patch && JSON.stringify(patch.rhythm) !== JSON.stringify(was.rhythm || [])) {
    delete next.queueAt;
    delete next.rhythmAt;
  }
  demoWeeks[params.month] = next;
  blocks.forEach((b, i) => { b.id ||= 'b' + String(i + 1).padStart(16, '0'); });
  if (!MONTHS.includes(params.month)) MONTHS.unshift(params.month);
  if (next.schedule === 1) localStorage.setItem('ft775-program-demo', JSON.stringify({ month: params.month, blocks, weeks: demoWeeks }));
}


const CLIENTS = [
  { row: 3, name: 'Анна Морозова', source: 'referral', price: 3000, count: 10, balance: 12000, trainings: 6, revenue: 18000, payer: '', template: 'P01 — Набор массы', monthStatus: '✅ Сентябрь 2026 создан', lastMeasureStatus: '✅ 13.09.2026', monthSheetStatus: '✅ Сентябрь 2026', lastTrainingDate: daysAgo(2), nextTrainingDate: daysAhead(2, '10:00'), startDate: daysAgo(400), birthDate: null, chatId: '11111', clientKey: 'anna', hasLink: true },
  { row: 4, name: 'Евгений и Екатерина', source: 'gym', price: 4000, count: 8, balance: -4000, trainings: 4, revenue: 16000, payer: '', template: 'P03 — Сплит', monthStatus: '✅ Сентябрь 2026 создан', lastMeasureStatus: 'Евгений: ✅ 08.09.2026  |  Екатерина: ❌ 20.07.2026', monthSheetStatus: '✅ Сентябрь 2026', lastTrainingDate: daysAgo(5), nextTrainingDate: daysAhead(5, '19:00'), startDate: daysAgo(220), birthDate: null, chatId: '22222', clientKey: 'evgeny', hasLink: true, members: ['Евгений', 'Екатерина'] },
  // Сплит отдельными карточками (30.09.2026): пара скрыта, участники — в скобке
  { row: 29, name: 'Олег + Светлана', price: 4000, balance: 16000, trainings: 3, revenue: 12000, payer: '', lastTrainingDate: daysAgo(2), nextTrainingDate: daysAhead(0, '23:30'), chatId: '', clientKey: 'os', hasLink: false, members: ['Олег', 'Светлана'], pairHidden: true },
  { row: 30, name: 'Олег', price: 2500, balance: 0, trainings: 3, revenue: 0, payer: '', lastTrainingDate: daysAgo(2), nextTrainingDate: daysAhead(0, '23:30'), chatId: '66666', clientKey: 'oleg', hasLink: false, invited: true, splitOf: 29, splitName: 'Олег + Светлана', splitPayer: true, splitPayerRow: 30, splitPayerName: 'Олег', splitBalance: 16000, splitTrainingsLeft: 4 },
  { row: 31, name: 'Светлана', price: 2500, balance: 0, trainings: 3, revenue: 0, payer: '', lastTrainingDate: daysAgo(2), nextTrainingDate: daysAhead(0, '23:30'), chatId: '77777', clientKey: 'sveta', hasLink: false, invited: true, splitOf: 29, splitName: 'Олег + Светлана', splitPayer: false, splitPayerRow: 30, splitPayerName: 'Олег', splitBalance: 16000, splitTrainingsLeft: 4 },
  { row: 5, name: 'Дмитрий Соколов', source: 'referral', price: 2500, count: 12, balance: 7500, trainings: 9, revenue: 22500, payer: '', template: 'REPEAT_LAST_MONTH', monthStatus: '✅ Сентябрь 2026 создан', lastMeasureStatus: '❌ 02.08.2026', monthSheetStatus: '✅ Сентябрь 2026', lastTrainingDate: daysAgo(1), nextTrainingDate: daysAhead(1, '08:30'), startDate: daysAgo(700), birthDate: null, chatId: '33333', clientKey: 'dmitry', hasLink: true },
  { row: 6, name: 'Мария Волкова', price: 3000, count: 10, balance: 0, trainings: 0, revenue: 0, payer: '', template: '', monthStatus: '', lastMeasureStatus: '', monthSheetStatus: '❌ нет "Сентябрь 2026"', lastTrainingDate: daysAgo(38), startDate: daysAgo(120), birthDate: null, chatId: '', clientKey: 'maria', hasLink: false },
  { row: 7, name: 'Игорь Лебедев', source: 'social', price: 3500, count: 8, balance: 14000, trainings: 7, revenue: 24500, payer: '', template: 'P02 — Сила', monthStatus: '✅ Сентябрь 2026 создан', lastMeasureStatus: '✅ 11.09.2026', monthSheetStatus: '✅ Сентябрь 2026', lastTrainingDate: daysAgo(3), startDate: daysAgo(310), birthDate: '1988' + daysAhead(3, '00:00').slice(4, 10), chatId: '44444', clientKey: 'igor', hasLink: true },
  // Онлайн-ведение (FT-530): занятий с тренером нет, оплачен месяц
  { row: 8, name: 'Ксения Орлова', price: 6000, count: 0, balance: 0, trainings: 0, revenue: 6000, payer: '', template: '', monthStatus: '', lastMeasureStatus: '✅ 05.10.2026', monthSheetStatus: '✅ Сентябрь 2026', lastTrainingDate: null, startDate: daysAgo(40), birthDate: null, chatId: '88888', clientKey: 'ksenia', hasLink: false, online: true, onlineUntil: isoDay(new Date(Date.now() + 20 * 86400000)) },
];

// Завершение сплита (FT-831, этап 5): архив живёт до перезагрузки страницы
const DEMO_SPLIT_ARCHIVE = new Map();

function demoSplitHistory(pair) {
  const members = CLIENTS.filter((c) => c.splitOf === pair).map(({ row, name }) => ({ row, name }));
  const set = (weight, reps) => ({ weight, reps });
  const both = (name, a, b) => [{ name, who: members[0]?.name, sets: a }, { name, who: members[1]?.name, sets: b }];
  const sessions = [
    { at: daysAgo(2), title: 'Ноги', exercises: both('Жим ногами', [set(120, 12), set(140, 10)], [set(70, 15), set(80, 12)]) },
    { at: daysAgo(5), title: 'Спина', exercises: [{ name: 'Тяга верхнего блока', who: members[1]?.name, sets: [set(35, 12), set(40, 10)] }] },
    { at: daysAgo(9), title: 'Грудь', exercises: both('Жим лёжа', [set(80, 8), set(80, 7)], [set(30, 12), set(32.5, 10)]) },
  ];
  return { pair, members, total: 3, together: 2, closedAt: null, accounts: [], sessions };
}

function demoSplitPreview(pair) {
  const { members, total, together } = demoSplitHistory(pair);
  if (!members.length) throw new Error('Состав изменился. Обновите карточку.');
  const cards = CLIENTS.filter((c) => c.splitOf === pair);
  const rows = [pair, ...members.map((m) => m.row)];
  const booking = [...DEMO_SCHEDULE_CHANGES.values()]
    .filter((e) => e && rows.includes(e.clientRow) && Date.parse(e.endsAt) > Date.now())
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0] || null;
  const own = cards.map((c) => ({ name: c.name, balance: c.balance || 0, price: c.price || 0, gifts: 0, shared: false }));
  const shared = cards[0].splitRates ? [] : [{ name: cards[0].splitName, balance: cards[0].splitBalance || 0,
    price: CLIENTS.find((c) => c.row === pair)?.price || 0, gifts: 0, shared: true }];
  return { pair, members, total, together, active: false, activeName: null, booking, series: false, accounts: [...shared, ...own] };
}

// Онлайн-ведение (FT-530): у онлайн-клиента в обзоре срок вместо пакета
function onlineOverview(params, base) {
  const member = CLIENTS.find(x => x.row === Number(params.clientRow) && x.splitOf);
  if (member) {
    const members = CLIENTS.filter(c => c.splitOf === member.splitOf).map(({row,name}) => ({row,name}));
    const booking = [...DEMO_SCHEDULE_CHANGES.values()].filter(e => e && [member.row,member.splitOf].includes(e.clientRow) && Date.parse(e.endsAt)>Date.now()).sort((a,b)=>a.startsAt.localeCompare(b.startsAt))[0];
    return { ...base, row: member.row, name: member.name, split: { members, pairRow: member.splitOf, pairName: member.splitName },
      splitPersonal:member.splitPersonal, splitBooking: booking || null, nextTrainingDate: booking?.startsAt || null, nextTogether: booking?.clientRow === member.splitOf };
  }
  const c = CLIENTS.find((x) => x.row === Number(params.clientRow));
  if (c && c.hasSplitHistory) return { ...base, row: c.row, name: c.name, hasSplitHistory: true };
  if (!c || !c.online) return base;
  return {
    ...base, row: c.row, name: c.name, balance: c.balance, price: c.price,
    trainingsLeft: null, trainingsThisMonth: 0, lastTrainingDate: null, nextTrainingDate: null,
    packageEnding: { known: false },
    online: { until: c.onlineUntil || null, product: { name: '1 месяц', months: 1, paidAt: daysAgo(10) } },
  };
}

// Продукты онлайн-ведения тренера (21.10.2026)
const ONLINE_PRODUCTS = [
  { id: 1, name: '1 месяц', months: 1, price: 6000 },
  { id: 2, name: '3 месяца', months: 3, price: 15000 },
];

// Демо-ссылки входа: карточка → «Пригласить в приложение»
let accessLinks = {};

let trainerInvites = [
  {
    id: 'demo-reusable', kind: 'reusable', label: 'Ссылка для новых клиентов',
    createdAt: new Date().toISOString(), expiresAt: daysAhead(60, '12:00'),
    useCount: 2, active: true, url: window.location.origin + window.location.pathname + '?invite=demo-reusable-token',
  },
];

const MONTH_COLUMNS = ['Май 2026', 'Июнь 2026', 'Июль 2026', 'Август 2026', 'Сентябрь 2026'];

function financeMetric(label, unit, values) {
  const v = {};
  MONTH_COLUMNS.forEach((m, i) => { v[m] = values[i]; });
  v['2026'] = values[5] !== undefined ? values[5] : '';
  return { label, unit, norm: '', planYear: '', values: v };
}

/* ==========================================================================
 * Питание
 *
 * Справочники и формула здесь повторяют серверные намеренно: mock.js — это
 * и есть подменный сервер, и раз он отвечает на nutrition.save, отвечать он
 * обязан тем же, чем ответил бы настоящий (server/src/lib/nutrition.js и
 * src/150_OpsApi.js). Копия шкалы во фронте была бы ошибкой; копия в
 * заглушке сервера — её работа.
 * ========================================================================== */

const NUTRITION_OPTIONS = {
  sexes: [
    { value: 'm', label: 'Мужской' },
    { value: 'f', label: 'Женский' },
  ],
  activity: [
    { value: 'sedentary', label: 'Сидячий: работа за столом, тренировок нет', factor: 1.2 },
    { value: 'light', label: 'Лёгкая: 1–3 тренировки в неделю', factor: 1.375 },
    { value: 'moderate', label: 'Средняя: 3–5 тренировок в неделю', factor: 1.55 },
    { value: 'high', label: 'Высокая: 6–7 тренировок в неделю', factor: 1.725 },
    { value: 'very_high', label: 'Очень высокая: 2 тренировки в день или тяжёлая работа', factor: 1.9 },
  ],
  // Два вопроса (с 25.09.2026): чем занят день и тренировки в неделю
  lifestyles: [
    { value: 'desk', label: 'Сидячий: работа за столом, на машине', factor: 1.2 },
    { value: 'feet', label: 'Подвижный: работа стоя, много хожу пешком', factor: 1.35 },
    { value: 'labor', label: 'Физический труд: стройка, склад, доставка', factor: 1.5 },
  ],
  trainingStep: 0.05,
  trainingsMax: 14,
  goal: [
    { value: 'lose', label: 'Похудеть' },
    { value: 'keep', label: 'Быть в форме' },
    { value: 'gain', label: 'Набрать мышцы' },
  ],
  limits: {
    age: { min: 14, max: 100 },
    weight: { min: 30, max: 250 },
    height: { min: 120, max: 230 },
  },
};

const GOAL_MATH = {
  lose: { protein: 2.2, fat: 0.8 },
  keep: { protein: 1.8, fat: 1.0 },
  gain: { protein: 2.0, fat: 1.0 },
};

/** Шкала темпов — копия скриптовой (NUTRITION_PACE в src/150_OpsApi.js),
 *  по той же причине, что и остальная математика заглушки. */
const PACE_MATH = {
  lose: [
    { id: 'soft', factor: 0.90, label: 'Мягкий', note: '−10 %', hint: 'Дольше, но почти без голода' },
    { id: 'even', factor: 0.85, label: 'Ровный', note: '−15 %', hint: 'Средний темп, его и советуют' },
    { id: 'fast', factor: 0.80, label: 'Быстрый', note: '−20 %', hint: 'Заметный результат, тяжелее держать' },
  ],
  gain: [
    { id: 'soft', factor: 1.07, label: 'Мягкий', note: '+7 %', hint: 'Медленнее, но почти без жира' },
    { id: 'even', factor: 1.11, label: 'Ровный', note: '+11 %', hint: 'Средний темп, его и советуют' },
    { id: 'fast', factor: 1.15, label: 'Быстрый', note: '+15 %', hint: 'Быстрее масса, но и жира больше' },
  ],
  keep: [
    { id: 'even', factor: 1.00, label: 'Поддержание', note: '0 %', hint: 'Столько, сколько тратите' },
  ],
};

function mockPace(goal, id) {
  const list = PACE_MATH[goal] || PACE_MATH.keep;
  return list.find((p) => p.id === id) || list.find((p) => p.id === 'even') || list[0];
}

/** Анкета демо-клиента. null — ещё не заполнена, и экран открывается
 *  пустым: обе стороны сценария должны быть видны без перезагрузки. */
let nutrition = null;

let mockWishes = [{ id: 1, text: 'Колено побаливает при выпадах — можно заменить на что-то полегче?', status: 'read', createdAt: daysAgo(2), reply: '', repliedAt: null }];
let mockPhoneLogin = '';
let mockPhoneCheck = null;

function mockPhoneRequest(p = {}) {
  const phone = String(p.phone || '').replace(/\D/g, '');
  if (!/^7\d{10}$/.test(phone)) mockFail('Проверьте номер: нужен российский, +7 и десять цифр.');
  mockPhoneCheck = { key: 'demo-' + Date.now(), phone, method: p.method === 'sms' || p.method === 'tg' ? p.method : 'call', polls: 0 };
  return mockPhoneCheck.method !== 'call'
    ? { key: mockPhoneCheck.key, method: mockPhoneCheck.method, ttlMin: 10 }
    : { key: mockPhoneCheck.key, method: 'call', callPhone: '+78005008275', callPhonePretty: '+7 (800) 500-8275', ttlMin: 5 };
}

function mockPhoneConfirm(p = {}) {
  if (!mockPhoneCheck || p.key !== mockPhoneCheck.key) mockFail('Проверка устарела. Начните заново.');
  if (mockPhoneCheck.method === 'call') {
    mockPhoneCheck.polls += 1;
    if (mockPhoneCheck.polls < 3 && !mockPhoneCheck.ok) return { waiting: true };
    mockPhoneCheck.ok = true;
    return {};
  }
  if (!mockPhoneCheck.ok && String(p.code || '') !== '123456') mockFail('Код не подошёл.');
  mockPhoneCheck.ok = true;
  return {};
}

let mockGoal = { week: 2, steps: 8000, setBy: null, updatedAt: null };
// Данные о здоровье (FT-708): решение человека и месяц показателей с часов
let mockHealthAccess = { decision: 'granted', scope: 'full', decidedAt: daysAgo(12), consent: true };
let mockHealthRevoked = false;

function mockHealthDaily(params = {}) {
  const access = { ...mockHealthAccess };
  if (Number(params.clientRow) === 5 || mockHealthRevoked) return { from: daysAgo(29).slice(0, 10), days: [], latest: {}, access };
  const days = [];
  const sleep = [452, 398, 471, 425, 503, 386, 444, 462, 417, 489, 431, 376, 458, 447];
  const pulse = [58, 57, 59, 61, 58, 56, 57, 60, 62, 59, 57, 56, 58, 55];
  const hrv = [44, 47, 41, 38, 45, 49, 46, 42, 37, 43, 48, 50, 45, 52];
  const weights = { 27: 78.4, 24: 78.1, 20: 77.9, 17: 77.6, 13: 77.5, 10: 77.2, 6: 77.1, 3: 76.9, 1: 76.8 };
  for (let i = 29; i >= 0; i -= 1) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const k = i % 14;
    const min = sleep[k];
    const row = {
      member: '', date, sleepMin: min,
      sleepDeepMin: Math.round(min * 0.17), sleepRemMin: Math.round(min * 0.22), sleepLightMin: min - Math.round(min * 0.17) - Math.round(min * 0.22),
      sleepAwakeMin: 12 + (k % 4) * 5, restingHr: pulse[k], hrvMs: hrv[k],
      activeKcal: i === 0 ? 386 : 420 + ((k * 73) % 360), totalKcal: i === 0 ? 1690 : 2210 + ((k * 73) % 360),
      vo2max: i % 7 === 2 ? 41.8 + (29 - i) * 0.03 : null, weightKg: weights[i] || null, bodyFatPct: weights[i] ? Math.round((19.6 - (29 - i) * 0.04) * 10) / 10 : null,
    };
    days.push(row);
  }
  const lastOf = (key) => [...days].reverse().find((r) => r[key] !== null) || {};
  const latest = {
    weightKg: lastOf('weightKg').weightKg, weightDate: lastOf('weightKg').date,
    bodyFatPct: lastOf('bodyFatPct').bodyFatPct, bodyFatDate: lastOf('bodyFatPct').date,
    vo2max: Math.round(lastOf('vo2max').vo2max * 10) / 10, vo2maxDate: lastOf('vo2max').date,
  };
  return { from: days[0].date, days, latest, access };
}

// «Разбор дня»: правдоподобная неделя; сегодня — шаги почти добраны,
// тренировка была, белка мало, сон короче обычного
function mockDayReview(params = {}) {
  if (new URLSearchParams(window.location.search).get('mockDay') !== '1') return { enabled: false };
  const iso = (d) => new Date(Date.now() + 3 * 3600000 - d * 86400000).toISOString().slice(0, 10);
  const today = iso(0);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(params.day || '') ? params.day : today;
  const back = Math.round((Date.parse(today) - Date.parse(day)) / 86400000);
  const seed = (k) => ((back * 7 + k * 13) % 10) / 10;
  const ringsOf = (b) => {
    const s = b === 0 ? 0.86 : 0.6 + seed(1) * 0.7;
    const trained = b === 0 || b % 3 === 2;
    const food = b === 0 ? 0.47 : 0.7 + seed(2) * 0.4;
    const sleep = b === 0 ? 0.81 : 0.85 + seed(3) * 0.3;
    return [
      { id: 'move', label: 'Движение', value: Math.round(8000 * s), target: 8000, progress: s, closed: s >= 1 },
      { id: 'train', label: 'Тренировка', state: trained ? 'done' : 'rest', value: trained ? 58 : 0, doneWeek: 2, target: 3, progress: 1, closed: true },
      { id: 'food', label: 'Питание', value: b === 0 ? 1490 : Math.round(1800 * food), target: 1800, protein: b === 0 ? 62 : Math.round(130 * food), proteinTarget: 130, progress: Math.min(food, 1), over: food > 1.1, closed: food >= 0.9 && food <= 1.1 },
      { id: 'sleep', label: 'Сон', value: Math.round(420 * sleep), target: 420, usual: 430, progress: sleep, closed: sleep >= 1 },
    ];
  };
  const rings = ringsOf(back);
  const days = [...Array(7)].map((_, i) => {
    const b = back + 6 - i;
    const r = ringsOf(b);
    return { day: iso(b), inGoal: r.every((x) => x.closed), rings: r.map(({ id, progress, closed, state }) => ({ id, progress, closed, state })) };
  });
  const tips = back === 0
    ? [
      { id: 'protein', side: 'food', text: 'Белка 62 из 130 г. Добавьте ещё 68 г — например, курицу или рыбу на обед и творог на ужин.' },
      { id: 'steps', side: 'move', text: 'До нормы шагов 1 120 — это около 10 минут быстрой ходьбы.' },
    ]
    : [{ id: 'protein', side: 'food', text: `Белка было ${rings[2].protein} из 130 г.` }];
  return { enabled: true, day, today, goal: 'muscle', goalLabel: 'Набрать мышцы', rings, inGoal: rings.every((x) => x.closed), tips, days };
}

function mockAwards(params = {}) {
  const now = new Date();
  const day = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const g = mockGoal;
  const thisWeek = Math.min(1, g.week);
  // Клиент 5 в демо — тот, у кого серия прервалась: тренеру видно, кому написать
  const lastMonday = new Date(now);
  lastMonday.setDate(lastMonday.getDate() - ((lastMonday.getDay() + 6) % 7) - 7);
  const broke = Number(params.clientRow) === 5;
  const awards = [
    { id: 'train-1', title: 'Первая тренировка', note: 'С тренером, по программе в приложении или с часов', got: '2026-02-03' },
    { id: 'train-10', title: '10 тренировок', note: 'Дней с тренировкой за всё время', got: '2026-03-02' },
    { id: 'train-25', title: '25 тренировок', note: 'Дней с тренировкой за всё время', got: '2026-04-20' },
    { id: 'train-50', title: '50 тренировок', note: 'Дней с тренировкой за всё время', got: '2026-07-01' },
    { id: 'train-100', title: '100 тренировок', note: 'Дней с тренировкой за всё время', got: null, done: 87, need: 100 },
    { id: 'train-250', title: '250 тренировок', note: 'Дней с тренировкой за всё время', got: null, done: 87, need: 250 },
    { id: 'weeks-4', title: 'Месяц без пропусков', note: '4 недели подряд с выполненной целью недели', got: '2026-03-08' },
    { id: 'weeks-12', title: 'Три месяца подряд', note: '12 недель подряд с выполненной целью недели', got: null, done: 9, need: 12 },
    { id: 'weeks-26', title: 'Полгода подряд', note: '26 недель подряд с выполненной целью недели', got: null, done: 9, need: 26 },
    { id: 'record-1', title: 'Первый рекорд', note: 'Рабочий вес в упражнении больше, чем когда-либо раньше', got: '2026-02-17' },
    { id: 'record-10', title: '10 рекордов', note: 'Десять раз побить свой лучший вес', got: null, done: 7, need: 10 },
    { id: 'measure-1', title: 'Первый замер', note: 'Вес или обхваты в «Прогрессе»', got: '2026-02-03' },
    { id: 'measure-4', title: 'Замеры месяц подряд', note: 'Хотя бы один замер каждую неделю четыре недели подряд', got: null, done: 2, need: 4 },
    { id: 'steps-1', title: 'Норма шагов', note: 'Первый день с нормой шагов', got: '2026-09-27' },
    { id: 'steps-7', title: 'Неделя шагов', note: 'Норма шагов семь дней подряд', got: '2026-10-03' },
    { id: 'steps-20k', title: '20 000 шагов', note: 'За один день', got: null, done: 0, need: 1 },
  ];
  // due — сколько по плану должно было набраться к сегодня, как на сервере:
  // по вчера, целыми (точки целей: пропущено = due − done)
  const monthTarget = Math.max(1, Math.round((g.week * daysInMonth) / 7));
  const daysBefore = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(now.getFullYear(), 0, 1)) / 86400000);
  return {
    today: day(now),
    goal: g,
    rings: [
      { id: 'week', label: 'Неделя', done: thisWeek, target: g.week, due: Math.floor((((now.getDay() + 6) % 7) * g.week) / 7) },
      { id: 'month', label: 'Месяц', done: Math.min(now.getDate() <= 7 ? 2 : 5, daysInMonth), target: monthTarget, due: Math.min(monthTarget, Math.floor(((now.getDate() - 1) * g.week) / 7)) },
      { id: 'year', label: String(now.getFullYear()), done: 61, target: g.week * 52, due: Math.min(g.week * 52, Math.floor((daysBefore * g.week) / 7)) },
    ],
    trainings: { total: 87, last: day(now) },
    streak: broke
      ? { weeks: 0, best: 6, thisWeek, broke: { week: day(lastMonday), done: 0, after: 6 } }
      : { weeks: 5, best: 9, thisWeek, broke: null },
    steps: { goal: g.steps, today: 5300, days: 4, best: 12, frozen: true },
    records: 7,
    awards,
    got: awards.filter((a) => a.got).length,
  };
}

/**
 * Итоги недели и месяца (FT-493): правдоподобные цифры, разные для каждого
 * периода, чтобы в демо стрелки листания что-то меняли. Самое раннее —
 * полгода назад: дальше левая стрелка гаснет.
 */
function mockDay(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function mockPeriod(kind, offset) {
  const now = new Date();
  if (kind === 'week') {
    const from = new Date(now);
    from.setDate(from.getDate() - ((from.getDay() + 6) % 7) - 7 * offset);
    const to = new Date(from);
    to.setDate(to.getDate() + 6);
    return { from: mockDay(from), to: mockDay(to) };
  }
  const from = new Date(now.getFullYear(), now.getMonth() - offset, 1);
  const to = new Date(now.getFullYear(), now.getMonth() - offset + 1, 0);
  return { from: mockDay(from), to: mockDay(to) };
}

function mockMetrics(kind, offset) {
  const k = kind === 'week' ? 1 : 4.3;
  const wave = [3, 2, 3, 1, 2, 3, 2][offset % 7];
  const trainings = Math.round(wave * k);
  return {
    trainings,
    minutes: trainings * (55 + (offset % 3) * 5),
    tonnage: trainings * (3800 + (offset % 4) * 350),
    steps: 7200 + ((offset * 937) % 2600),
  };
}

function mockSummary(params = {}) {
  const kind = params.period === 'month' ? 'month' : 'week';
  const offset = Math.max(0, Math.floor(Number(params.offset) || 0));
  const range = mockPeriod(kind, offset);
  const today = mockDay(new Date());
  const current = range.to >= today;
  const prev = mockPeriod(kind, offset + 1);
  const scale = current ? 0.6 : 1;
  const now = mockMetrics(kind, offset);
  const before = mockMetrics(kind, offset + 1);
  const cut = (m) => ({ ...m, trainings: Math.round(m.trainings * scale), minutes: Math.round(m.minutes * scale), tonnage: Math.round(m.tonnage * scale) });
  const records = offset % 2 === 0
    ? [{ name: 'Жим лёжа', machine: null, before: 60, after: 62.5 }, { name: 'Тяга верхнего блока', machine: 'Блок у окна', before: 50, after: 55 }]
    : offset % 3 === 1 ? [{ name: 'Присед', machine: null, before: 80, after: 85 }] : [];
  return {
    period: kind, offset, ...range, current, until: current ? today : range.to,
    prev: { from: prev.from, to: prev.to },
    now: current ? cut(now) : now,
    before: current ? cut(before) : before,
    records,
    empty: false,
    target: kind === 'week' ? mockGoal.week : Math.round((mockGoal.week * 30) / 7),
    older: offset < (kind === 'week' ? 26 : 6),
    // Мышцы периода (FT-491): подходы основной и синергистом; ноги в демо
    // пропущены, чтобы был виден «пробел»
    muscles: offset % 2 === 0
      ? { chest: { primary: 8, secondary: 0 }, lats: { primary: 8, secondary: 0 }, trapezius: { primary: 4, secondary: 0 },
        triceps: { primary: 0, secondary: 8 }, 'front-deltoids': { primary: 3, secondary: 8 }, biceps: { primary: 0, secondary: 8 },
        'back-deltoids': { primary: 0, secondary: 8 }, abs: { primary: 3, secondary: 0 } }
      : { quadriceps: { primary: 10, secondary: 0 }, glutes: { primary: 10, secondary: 0 }, hamstrings: { primary: 4, secondary: 6 }, calves: { primary: 3, secondary: 5 } },
  };
}

function mockSummaryStories() {
  const today = new Date();
  const week = { ...mockSummary({ period: 'week', offset: 1 }), current: false };
  const stories = [{
    id: 'week-' + week.from, ...week,
    goal: { target: mockGoal.week, done: week.now.trainings, met: week.now.trainings >= mockGoal.week, left: Math.max(0, mockGoal.week - week.now.trainings) },
    streak: 5,
  }];
  // В демо «Итоги месяца» видны всегда — иначе их не показать половину месяца
  const month = mockSummary({ period: 'month', offset: 1 });
  const target = Math.round((mockGoal.week * 30) / 7);
  stories.push({
    id: 'month-' + month.from, ...month,
    goal: { target, done: month.now.trainings, met: month.now.trainings >= target, left: Math.max(0, target - month.now.trainings) },
    streak: 5,
  });
  return { today: mockDay(today), stories };
}

function mockFail(message) {
  const err = new Error(message);
  err.code = 400;
  throw err;
}

function mockNumber(raw, title) {
  const s = String(raw === undefined || raw === null ? '' : raw).replace(',', '.').trim();
  if (!s) mockFail(title + ': не заполнено');

  const n = Number(s);
  if (!Number.isFinite(n) || n <= 0) mockFail(title + ': нужно число больше нуля');
  return n;
}

function mockParseSurvey(params) {
  const L = NUTRITION_OPTIONS.limits;

  const age = Math.round(mockNumber(params.age, 'Возраст'));
  if (age < L.age.min || age > L.age.max) {
    mockFail('Возраст должен быть от ' + L.age.min + ' до ' + L.age.max + ' лет');
  }

  const height = mockNumber(params.height, 'Рост');
  if (height > 1.2 && height < 2.3) {
    mockFail('Рост укажите в сантиметрах, а не в метрах — например 175');
  }
  if (height < L.height.min || height > L.height.max) {
    mockFail('Рост должен быть от ' + L.height.min + ' до ' + L.height.max + ' см');
  }

  const weight = mockNumber(params.weight, 'Вес');
  if (weight < L.weight.min || weight > L.weight.max) {
    mockFail('Вес должен быть от ' + L.weight.min + ' до ' + L.weight.max + ' кг');
  }

  const raw = String(params.sex || '').toLowerCase();
  const sex = raw === 'm' ? 'm' : raw === 'f' ? 'f' : null;
  if (!sex) mockFail('Не выбран пол: формула основного обмена без него не считается');

  const activity = String(params.activity || '');
  const lifestyle = String(params.lifestyle || '');
  if (!NUTRITION_OPTIONS.lifestyles.some((l) => l.value === lifestyle)) mockFail('Не выбран образ жизни');
  const trainings = Number(params.trainings);
  if (!Number.isInteger(trainings) || trainings < 0 || trainings > 14) mockFail('Тренировок в неделю — от 0 до 14');

  const goal = String(params.goal || '');
  if (!GOAL_MATH[goal]) mockFail('Не выбрана цель');

  return {
    age,
    weight: Math.round(weight * 10) / 10,
    height: Math.round(height * 10) / 10,
    sex,
    pace: mockPace(goal, params.pace).id,
    lifestyle,
    trainings,
    activity: NUTRITION_OPTIONS.activity.some((a) => a.value === activity) ? activity : 'light',
    goal,
  };
}

/** Миффлин—Сан Жеор с теми же предохранителями, что в src/150_OpsApi.js */
function mockCompute(s) {
  const base = NUTRITION_OPTIONS.lifestyles.find((l) => l.value === s.lifestyle).factor;
  const factor = Math.min(1.9, Math.round((base + s.trainings * 0.05) * 1000) / 1000);
  const bmr = 10 * s.weight + 6.25 * s.height - 5 * s.age + (s.sex === 'm' ? 5 : -161);
  const tdee = bmr * factor;

  const list = PACE_MATH[s.goal] || PACE_MATH.keep;
  const plans = list.map((pace) => mockPlan(s, pace, bmr, tdee));
  const chosen = mockPace(s.goal, s.pace);
  const picked = plans.find((p) => p.id === chosen.id) || plans[0];

  return {
    bmr: Math.round(bmr),
    tdee: Math.round(tdee),
    pace: picked.id,
    paceLabel: picked.label,
    kcal: picked.kcal,
    protein: picked.protein,
    fat: picked.fat,
    carbs: picked.carbs,
    adjusted: picked.adjusted,
    notes: picked.notes,
    plans,
  };
}

function mockPlan(s, pace, bmr, tdee) {
  const goal = GOAL_MATH[s.goal];
  const notes = [];
  let adjusted = false;

  let target = tdee * pace.factor;

  if (target < bmr) {
    target = bmr;
    adjusted = true;
    notes.push('Норма поднята до уровня основного обмена: ниже него дефицит не назначают.');
  }

  let kcal = Math.round(target / 10) * 10;
  // Белок и жир — от веса при ИМТ 25, если вес выше
  const ref = Math.round(Math.min(s.weight, 25 * (s.height / 100) ** 2) * 10) / 10;
  let protein = Math.round(ref * goal.protein);
  let fat = Math.round(ref * goal.fat);
  let carbs = Math.round((kcal - protein * 4 - fat * 9) / 4);

  if (carbs < 50) {
    protein = Math.min(protein, Math.round(ref * 1.6));
    fat = Math.min(fat, Math.round(ref * 0.8));
    carbs = Math.round((kcal - protein * 4 - fat * 9) / 4);
    adjusted = true;
    notes.push('Белки и жиры снижены до нижней границы (1.6 и 0.8 г/кг): '
      + 'при таком весе и такой цели на углеводы ничего не оставалось.');
  }

  if (carbs < 50) {
    carbs = 50;
    kcal = protein * 4 + fat * 9 + carbs * 4;
    adjusted = true;
    notes.push('Дефицит смягчён: норма поднята до ' + kcal
      + ' ккал, чтобы осталось хотя бы 50 г углеводов.');
  }

  return {
    id: pace.id, label: pace.label, note: pace.note, hint: pace.hint,
    kcal, protein, fat, carbs, adjusted, notes,
  };
}

/**
 * Сколько раз демо-сервер ответит «ещё ждём», прежде чем подтвердит вход.
 * Двух хватает, чтобы увидеть ожидание, и мало, чтобы оно надоело.
 */
const DEMO_POLLS_BEFORE_CONFIRM = 2;

let demoLogin = null;


/* ==========================================================================
 * Сводка тренера: показатели и ряд для графика
 *
 * Выручка по месяцам — с сезоном: летом проседает, к осени растёт. Так на
 * демо видно и зелёные, и красные столбики, а не одну ровную лестницу.
 * ========================================================================== */

const DEMO_REVENUE = [
  ['2025-06', 180000], ['2025-07', 150000], ['2025-08', 165000], ['2025-09', 240000],
  ['2025-10', 262000], ['2025-11', 255000], ['2025-12', 230000], ['2026-01', 210000],
  ['2026-02', 268000], ['2026-03', 301000], ['2026-04', 290000], ['2026-05', 312000],
  ['2026-06', 276000], ['2026-07', 245000], ['2026-08', 340250], ['2026-09', 216850],
];

function demoFinance(months) {
  const revenue = months.reduce((sum, m) => sum + (DEMO_REVENUE.find((r) => r[0] === m) || [0, 0])[1], 0);
  const expenses = 62000 * months.length;
  const trainings = Math.round(revenue / 2437);
  const cash = Math.round(revenue * 0.9);
  const payments = Math.max(1, Math.round(cash / 26000));
  return {
    revenue,
    expenses,
    profit: revenue - expenses,
    cash,
    payments,
    trainings,
    activeClients: 15,
    bank: 281800,
    averageCheck: Math.round(cash / payments),
    perTraining: trainings ? Math.round(revenue / trainings) : null,
    perClient: Math.round(revenue / 15),
    topShare: 58.3,
    bankCover: revenue ? Math.round((281800 / (revenue / months.length)) * 100) / 100 : null,
  };
}

function demoProcess(months) {
  const trainings = demoFinance(months).trainings;
  return {
    // Тот же счёт, что у денег (сервер: оба — workedOver за период)
    activeClients: 15,
    measuredClients: 9 * months.length,
    measuredShare: 39,
    trainings,
    perClient: Math.round((trainings / 15) * 10) / 10,
    withPlan: 18,
    planShare: 78,
    cancels: 5 * months.length,
    cancelsLate: 2 * months.length,
    moves: 4 * months.length,
    cancelShare: 5.3,
    silentClients: 4,
  };
}

/**
 * Клиенты: удержание ниже цели в летние месяцы, осенью — выше. Ушедшие
 * и новые — по два-три человека: столько и бывает у одного тренера.
 */
function demoClients(months) {
  const n = months.length;
  const summer = months.some((m) => ['06', '07', '08'].includes(m.slice(5)));
  const active = 15 + (summer ? -2 : 1);
  const retained = summer ? 11 : 13;
  return {
    active,
    newClients: 2 * n,
    retained,
    lost: summer ? 3 : 1,
    retention: Math.round((retained / 15) * 1000) / 10,
    renewals: 9 * n,
    newPayers: 2 * n,
  };
}

const demoTargets = { averageCheck: 3500, revenueYear: 7000000, retention: 80, measuredShare: 100, cancelShare: 10, referralShare: 50, learningHours: 8 };

/** Откуда пришли новые: половина по рекомендации, часть не отмечена */
function demoMarketing(months) {
  const n = months.length;
  return { newClients: 2 * n, referral: n, gym: 0, club: 0, social: n, site: 0, other: 0, unknown: 0, referralShare: 50 };
}

/** Развитие: часы из журнала и свои тренировки */
let demoLearning = [
  { id: 1, day: thisMonthKey() + '-03', hours: 1.5, note: 'Семинар по биомеханике' },
  { id: 2, day: thisMonthKey() + '-11', hours: 3, note: 'Курс по питанию, модуль 2' },
];
function demoDevelopment(months) {
  const n = months.length;
  const current = months.includes(thisMonthKey());
  const hours = current ? demoLearning.reduce((s, e) => s + e.hours, 0) : 6 * n;
  return { learningHours: Math.round(hours * 10) / 10, learningEntries: current ? demoLearning.length : 2 * n, ownWorkouts: 9 * n };
}

function demoOverview() {
  const month = thisMonthKey();
  const day = new Date().getDate();
  const now = { ...demoFinance([month]), revenue: 216850, expenses: 62000, profit: 154850, trainings: 89, activeClients: 15, cash: 195000, payments: 8, averageCheck: 2546, perTraining: 2436 };
  const before = demoFinance([demoPrevMonth(month)]);
  const process = { ...demoProcess([month]), measuredShare: 60, cancels: 4, cancelsLate: 1, moves: 3, cancelShare: 4.3, silentClients: 2 };
  return {
    month,
    previousMonth: demoPrevMonth(month),
    pace: { day, month: demoPrevMonth(month), trainings: 82, revenue: 199800 },
    finance: { now, before },
    clients: { now: demoClients([month]), before: demoClients([demoPrevMonth(month)]) },
    process: { now: process, before: demoProcess([demoPrevMonth(month)]) },
    marketing: { now: demoMarketing([month]), before: demoMarketing([demoPrevMonth(month)]) },
    development: { now: demoDevelopment([month]), before: demoDevelopment([demoPrevMonth(month)]) },
    year: { year: Number(month.slice(0, 4)), revenue: 2880450, forecast: 3610000, throughMonth: Number(month.slice(5)) },
    targets: demoTargets,
    signals: {
      silent: [
        { row: 6, name: 'Мария Волкова', days: 38, nextAt: null },
        { row: 7, name: 'Игорь Лебедев', days: 31, nextAt: new Date(Date.now() + 3 * 86400000).toISOString() },
      ],
      packages: [
        { row: 4, name: 'Евгений и Екатерина', balance: -4000, left: -1, split: true },
        { row: 30, name: 'Олег', balance: 2500, left: 1 },
        { row: 6, name: 'Мария Волкова', balance: 0, left: 0, payer: 'Игорь Лебедев' },
      ],
      measureDue: [
        { row: 5, name: 'Дмитрий Соколов', days: 79 },
        { row: 30, name: 'Олег', days: null },
      ],
      noPlan: [{ row: 6, name: 'Мария Волкова' }],
    },
  };
}

/**
 * Лента дня на «Клиентах» (этап 3, 19.11.2026): два проведённых, ближайшее
 * через 40 минут, дальше вечер — по часам телефона, только сегодняшние
 */
function demoTrainerDay() {
  const now = Date.now();
  const at = (min) => new Date(Math.round((now + min * 60000) / 300000) * 300000).toISOString();
  const late = new Date(); late.setHours(23, 30, 0, 0);
  const name = (row) => (CLIENTS.find((c) => c.row === row) || {}).name || '';
  const today = (iso) => new Date(iso).toDateString() === new Date(now).toDateString();
  const items = [
    { row: 3, at: at(-300), done: true },
    { row: 5, at: at(-150), done: true },
    { row: 7, at: at(40), done: false, topic: { title: 'Ноги и ягодицы', exercises: [{ muscle: 'Ноги' }, { muscle: 'Ноги' }, { muscle: 'Пресс' }] } },
    { row: 4, at: at(190), done: false, topic: { title: 'Спина и бицепс', exercises: [{ muscle: 'Спина' }, { muscle: 'Спина' }, { muscle: 'Руки' }] } },
    { row: 29, at: late.toISOString(), done: late.getTime() < now, topic: { title: 'Грудь и плечи', exercises: [{ muscle: 'Грудь' }, { muscle: 'Плечи' }] } },
  ].filter((t) => today(t.at)).map((t) => ({ ...t, name: name(t.row) }))
    .sort((a, b) => a.at.localeCompare(b.at));
  const next = items.find((t) => !t.done && Date.parse(t.at) > now);
  return {
    total: items.length,
    done: items.filter((t) => t.done).length,
    next: next ? { name: next.name, at: next.at } : { name: name(3), at: daysAhead(2, '10:00') },
    items,
  };
}

function thisMonthKey() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}

function demoPrevMonth(month) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
}

function demoMetrics(params) {
  const last = DEMO_REVENUE[DEMO_REVENUE.length - 1][0];

  if (params.year) {
    const year = Number(params.year);
    const through = year === Number(last.slice(0, 4)) ? Number(last.slice(5)) : 12;
    const months = (y) => Array.from({ length: through }, (_, i) => y + '-' + String(i + 1).padStart(2, '0'));
    return {
      year,
      previousYear: year - 1,
      throughMonth: through,
      finance: { now: demoFinance(months(year)), before: demoFinance(months(year - 1)) },
      clients: { now: demoClients(months(year)), before: demoClients(months(year - 1)) },
      process: { now: demoProcess(months(year)), before: demoProcess(months(year - 1)) },
      marketing: { now: demoMarketing(months(year)), before: demoMarketing(months(year - 1)) },
      development: { now: demoDevelopment(months(year)), before: demoDevelopment(months(year - 1)) },
    };
  }

  const month = params.month || last;
  const before = params.compare === 'year'
    ? (Number(month.slice(0, 4)) - 1) + month.slice(4)
    : demoPrevMonth(month);

  return {
    month,
    compare: params.compare === 'year' ? 'year' : 'month',
    previousMonth: before,
    finance: { now: demoFinance([month]), before: demoFinance([before]) },
    clients: { now: demoClients([month]), before: demoClients([before]) },
    process: { now: demoProcess([month]), before: demoProcess([before]) },
    marketing: { now: demoMarketing([month]), before: demoMarketing([before]) },
    development: { now: demoDevelopment([month]), before: demoDevelopment([before]) },
  };
}

function demoSeries(params) {
  const by = ['month', 'quarter', 'year'].includes(params.by) ? params.by : 'month';
  const last = DEMO_REVENUE[DEMO_REVENUE.length - 1][0];
  const buckets = new Map();

  DEMO_REVENUE.forEach(([month]) => {
    const [y, m] = month.split('-').map(Number);
    const key = by === 'year' ? String(y) : by === 'quarter' ? y + '-Q' + Math.ceil(m / 3) : month;
    if (!buckets.has(key)) buckets.set(key, { key, y, m, months: [] });
    buckets.get(key).months.push(month);
  });

  return {
    by,
    points: [...buckets.values()].map((b) => ({
      key: b.key,
      label: by === 'year' ? String(b.y)
        : by === 'quarter' ? ['I', 'II', 'III', 'IV'][Math.ceil(b.m / 3) - 1] + ' кв. ' + b.y
          : b.key,
      partial: b.months.includes(last),
      finance: demoFinance(b.months),
      clients: demoClients(b.months),
      process: demoProcess(b.months),
      marketing: demoMarketing(b.months),
      development: demoDevelopment(b.months),
    })),
  };
}


/* ==========================================================================
 * Библиотека тренера: упражнения и шаблоны (демо, в памяти)
 * ========================================================================== */

const DEMO_MUSCLES = ['Грудь', 'Спина', 'Ноги', 'Ягодицы', 'Плечи', 'Руки', 'Предплечье', 'Пресс', 'Всё тело', 'Кардио'];

const DEMO_USES = { 1: 9, 2: 7, 3: 6, 8: 4, 5: 3, 4: 2 };
let demoExercises = [
  ['Жим гантелей лёжа', 'Грудь', 'Гантели', 'Dumbbell_Bench_Press'],
  ['Тяга верхнего блока к груди', 'Спина', 'Блок', 'Wide-Grip_Lat_Pulldown'],
  ['Приседания со штангой', 'Ноги', 'Штанга', 'Barbell_Squat'],
  ['Ягодичный мост со штангой', 'Ягодицы', 'Штанга', 'Barbell_Hip_Thrust'],
  ['Махи гантелями в стороны', 'Плечи', 'Гантели', 'Side_Lateral_Raise'],
  ['Подъём гантелей на бицепс', 'Руки', 'Гантели', 'Dumbbell_Bicep_Curl'],
  ['Планка', 'Пресс', 'Собственный вес', 'Plank'],
  ['Румынская тяга', 'Ноги', 'Штанга', 'Romanian_Deadlift'],
  ['Бёрпи', 'Всё тело', 'Собственный вес', null],
  ['Жим ногами', 'Ноги', 'Тренажёр', null],
].map(([name, muscle, equipment, anim], i) => ({
  id: i + 1, name, muscle, equipment, notes: '', mine: false, common: true,
  media: anim ? { kind: 'animation', url: anim } : null,
  setup: '', setupOk: false, machines: [], alternatives: [],
  // Способ учёта — как отдаёт сервер (trackOf: угадан по названию и
  // оборудованию, auto). Без него фильтр «Нагрузка» в демо давал пустоту
  track: equipment === 'Собственный вес'
    ? { kind: 'bodyweight', machine: '', unilateral: false, perSide: false, auto: true }
    : { kind: 'strength', machine: '', unilateral: false, perSide: equipment === 'Гантели', auto: true },
}));
// «Коротко» (FT-792): у двух слово задано, у остальных — только номер
Object.assign(demoExercises[1], { shortName: 'Тяга к груди' });
Object.assign(demoExercises[4], { shortName: 'Махи в стороны' });
Object.assign(demoExercises[7], { setup: 'Стойки — крюки чуть выше колена.\nОшибка: спина круглится внизу.' });
// «Как настроить тренажёр»: одна проверенная инструкция и один черновик
Object.assign(demoExercises[1], { setupOk: true, setup: 'Валик — плотно прижимает бёдра, стопы стоят на полу.\nСиденье — руки вверх дотягиваются до рукояти, чуть согнуты.\nХват — шире плеч, большой палец сверху.\nОшибка: раскачка корпусом назад.\nОшибка: тянуть за голову.' });
Object.assign(demoExercises[2], { setupOk: true, setup: 'Стойки — крюки на уровне середины груди.\nСтраховочные упоры — чуть ниже нижней точки приседа.\nОшибка: упоры выше нижней точки — штанга на них ляжет.' });

// Тренажёры (FT-478) и замены (FT-479): у приседа — две стойки в разных
// залах, занято — жим ногами
const DEMO_RACK = { uid: 'rack01', name: 'Силовая рама у окна', photo: `${(import.meta.env && import.meta.env.BASE_URL) || '/'}anim/Barbell_Squat/0.jpg`, setup: 'Крюки — переставляются по отметкам на стойках.\nСтраховочные упоры — штыри, вынимаются наружу.',
  // Поля настройки (FT-760): значения у каждого клиента свои
  fields: ['Крюки', 'Упоры'] };
const DEMO_SMITH = { uid: 'smith1', name: 'Стойка у зеркала', photo: '', setup: '' };
Object.assign(demoExercises[2], { machines: [DEMO_RACK, DEMO_SMITH], alternatives: [{ id: 10, name: 'Жим ногами' }] });
// Техника приседа (FT-570): одна строка совпадает с настройкой — в занятии она не повторяется
Object.assign(demoExercises[2], { notes: 'Стойки — крюки на уровне середины груди.\nГриф на верх трапеций, лопатки сведены.\nВниз — таз назад, колени по линии носков; вверх — на выдохе.\nОшибка: колени заваливаются внутрь.' });
const demoMachines = [DEMO_RACK, DEMO_SMITH];
let demoMachineSeq = 0;
// Своя настройка Анны на раме — записал тренер
let demoNotes = { 'm:rack01|приседания со штангой': { text: 'Крюки на 4-й, упоры на 2-й', by: 'trainer', updatedAt: '2026-10-01T10:00:00.000Z' } };

/** Фото тренажёра в демо — data-URL сразу в каталог (library.js, uploadMachinePhoto) */
export function mockMachinePhoto(exerciseId, uid, url) {
  const e = exerciseId ? demoExercises.find((x) => x.id === Number(exerciseId)) : null;
  const m = (e && (e.machines || []).find((x) => x.uid === uid)) || demoMachines.find((x) => x.uid === uid);
  if (m) { m.photos = [...(m.photos || (m.photo ? [m.photo] : [])), url]; m.photo = m.photos[0]; }
}

/** Правка тренажёров и замен общего — своя версия (как на сервере), своё — на месте */
function demoEditable(id) {
  const e = demoExercises.find((x) => x.id === Number(id));
  if (!e) throw new Error('Упражнение не найдено.');
  return e;
}

let demoHidden = new Set();
const demoLibraryShares = new Map();
const demoLibraryTrainers = [
  { id: 21, name: 'Мария' },
  { id: 22, name: 'Андрей' },
  { id: 23, name: 'Кира' },
];
const demoSharedWith = (kind, id) => {
  const selected = demoLibraryShares.get(kind + ':' + id) || new Set();
  return demoLibraryTrainers.filter((trainer) => selected.has(trainer.id)).map(({ id: trainerId, name }) => ({ id: trainerId, name }));
};
// Похожие упражнения объединены (демо): группа больше не показывается
let demoMerged = false;

const demoBlocks = [
  { title: 'Тренировка 1 — верх', exercises: [
    { name: 'Жим гантелей лёжа', sets: '3', reps: '12', weight: '', rpe: '', supersetGroup: '' },
    { name: 'Тяга верхнего блока к груди', sets: '3', reps: '12', weight: '', rpe: '', supersetGroup: '' },
  ] },
  { title: 'Тренировка 2 — низ', exercises: [
    { name: 'Приседания со штангой', sets: '4', reps: '10', weight: '', rpe: '', supersetGroup: '' },
    { name: 'Ягодичный мост со штангой', sets: '4', reps: '12', weight: '', rpe: '', supersetGroup: '' },
  ] },
];

let demoTemplates = [
  { id: 1, kind: 'program', title: 'Похудение, 3 раза в неделю', goal: 'Похудение', level: 'Новичок', description: 'Круговой формат, отдых 60 секунд.', isPublic: false, mine: true, author: 'Константин', blocks: demoBlocks, uses: 0,
    place: 'gym', days: 3, minutes: 45, minutesAuto: false, forClients: true },
  { id: 2, kind: 'program', title: 'Сила: база 5×5', goal: 'Сила', level: 'Средний', description: '', isPublic: true, mine: false, author: 'Мария', blocks: demoBlocks, uses: 4,
    place: 'gym', days: 3, minutes: 60, minutesAuto: false, forClients: false },
  { id: 3, kind: 'workout', title: 'Ноги и ягодицы', goal: 'Тонус', level: '', description: '', isPublic: false, mine: true, author: 'Константин', blocks: [demoBlocks[1]], uses: 0 },
  // «Программы тренера» (FT-497): показаны клиентам, в демо — с ?mockShowcase=1
  // По неделям, вторая тяжелее, с суперсетом — экран программы (этап 2, 17.11.2026)
  { id: 4, kind: 'program', title: 'UL [4]', goal: 'Сила', level: 'Опытный', description: 'Верх и низ по очереди, четыре тренировки в неделю.', isPublic: false, mine: true, author: 'Константин', uses: 0, weekLength: 2,
    blocks: [1, 2].flatMap((week) => demoBlocks.map((b, i) => ({
      ...b, week, ...(week === 2 ? { load: 'heavy' } : {}), ...(i === 1 ? { sourceId: 3 } : {}),
      exercises: b.exercises.map((e) => ({ ...e, weight: week === 2 ? (i ? '50' : '14') : (i ? '40' : '12'), supersetGroup: i === 0 ? 'A' : '' })),
    }))),
    place: 'gym', days: 4, minutes: 25, minutesAuto: true, forClients: true },
  { id: 5, kind: 'program', title: 'Ягодицы с нуля дома', goal: 'Тонус', level: 'Новичок', description: 'Резинка и гантели, по 40 минут.', isPublic: false, mine: true, author: 'Константин', blocks: [{ ...demoBlocks[1], sourceId: 3 }], uses: 0,
    place: 'home', days: 2, minutes: 40, minutesAuto: false, forClients: true },
  // Силовая + кардио отдельными тренировками — старая программа: предложение прицепить (FT-788)
  { id: 6, kind: 'program', title: 'Сила + кардио', goal: 'Похудение', level: 'Средний', description: '', isPublic: false, mine: true, author: 'Константин', uses: 0,
    place: 'gym', days: 3, minutes: 60, minutesAuto: false, forClients: false, weekLength: 1,
    blocks: [
      { title: 'Ноги', week: 1, exercises: [{ name: 'Приседания со штангой', sets: '4', reps: '10', weight: '', rpe: '', supersetGroup: '' }] },
      { title: 'Кардио · дорожка', week: 1, exercises: [{ name: 'Беговая дорожка', sets: '1', reps: '', weight: '', rpe: '', supersetGroup: '', cardio: { machine: 'treadmill', metrics: ['time'], targets: { time: '20', distance: '', kcal: '', pulse: '' }, settings: { speed: '', incline: '', level: '' }, intervals: null } }] },
      { title: 'Спина', week: 1, exercises: [{ name: 'Тяга верхнего блока', sets: '4', reps: '12', weight: '', rpe: '', supersetGroup: '' }] },
      { title: 'Кардио · дорожка', week: 1, exercises: [{ name: 'Беговая дорожка', sets: '1', reps: '', weight: '', rpe: '', supersetGroup: '', cardio: { machine: 'treadmill', metrics: ['time'], targets: { time: '20', distance: '', kcal: '', pulse: '' }, settings: { speed: '', incline: '', level: '' }, intervals: null } }] },
      { title: 'Грудь', week: 1, exercises: [{ name: 'Жим лёжа', sets: '4', reps: '8', weight: '', rpe: '', supersetGroup: '' }] },
    ] },
];
// Заявки клиента из витрины: id шаблона → id пожелания
const demoShowcaseAsked = new Map();

let demoTemplateSeq = 10;
const DEMO_PROGRAM_NOW = () => {
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  return {
    3: { month: '', templateId: '4', title: 'UL [4]', goal: 'Сила', startsOn: day(-8), endsOn: '', week: 2, length: 2 },
    5: { month: '', templateId: '6', title: 'Сила + кардио', goal: 'Похудение', startsOn: day(-24), endsOn: day(4), week: 4, length: 4 },
    7: { month: '', templateId: '', title: '', startsOn: day(-3), endsOn: '', week: 1, length: 0 },
  };
};
const DEMO_TEMPLATE_USERS = {
  1: [{ row: 2, name: 'Анна Ковалёва', endsOn: '', week: 2 }, { row: 3, name: 'Мария Смирнова', endsOn: '', week: 3 }, { row: 4, name: 'Елена Волкова', endsOn: '', week: 2 }],
  4: [{ row: 5, name: 'Дмитрий Орлов', endsOn: '', week: 1 }],
};
let demoExerciseSeq = 100;

function demoTemplateCard(t, withBlocks) {
  const exercises = t.blocks.reduce((s, b) => s + b.exercises.length, 0);
  // Занятий по неделям и кто идёт сейчас (список программ, 17.11.2026)
  const length = Math.max(0, ...t.blocks.map((b) => Number(b.week) || 0));
  const sessions = (bs) => bs.filter((b, i) => i === 0 || !/кардио/i.test(b.title)).length;
  const weekSessions = length
    ? Array.from({ length }, (_, w) => sessions(t.blocks.filter((b) => (Number(b.week) || 1) === w + 1)))
    : [t.blocks.length];
  const card = { ...t, workouts: t.blocks.length, exercises, weekSessions, sharedWith: demoSharedWith('template', t.id), ...(t.mine && t.kind === 'program' ? { clients: DEMO_TEMPLATE_USERS[t.id] || [] } : {}) };
  // Тренировка в списке (25.11.2026): первые упражнения без картинок — значок группы мышц
  if (t.kind === 'workout') card.thumbs = t.blocks.flatMap((b) => b.exercises).slice(0, 4).map((e) => ({ id: 0, name: e.name, shortName: e.name, media: null, muscles: null, machines: [] }));
  if (!withBlocks) delete card.blocks;
  return card;
}

function demoTemplatesList(params) {
  const scope = params.scope === 'public' ? 'public' : 'mine';
  const list = demoTemplates
    .filter((t) => (scope === 'public' ? !t.mine && t.isPublic : t.mine))
    .filter((t) => !params.kind || t.kind === params.kind)
    .map((t) => demoTemplateCard(t, false));
  const of = (fn) => demoTemplates.filter(fn).filter((t) => !params.kind || t.kind === params.kind).length;
  return { scope, templates: list, goals: [...new Set(list.map((t) => t.goal).filter(Boolean))],
    counts: { mine: of((t) => t.mine), public: of((t) => !t.mine && t.isPublic) } };
}

function demoTemplate(id) {
  const t = demoTemplates.find((x) => x.id === Number(id));
  if (!t) throw Object.assign(new Error('Шаблон не найден.'), { code: 404 });
  return t;
}

function demoTemplateSave(params) {
  const fields = {
    kind: params.kind || 'program',
    title: params.title || 'Без названия',
    goal: params.goal || '',
    level: params.level || '',
    description: params.description || '',
    isPublic: !!params.isPublic,
    blocks: params.blocks || [],
    // Карточка программы (FT-497); минуты без цифры — «посчитаны» грубо
    place: params.place || '',
    days: Number(params.days) || null,
    minutes: Number(params.minutes) || 15 * Math.max(1, (params.blocks || [])[0]?.exercises?.length || 1) + 5,
    minutesAuto: !Number(params.minutes),
    forClients: (params.kind || 'program') === 'program' && !!params.forClients,
  };
  if (params.id) {
    const t = demoTemplate(params.id);
    Object.assign(t, fields);
    return demoTemplateCard(t, true);
  }
  const t = { id: ++demoTemplateSeq, mine: true, author: 'Константин', uses: 0, ...fields };
  demoTemplates = [t, ...demoTemplates];
  return demoTemplateCard(t, true);
}

/** «Программы тренера» в демо (FT-497) — как showcase-handlers.js на сервере */
const demoShowcased = () => demoTemplates.filter((t) => t.mine && t.kind === 'program' && t.forClients);
function demoShowcaseCard(t) {
  const asked = mockWishes.some((w) => w.templateId === t.id && w.status !== 'done');
  return { id: t.id, title: t.title, goal: t.goal, description: t.description, level: t.level, place: t.place || '', days: t.days || null,
    minutes: t.minutes || null, minutesAuto: !!t.minutesAuto, workouts: t.blocks.length, repeats: false, requested: asked };
}
function demoShowcaseProgram(id) {
  const t = demoShowcased().find((x) => x.id === Number(id));
  if (!t) mockFail('Программа не найдена. Возможно, тренер её убрал.');
  return t;
}

// Пауза в тренировках (заморозка, src/pause/) — в демо до перезагрузки
let demoPause = null;
// ?mockPause=active|open|requested — сразу с паузой (снимки экранов)
function initDemoPause() {
  const kind = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('mockPause') : null;
  const d = (n) => new Date(Date.now() + 3 * 3600000 + n * 86400000).toISOString().slice(0, 10);
  if (kind === 'active') return { status: 'active', kind: 'short', reason: 'vacation', from: d(-5), to: d(8), by: 'client' };
  if (kind === 'open') return { status: 'active', kind: 'long', reason: 'ill', from: d(-41), to: null, by: 'trainer' };
  if (kind === 'requested') return { status: 'requested', kind: 'short', reason: 'trip', from: d(1), to: d(14), by: 'client' };
  return null;
}
demoPause = initDemoPause();
const mskDay = (n = 0) => new Date(Date.now() + 3 * 3600000 + n * 86400000).toISOString().slice(0, 10);
const spanOf = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1;
function pauseView(p, withReason = true) {
  if (!p) return null;
  const today = mskDay();
  const state = p.status === 'requested' ? 'requested' : p.from > today ? 'upcoming' : 'active';
  return {
    id: 1, state, kind: p.kind, ...(withReason ? { reason: p.reason } : {}), from: p.from, to: p.to, approx: p.approx || null,
    requestedBy: p.by, extendOnline: false,
    daysLeft: state === 'active' && p.to ? spanOf(today, p.to) : null,
    dayNo: state === 'active' ? spanOf(p.from, today) : null, createdAt: new Date().toISOString(),
  };
}

const MOCK = {
  'pause.get': () => ({ pause: pauseView(demoPause) }),
  'pause.preview': () => ({ events: [{ id: 'demo-1', at: daysAhead(2, '10:00'), late: false }] }),
  'pause.request': (p) => {
    demoPause = p.long
      ? { status: 'requested', kind: 'long', reason: p.reason, from: mskDay(), to: null, approx: p.approx || 'unknown', by: 'client' }
      : { status: 'requested', kind: 'short', reason: p.reason, from: p.from, to: p.to, by: 'client' };
    return { pause: pauseView(demoPause) };
  },
  'pause.withdraw': () => { demoPause = null; return { pause: null }; },
  'pause.decline': () => { demoPause = null; return { pause: null }; },
  'pause.unfreeze': () => { demoPause = null; return { pause: null }; },
  'pause.confirm': (p) => {
    demoPause = { ...(demoPause || { kind: 'short', by: 'trainer' }), status: 'active', reason: p.reason !== undefined ? p.reason : demoPause?.reason || null, from: p.from || mskDay(), to: p.to || null };
    return { pause: pauseView(demoPause), cancelled: 1, charged: 0 };
  },
  // Пакет: те же обработчики, только за один «поход на сервер». Нужен
  // здесь, чтобы демо-режим повторял боевой путь загрузки, а не шёл
  // мимо него по запасной ветке.
  'batch': (params) => {
    const list = typeof params.requests === 'string'
      ? JSON.parse(params.requests)
      : (params.requests || []);

    return {
      results: list.map((req) => {
        const handler = MOCK[req.action];
        if (!handler) {
          return { action: req.action, ok: false, code: 404, error: 'Нет демо-данных для ' + req.action };
        }
        return {
          action: req.action,
          ok: true,
          data: handler({ ...(req.params || {}), __role: params.__role }),
        };
      }),
    };
  },

  /* ---------- Вход ---------- */

  'auth.request': (params) => {
    demoLogin = { code: 'D3M0FT', polls: 0, device: params.device || '' };

    return {
      code: demoLogin.code,
      link: 'https://t.me/demo_fit_bot?start=login_' + demoLogin.code,
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      ttlSec: 15 * 60,
    };
  },

  'auth.poll': (params) => {
    // Кода нет вовсе — ровно то, что ответил бы сервер после перезапуска
    // с сохранённым, но уже забытым им кодом
    if (!demoLogin || demoLogin.code !== String(params.code || '').toUpperCase()) {
      return { status: 'unknown', message: 'Код не найден, запросите вход заново.' };
    }

    demoLogin.polls += 1;
    if (demoLogin.polls <= DEMO_POLLS_BEFORE_CONFIRM) return { status: 'pending' };

    demoLogin = null;

    return {
      status: 'confirmed',
      token: 'demo-token',
      chatId: '11111',
      expiresAt: new Date(Date.now() + 90 * 86400 * 1000).toISOString(),
    };
  },

  'auth.transfer.create': () => ({
    ticket: 'demo-transfer-ticket',
    expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    ttlSec: 300,
  }),

  'auth.transfer.consume': () => ({
    token: 'demo-token',
    chatId: '11111',
    expiresAt: new Date(Date.now() + 90 * 86400 * 1000).toISOString(),
  }),

  'auth.install.create': () => ({
    ticket: 'demo-install-ticket',
    expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
    ttlSec: 900,
  }),

  'auth.logout': () => ({ ok: true, revoked: 1 }),

  'scooter.board': () => ({ profile: { enabled: false }, entries: [] }),
  // Прогресс игр в аккаунте (FT-700): в демо — в памяти страницы
  'games.progress': () => ({ enabled: mockGameProgress.enabled, version: '2026-10-22', states: mockGameProgress.enabled ? mockGameProgress.states : {} }),
  'games.progress.enable': (p) => { if (p.accept !== true) throw new Error('Нужно отдельное согласие на сохранение игр.'); mockGameProgress.enabled = true; return { enabled: true, version: '2026-10-22', states: mockGameProgress.states }; },
  'games.progress.save': (p) => { if (!mockGameProgress.enabled) throw new Error('Сохранение игр в аккаунте выключено.'); mockGameProgress.states[p.game] = { state: p.state, savedAt: p.savedAt }; return { saved: true, savedAt: p.savedAt }; },
  'games.progress.disable': () => { mockGameProgress.enabled = false; mockGameProgress.states = {}; return { enabled: false, version: '2026-10-22', states: {} }; },
  // ?mockRole=candidate — кандидат в тренеры на отборе (FT-548, CandidateApp.jsx)
  'me': (params) => (params.__role === 'candidate' ? {
    role: 'candidate', candidate: true, name: 'Мария Ковалёва', email: 'maria@fittrack.demo', chatId: '', identityType: 'email', accountId: '',
  } : {
    role: params.__role === 'trainer' ? 'trainer' : 'client',
    name: params.__role === 'trainer' ? 'Константин' : 'Анна Морозова',
    chatId: '11111',
    accountId: params.__role === 'trainer' ? 'demo-trainer' : 'demo-client',
    tgName: 'Demo',
    tgUsername: 'demo',
    photoUrl: '',
    plankGameEnabled: params.__role !== 'trainer' && new URLSearchParams(window.location.search).get('mockPlank') !== '0',
    // ?mockDay=1 — «Мой день» с кольцами вместо «Сегодня» (FT-738)
    dayReview: params.__role !== 'trainer' && new URLSearchParams(window.location.search).get('mockDay') === '1',
    hasPersonalSheet: true,
    // ?mockUnlinked=1 — клиент, зарегистрировавшийся сам, без тренера
    unlinked: new URLSearchParams(window.location.search).get('mockUnlinked') === '1',
    // ?mockConsent=1 — согласие по новым правилам ещё не подтверждено
    consentNeeded: params.__role !== 'trainer' && new URLSearchParams(window.location.search).get('mockConsent') === '1',
    // ?mockCoach=1 — тренер со своими клиентами, не владелец сервиса
    owner: new URLSearchParams(window.location.search).get('mockCoach') !== '1',
  }),
  // Кандидат: ?mockStage=test — сразу тест; иначе анкета
  'candidate.get': () => mockCandidate(),
  'candidate.anketa.save': (p) => { mockCandidateState = { ...mockCandidateState, profile: { ...mockCandidateState.profile, ...p.profile }, private: { ...mockCandidateState.private, ...p.private } }; return mockCandidate(); },
  'candidate.anketa.submit': (p) => { mockCandidateState = { ...mockCandidateState, profile: { ...mockCandidateState.profile, ...p.profile }, private: { ...mockCandidateState.private, ...p.private }, stage: 'anketa_sent' }; return mockCandidate(); },
  'candidate.test.submit': () => { mockCandidateState = { ...mockCandidateState, stage: 'test_sent' }; return mockCandidate(); },
  'consent.accept': () => ({ version: '2026-09-26', givenAt: new Date().toISOString() }),
  // Вход тренера и заявка на кабинет: новый адрес — имя и согласия, потом
  // «ждёт одобрения»; адрес owner@… — сразу кабинет
  'auth.trainer.request': () => ({ sent: true, ttlMin: 15 }),
  'auth.trainer.confirm': (p) => (String(p.email || '').startsWith('owner@')
    ? (setDemoLoginRole('trainer'), { token: 'demo-session', email: p.email })
    : p.name ? { pending: true, email: p.email } : { needName: true, email: p.email }),
  // Тренеры сервиса — экран владельца (Trainers.jsx)
  'owner.trainers': () => ({ trainers: mockTrainers }),
  'owner.trainer.decide': (p) => {
    const next = { approve: 'active', reject: 'rejected', block: 'blocked', unblock: 'active' }[p.decision];
    mockTrainers = mockTrainers.map((t) => (t.id === p.id ? { ...t, status: next } : t));
    return { trainers: mockTrainers };
  },
  'owner.games': () => ({ clients: mockGameClients }),
  'owner.games.set': (p) => {
    mockGameClients = mockGameClients.map((c) => (c.row === p.row ? { ...c, games: !!p.on } : c));
    return { clients: mockGameClients };
  },
  'owner.trainer.get': (p) => mockOwnerTrainer(p.id),
  'owner.trainer.advance': (p) => {
    const next = { anketa_sent: 'test', test_sent: 'call' };
    mockTrainers = mockTrainers.map((t) => (t.id === p.id && next[t.stage] ? { ...t, stage: next[t.stage] } : t));
    return mockOwnerTrainer(p.id);
  },
  'owner.trainer.note': (p) => {
    mockApplications[p.id] = { ...(mockApplications[p.id] || {}), ownerNote: String(p.note || '') };
    return mockOwnerTrainer(p.id);
  },
  'owner.trainer.test': () => ({ test: mockTest, defaults: mockTest }),
  'owner.trainer.test.save': (p) => { mockTest = p.test; return { test: mockTest, defaults: mockTest }; },
  'owner.profile.review': (p) => {
    const cur = mockProfiles[p.id];
    mockProfiles[p.id] = p.decision === 'publish'
      ? { ...cur, published: cur.draft, review: 'none', docsChecked: !!p.docsChecked }
      : { ...cur, review: 'rejected', reviewNote: String(p.note || '') };
    mockTrainers = mockTrainers.map((t) => (t.id === p.id ? { ...t, profileReview: mockProfiles[p.id].review, profilePublished: !!mockProfiles[p.id].published } : t));
    return mockOwnerTrainer(p.id);
  },
  'owner.profile.hide': (p) => {
    mockProfiles[p.id] = { ...mockProfiles[p.id], hidden: p.hide !== false, hiddenReason: p.hide !== false ? String(p.reason || '') : '' };
    return mockOwnerTrainer(p.id);
  },
  'owner.reports': () => ({ reports: mockReports.filter((r) => r.status === 'open') }),
  'owner.report.resolve': (p) => {
    mockReports = mockReports.map((r) => (r.id === p.id ? { ...r, status: p.decision === 'uphold' ? 'upheld' : 'dismissed', resolvedAt: new Date().toISOString() } : r));
    return { reports: mockReports.filter((r) => r.status === 'open') };
  },
  'trainer.profile.get': () => mockProfileState(1),
  'trainer.profile.save': (p) => { mockProfiles[1] = { ...mockProfiles[1], draft: { ...mockProfiles[1].draft, ...p.profile } }; return mockProfileState(1); },
  'trainer.profile.submit': (p) => {
    if (p.consent !== true) throw new Error('Отметьте согласие на публикацию профиля.');
    mockProfiles[1] = { ...mockProfiles[1], draft: { ...mockProfiles[1].draft, ...(p.profile || {}) }, review: 'pending', reviewNote: '' };
    return mockProfileState(1);
  },
  'trainer.profile.withdraw': () => { mockProfiles[1] = { ...mockProfiles[1], published: null, review: 'none' }; return mockProfileState(1); },
  'trainer.profile.view': (p) => {
    const prof = mockProfiles[p.trainerId];
    if (!prof || !prof.published || prof.hidden) throw new Error('Профиль тренера не найден.');
    return { profile: { trainerId: Number(p.trainerId), ...prof.published, docsChecked: prof.docsChecked }, ...MOCK_DICTS };
  },
  'trainer.profile.report': () => ({ reported: true }),
  'owner.stats': () => mockStats(),
  'owner.export.sections': () => ({ sections: [
    { key: 'exercises', title: 'Упражнения', hint: 'общая база и упражнения тренеров', rows: demoExercises.length, filters: [{ value: 'all', label: 'Все', count: demoExercises.length }, { value: 'active', label: 'Активные', count: demoExercises.length }, { value: 'hidden', label: 'Убранные', count: 0 }, { value: 'mine', label: 'Свои', count: 0 }] },
    { key: 'foods', title: 'Продукты и блюда', hint: 'справочник продуктов', rows: 0 },
    { key: 'usage', title: 'Где используются упражнения', hint: 'только числа, без клиентов', rows: demoExercises.length } ] }),
  'owner.export': (p) => ({ app: 'Fit Track', exportedAt: new Date().toISOString(), sections: Object.fromEntries((p.sections || []).map((k) => [k,
    k === 'exercises' ? { exercises: demoExercises }
      : k === 'usage' ? { totals: { completed_workouts: 0, plan_rows: 0, templates: 0 }, exercises: demoExercises.map((e) => ({ id: e.id, name: e.name, sessions: 0, sets: 0, clients: 0 })), unlinked: [] }
      : { foods: [] }])) }),
  // Истории из панели (FT-615): в демо — в памяти страницы, null — вшитые
  'app.stories': () => ({ topics: mockStories.topics, at: mockStories.at }),
  'owner.stories': () => mockStoriesState(),
  'owner.stories.save': (p) => {
    if (!Array.isArray(p.topics) || !p.topics.length) throw new Error('Нужна хотя бы одна тема.');
    p.topics.forEach((t) => (t.frames || []).forEach((f) => { if (!String(f.heading || '').trim()) throw new Error(`«${t.label}»: заголовок кадра не заполнен.`); }));
    mockStories.topics = JSON.parse(JSON.stringify(p.topics));
    mockStories.at = new Date().toISOString();
    mockStories.history.unshift({ at: mockStories.at, text: 'Сохранены · owner@fittrack.demo' });
    return mockStoriesState();
  },
  'owner.stories.reset': () => {
    mockStories.topics = null;
    mockStories.at = null;
    mockStories.history.unshift({ at: new Date().toISOString(), text: 'Возвращены встроенные · owner@fittrack.demo' });
    return mockStoriesState();
  },
  // Демо-тренер — владелец: закрытые тоже, для примерки (как на сервере)
  'app.themes': () => {
    const doc = mockThemeDoc();
    return { themes: doc.themes.map(({ closed, at, by, ...t }) => (closed ? { ...t, closed: true } : t)), closed: doc.closed, trial: true };
  },
  'owner.themes': () => mockThemesState(),
  'owner.themes.upload': (p) => {
    const t = p.theme || {};
    if (t.format !== 'fittrack-theme' || !t.id) throw new Error('Это не файл темы Fit Track.');
    const doc = mockThemeDoc();
    const row = { ...t, closed: true, at: new Date().toISOString(), by: 'owner@fittrack.demo' };
    const i = doc.themes.findIndex((x) => x.id === t.id);
    if (i >= 0) doc.themes[i] = row; else doc.themes.push(row);
    mockThemeLog(`${i >= 0 ? 'Обновлена' : 'Загружена'} «${t.name}» (${t.id})`);
    return mockThemesState();
  },
  'owner.themes.close': (p) => {
    const doc = mockThemeDoc();
    const own = doc.themes.find((t) => t.id === p.id);
    const closed = p.closed !== false;
    if (own) own.closed = closed;
    else doc.closed = closed ? [...new Set([...doc.closed, p.id])] : doc.closed.filter((x) => x !== p.id);
    mockThemeLog(`${closed ? 'Закрыта' : 'Открыта'} ${own ? `«${own.name}»` : p.id}`);
    return mockThemesState();
  },
  'owner.themes.remove': (p) => {
    const doc = mockThemeDoc();
    const own = doc.themes.find((t) => t.id === p.id);
    if (!own) throw new Error('Такой загруженной темы нет.');
    doc.themes = doc.themes.filter((t) => t !== own);
    mockThemeLog(`Удалена «${own.name}» (${own.id})`);
    return mockThemesState();
  },
  // Стикерпак (16.11.2026): как на сервере, без записи на сервер; демо-проверка проще серверной
  'app.stickers': () => ({ stickers: mockStickers.list, hidden: mockStickers.hidden }),
  'owner.stickers': () => mockStickersState(),
  'owner.stickers.upload': (p) => {
    const f = p.file || {};
    if (f.format !== 'fittrack-stickers' || !Array.isArray(f.stickers) || !f.stickers.length) throw new Error('Это не файл стикеров (format: fittrack-stickers).');
    const added = []; const restored = []; const skipped = []; const preview = [];
    for (const s of f.stickers) {
      if (!s || !/^[a-z][A-Za-z0-9]{1,31}$/.test(String(s.id)) || typeof s.svg !== 'string' || /<\/?(script|image|foreignObject|use|a)\b|\son\w+=|href|url\(|javascript:/i.test(s.svg + (s.css || ''))) throw new Error(`Стикер ${s && s.id}: не прошёл проверку.`);
      const one = { id: s.id, name: String(s.name || s.id), group: s.group || 'machine', kw: String(s.kw || ''), re: String(s.re || ''), svg: s.svg, css: String(s.css || ''), pack: String(f.name || '') };
      preview.push(one);
      if (mockStickers.hidden.includes(s.id)) restored.push(s.id);
      else if (BUILTIN_IDS.has(s.id) || mockStickers.list.some((x) => x.id === s.id)) skipped.push({ id: s.id, name: one.name });
      else added.push(one);
    }
    if (p.dryRun) return { added: added.map((s) => s.id), restored, skipped, preview, name: String(f.name || '') };
    mockStickers.list.push(...added);
    mockStickers.hidden = mockStickers.hidden.filter((id) => !restored.includes(id));
    return { added: added.map((s) => s.id), restored, skipped, ...mockStickersState() };
  },
  'owner.stickers.remove': (p) => {
    const ids = (p.ids || []).map(String);
    for (const id of ids) if (BUILTIN_IDS.has(id) && !mockStickers.hidden.includes(id)) mockStickers.hidden.push(id);
    mockStickers.list = mockStickers.list.filter((s) => !ids.includes(s.id));
    return mockStickersState();
  },
  'app.gamepacks': () => ({ packs: mockPackDoc().map(({ at, by, closed, ...p }) => (closed ? { ...p, closed: true } : p)), trial: true }),
  // Загрузка каталога таблицей (AdminImport.jsx): в демо — без записи
  'owner.catalog.imports': () => ({ imports: [] }),
  'owner.catalog.import': (p) => {
    const results = [];
    const totals = {};
    for (const sheet of ['exercises', 'machines']) {
      const rows = p[sheet] || [];
      rows.forEach((r) => results.push({ sheet, line: r.line, name: r.name || '', action: r.id || r.uid ? 'update' : 'create', fields: r.id || r.uid ? ['техника'] : [] }));
      const n = (a) => results.filter((r) => r.sheet === sheet && r.action === a).length;
      totals[sheet] = { rows: rows.length, create: n('create'), update: n('update'), same: 0, errors: 0 };
    }
    return { applied: !!p.apply, id: p.apply ? 1 : null, totals, results };
  },
  'owner.catalog.import.undo': () => ({ restored: 0, kept: 0, imports: [] }),
  'owner.gamepacks': () => mockPacksState(),
  'owner.gamepacks.upload': (p) => {
    const { summary, preview, ...pack } = p.pack || {};
    if (pack.format !== 'fittrack-game' || !pack.id) throw new Error('Это не файл набора для игр Fit Track.');
    const list = mockPackDoc();
    const row = { ...pack, closed: true, at: new Date().toISOString(), by: 'owner@fittrack.demo' };
    const i = list.findIndex((x) => x.id === pack.id);
    if (i >= 0) list[i] = row; else list.push(row);
    mockPackLog(`${i >= 0 ? 'Обновлён' : 'Загружен'} «${pack.name}»`);
    return mockPacksState();
  },
  'owner.gamepacks.close': (p) => {
    const pack = mockPackDoc().find((x) => x.id === p.id);
    if (!pack) throw new Error('Такого набора нет.');
    pack.closed = p.closed !== false;
    mockPackLog(`${pack.closed ? 'Закрыт' : 'Открыт для всех'} «${pack.name}»`);
    return mockPacksState();
  },
  'owner.gamepacks.remove': (p) => {
    const list = mockPackDoc();
    const pack = list.find((x) => x.id === p.id);
    if (!pack) throw new Error('Такого набора нет.');
    mockPacks.list = list.filter((x) => x !== pack);
    mockPackLog(`Удалён «${pack.name}»`);
    return mockPacksState();
  },
  'owner.versions': () => mockVersions,
  'owner.versions.save': (p) => {
    const at = new Date().toISOString();
    mockVersions.appStore = { ...p.appStore, source: 'manual', at };
    mockVersions.testflight = { ...p.testflight, source: 'manual', at, visible: true };
    mockVersions.history.unshift({ at, text: `App Store ${p.appStore.version} (${p.appStore.build}), TestFlight ${p.testflight.version} (${p.testflight.build}) · owner@fittrack.demo` });
    return { ...mockVersions };
  },
  'owner.versions.check': () => {
    mockVersions.lookup = { ok: true, version: mockVersions.appStore.version, at: new Date().toISOString() };
    return { ...mockVersions };
  },
  'owner.flags': () => mockFlagState(),
  'owner.flag.set': (p) => {
    const f = mockFlags[p.key];
    if (!f) throw new Error('Такой флаг из панели не переключается.');
    const label = (v) => (v ? 'вкл' : 'выкл');
    const before = f.value;
    if (p.reset) { f.value = f.envValue; delete f.setAt; } else { f.value = !!p.value; f.setAt = new Date().toISOString(); }
    const how = p.reset ? `как в .env (${label(f.value)})` : label(f.value);
    mockFlagHistory.unshift({ at: new Date().toISOString(), text: `${FLAG_TEXT[p.key].env}: ${label(before)} → ${how} · owner@fittrack.demo` });
    return mockFlagState();
  },
  'owner.tariffs': () => mockTariffs(),
  'owner.tariffs.save': (p) => {
    const s = p.settings || {};
    const ints = Object.entries(s).filter(([k, v]) => k !== 'tiers' && Number.isInteger(v));
    mockTariffSettings = {
      ...mockTariffSettings,
      ...Object.fromEntries(ints),
      tiers: mockTariffSettings.tiers.map((t) => {
        const x = (s.tiers || []).find((y) => y.key === t.key) || {};
        return { ...t, upTo: Number.isInteger(x.upTo) ? x.upTo : t.upTo, price: Number.isInteger(x.price) ? x.price : t.price };
      }),
    };
    return mockTariffs();
  },
  'owner.trainer.tariff': (p) => {
    const tiers = mockTariffSettings.tiers;
    const i = tiers.findIndex((t) => t.key === p.tier);
    const last = i === tiers.length - 1;
    mockTrainers = mockTrainers.map((t) => (t.id === p.trainerId ? {
      ...t, tier: p.tier, tierTitle: tiers[i].title, paidUntil: p.until || null,
      clientLimit: last ? null : tiers[i].upTo,
      overLimit: !last && t.activeClients > tiers[i].upTo,
    } : t));
    return mockTariffs();
  },
  'owner.client.plus': (p) => ({ publicId: p.publicId, name: 'Анна Морозова', plus: !p.revoke, source: 'owner', until: p.until || null }),
  // Аккаунт без тренера и привязка (lib/accounts.js на сервере)
  // Почта тренера (owner@…) в клиентской форме — как сервер: 409 (FT-574);
  // back@… — вернувшийся клиент: кабинет сразу, без имени
  'auth.client.request': (p) => {
    if (String(p.email || '').startsWith('owner@')) throw Object.assign(new Error('Это почта тренера — войдите на странице для тренеров: app.fitness100.ru/trainer.'), { code: 409 });
    return { sent: true, ttlMin: 15 };
  },
  'auth.client.confirm': (p) => {
    // 000000 — неверный код: красный круг и крестик в сцене OtpStage
    if (String(p.code) === '000000') throw Object.assign(new Error('Код не подошёл.'), { code: 400 });
    // Анкета подбора (FT-552) в демо — с ?mockOnboarding=1; регистрация — её первые шаги
    if (!p.name && !String(p.email || '').startsWith('back@')) return { needName: true, questionnaire: new URLSearchParams(window.location.search).get('mockOnboarding') === '1' };
    setDemoLoginRole('client');
    return { token: 'demo-session', created: !!p.name };
  },
  'auth.trainer.link.inspect': () => ({ trainerName: 'Константин Соколов' }),
  // Вход по телефону (FT-489): звонок «проходит» на третьем опросе, код
  // из СМС в демо — 123456; ?mockPhone=0 — способа нет, как без ключа SMS.ru.
  // Регистрация «как в Робокассе» (FT-769) — с ?mockSignup=1 (на сервере —
  // когда одобрено имя отправителя СМС). Номер на …00 — уже есть кабинет;
  // почта anna@… — «Нашли ваш кабинет»; код письма — 123456
  'auth.phone.options': () => {
    const q = new URLSearchParams(window.location.search);
    if (q.get('mockPhone') === '0') return { call: false, sms: false };
    // ?mockTg=1 — код в Telegram (Telegram Gateway, 27.10.2026)
    return { call: true, sms: q.get('mockSignup') === '1', tg: q.get('mockTg') === '1' };
  },
  'auth.phone.request': (p) => mockPhoneRequest(p),
  'auth.phone.confirm': (p) => {
    const r = mockPhoneConfirm(p);
    if (r.waiting) return r;
    if (mockPhoneCheck.phone.endsWith('00')) { setDemoLoginRole('client'); return { token: 'demo-session', created: false }; }
    if (p.attach) { setDemoLoginRole('client'); return { token: 'demo-session', created: false, attached: true }; }
    if (!p.name) return { needName: true, questionnaire: new URLSearchParams(window.location.search).get('mockOnboarding') === '1' };
    setDemoLoginRole('client');
    return { token: 'demo-session', created: true, ...(p.trainer ? { trainer: 'Константин Соколов' } : {}) };
  },
  'auth.phone.email.request': (p) => {
    if (String(p.email || '').startsWith('owner@')) throw Object.assign(new Error('Это почта тренера — войдите на странице для тренеров: app.fitness100.ru/trainer.'), { code: 409 });
    return { sent: true, ttlMin: 15 };
  },
  'auth.phone.email.confirm': (p) => {
    if (String(p.code) !== '123456') throw Object.assign(new Error('Код не подошёл.'), { code: 400 });
    const email = String(p.email || '').trim().toLowerCase();
    return { email, found: email.startsWith('anna@') ? { name: 'Анна Ковалёва', trainerName: 'Константин Соколов', hasPhone: false } : null };
  },
  'account.phone.get': () => ({ phone: mockPhoneLogin, options: { call: true, sms: true } }),
  'account.phone.request': (p) => mockPhoneRequest(p),
  'account.phone.confirm': (p) => {
    const r = mockPhoneConfirm(p);
    if (r.waiting) return r;
    mockPhoneLogin = '+7 ' + mockPhoneCheck.phone.slice(1, 4) + ' ' + mockPhoneCheck.phone.slice(4, 7) + '-' + mockPhoneCheck.phone.slice(7, 9) + '-' + mockPhoneCheck.phone.slice(9);
    return { phone: mockPhoneLogin };
  },
  'account.phone.remove': () => { mockPhoneLogin = ''; return { phone: '' }; },
  // Пожелания к программе (FT-498): одно уже есть, тренер его прочитал
  'wish.list': () => ({ wishes: mockWishes.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)) }),
  'wish.create': (p) => {
    const text = String(p.text || '').trim();
    if (text.length < 3) mockFail('Напишите пожелание — хотя бы несколько слов.');
    const wish = { id: Date.now(), text, status: 'new', createdAt: new Date().toISOString(), reply: '', repliedAt: null };
    mockWishes.push(wish);
    return wish;
  },
  'wish.delete': (p) => { mockWishes = mockWishes.filter((w) => w.id !== Number(p.id)); return { deleted: true }; },
  'wish.answer': (p) => {
    const w = mockWishes.find((x) => x.id === Number(p.id));
    if (!w) mockFail('Пожелание не найдено.');
    if (p.reply !== undefined) { w.reply = String(p.reply).trim(); w.repliedAt = new Date().toISOString(); }
    w.status = p.done === true ? 'done' : p.done === false ? 'read' : (w.status === 'new' ? 'read' : w.status);
    return w;
  },
  // «Программы тренера» (FT-497): в демо — только с ?mockShowcase=1, чтобы
  // прежние снимки и проверки «Тренировок» не менялись
  'showcase.list': () => (new URLSearchParams(window.location.search).get('mockShowcase') === '1'
    ? { available: true, trainer: 'Константин', programs: demoShowcased().map(demoShowcaseCard) }
    : { available: false, programs: [] }),
  'showcase.get': (p) => {
    const t = demoShowcaseProgram(p.id);
    return { ...demoShowcaseCard(t), sessions: t.blocks.map((b) => ({ title: b.title, exercises: b.exercises.map((e) => ({
      name: e.name, volume: [e.sets, e.reps].filter(Boolean).join(' × '), superset: !!e.supersetGroup,
    })) })) };
  },
  'showcase.request': (p) => {
    const t = demoShowcaseProgram(p.id);
    if (mockWishes.some((w) => w.templateId === t.id && w.status !== 'done')) return { requested: true, already: true };
    mockWishes.push({ id: Date.now(), text: `Хочу программу «${t.title}»`, status: 'new', templateId: t.id, createdAt: new Date().toISOString(), reply: '', repliedAt: null });
    return { requested: true, already: false };
  },
  // Копия своих данных (FT-496): в демо — заглушка вместо файла с сервера
  'account.export': () => ({ url: 'data:text/html;charset=utf-8,' + encodeURIComponent('<!doctype html><meta charset="utf-8"><h1>Мои данные в Fit Track</h1><p>Демо: здесь будет выгрузка.</p>'), expiresAt: new Date(Date.now() + 600000).toISOString() }),
  'account.get': () => (new URLSearchParams(window.location.search).get('mockUnlinked') === '1'
    ? { publicId: 'FT-7K2QM4', trainer: null, requests: [{ id: 1, trainerName: 'Константин Соколов', createdAt: daysAgo(0) }] }
    : { publicId: 'FT-A3B9CD', trainer: { name: 'Константин Соколов', profileId: 1 }, requests: [] }),
  'account.link.answer': (p) => ({ linked: !!p.accept }),
  'account.link.join': () => ({ linked: true, trainerName: 'Константин Соколов' }),
  'trainer.link.byid': (p) => {
    if (!/^FT-?[A-Z0-9]{6}$/i.test(String(p.publicId || '').trim())) throw new Error('ID выглядит как FT-XXXXXX — проверьте, что вписано.');
    return { sent: true, publicId: String(p.publicId).toUpperCase() };
  },
  'trainer.link.url': () => ({ token: 'Vx3kP9qLm2Rt8YwZ4nB7cJ5h', pending: [{ publicId: 'FT-7K2QM4', createdAt: daysAgo(0) }] }),

  'client.overview': (params = {}) => onlineOverview(params, {
    unlinked: new URLSearchParams(window.location.search).get('mockUnlinked') === '1',
    name: 'Анна Морозова',
    row: 3,
    balance: 12000,
    price: 3000,
    trainingsLeft: 4 + DEMO_FREE_PACKAGES.reduce((sum, p) => sum + p.remaining, 0),
    freeTrainingsLeft: DEMO_FREE_PACKAGES.reduce((sum, p) => sum + p.remaining, 0),
    // Главная, этап 1: «4 из 8» билетиками, «с Еленой», «хватит до» по темпу
    packageCount: 8,
    trainerName: 'Елена Соколова',
    packageEnding: (() => {
      const free = DEMO_FREE_PACKAGES.reduce((sum, p) => sum + p.remaining, 0);
      return { known: true, left: 4 + free, paid: 4, free, perWeek: 2, soon: false, out: false };
    })(),
    pause: pauseView(demoPause),
    // Плитки главной (этап 2): вес за месяц и месяц квадратиками
    home: (() => {
      const now = new Date();
      const day = now.getDate();
      return {
        weight: { value: 72.4, at: daysAgo(4), delta: -1.8, points: [74.6, 74.2, 73.9, 73.4, 73.1, 72.8, 72.4] },
        measuredAt: daysAgo(4),
        month: { month: now.toISOString().slice(0, 7), today: day, days: [1, 3, 6, 8, 10, 13, 15, 17].filter((d) => d <= day), streak: 3 },
      };
    })(),
    trainingsThisMonth: 6,
    lastTrainingDate: daysAgo(2),
    nextTrainingDate: daysAhead(2, '10:00'),
    scheduleKnown: true,
    startDate: daysAgo(400),
    birthDate: null,
    // Как сервер (measures.js): дата самого позднего замера, ✅ — если он в
    // этом месяце. Раньше здесь стояло «13.09.2026» при замере 4 дня назад
    lastMeasureStatus: measureStatusLike(MEASURE_ROWS),
    // Демо-программа заведена на сентябрь 2026 (MONTHS): в другом месяце
    // сервер ответил бы «нет "<текущий месяц>"», так и показываем
    monthSheetStatus: demoMonthStatus(),
    currentMonthName: currentMonthLabelLike(),
    hasPersonalSheet: true,
    // Отмены и переносы — как отдаёт сервер тренеру
    scheduleChanges: {
      month: { cancelClient: 1, cancelTrainer: 0, cancelLate: 1, cancelCharged: 1, moveClient: 1, moveTrainer: 0 },
      total: { cancelClient: 3, cancelTrainer: 1, cancelLate: 2, cancelCharged: 1, moveClient: 4, moveTrainer: 1 },
    },
  }),

  'trainer.split.preview': ({ pair }) => demoSplitPreview(Number(pair)),
  'trainer.split.close': ({ pair }) => {
    const id = Number(pair);
    if (!DEMO_SPLIT_ARCHIVE.has(id)) {
      const now = demoSplitPreview(id);
      if (now.active || now.booking) throw new Error('У пары есть запись. Проведите занятие или отмените её.');
      DEMO_SPLIT_ARCHIVE.set(id, { ...demoSplitHistory(id), closedAt: new Date().toISOString(), accounts: now.accounts });
      CLIENTS.filter((c) => c.splitOf === id).forEach((c) => {
        Object.keys(c).filter((k) => k.startsWith('split')).forEach((k) => { delete c[k]; });
        c.hasSplitHistory = true;
      });
      CLIENTS.splice(CLIENTS.findIndex((c) => c.row === id), 1);
    }
    return DEMO_SPLIT_ARCHIVE.get(id);
  },
  'trainer.split.archive': ({ pair } = {}) => (pair
    ? DEMO_SPLIT_ARCHIVE.get(Number(pair)) || demoSplitHistory(Number(pair))
    : { items: [...DEMO_SPLIT_ARCHIVE.values()].map(({ accounts, sessions, ...a }) => a) }),
  'split.results': ({ clientRow } = {}) => {
    const all = [...DEMO_SPLIT_ARCHIVE.values()].filter((a) => a.members.some((m) => m.row === Number(clientRow)));
    return { sessions: all.flatMap((a) => {
      const me = a.members.find((m) => m.row === Number(clientRow)).name;
      return a.sessions.map((s) => ({ ...s, exercises: s.exercises.filter((e) => e.who === me).map(({ who, ...e }) => e) }))
        .filter((s) => s.exercises.length);
    }) };
  },

  'trainer.split.create': ({ members }) => {
    if (members?.length !== 2) throw new Error('В сплите ровно два участника.');
    const cards = members.map(m => {
      const row = m.row || MOCK['trainer.client.create'](m).row;
      return CLIENTS.find(c => c.row === row);
    });
    const pair = Math.max(...CLIENTS.map(c => c.row)) + 1;
    const name = cards.map(c => c.name).join(' + ');
    CLIENTS.push({ row: pair, name, pairHidden: true, members: cards.map(c => c.name) });
    cards.forEach((c, i) => Object.assign(c, { splitOf: pair, splitName: name, splitPayer: i === 0,
      splitBalance: 0, splitPayerName: cards[0].name, splitPayerRow: cards[0].row }));
    return { row: cards[0].row, pair };
  },
  'trainer.split.quote': ({eventId}) => {
    const event = DEMO_SCHEDULE_CHANGES.get(eventId);
    if (!event) return null;
    const solo = CLIENTS.find(c => c.row===event.clientRow && c.splitOf);
    const cards = CLIENTS.filter(c => c.splitOf===(solo?.splitOf || event.clientRow));
    const rates = cards[0]?.splitRates;
    if (!rates) return null;
    const payer = CLIENTS.find(c => c.row===rates.payer);
    const rows = payer ? [payer] : solo ? [solo] : cards;
    return {lines:rows.map(c => ({name:c.name, balance:c.balance, fee:solo ? solo.price : payer ? rates.total : c.splitUnitPrice})),
      revision:rates.revision, row:event.clientRow, endsAt:event.endsAt, pairPrice:solo && payer ? rates.total : null};
  },
  'trainer.split.rates': ({ firstRow, secondRow, firstPrice, secondPrice, total, firstShare, payerRow, revision }) => {
    const cards = [firstRow,secondRow].map(row => CLIENTS.find(c => c.row === row));
    const pair = cards[0].splitOf;
    const payer = CLIENTS.find(c => c.row === payerRow);
    const account = !payer ? null : cards.includes(payer) ? pair : payerRow;
    cards.forEach((c,i) => Object.assign(c, {
      price: i ? secondPrice : firstPrice, splitPosition: i, splitPersonal: !payer,
      splitRates: { revision:revision+1, total, first_share:firstShare, account, payer:payerRow },
      splitUnitPrice: payer ? total : i ? total-firstShare : firstShare,
      splitPayerName: payer?.name || c.name, splitPayerRow: payerRow ?? c.row,
      splitPayer: !payer || payer === c, splitPayerExternal: !!payer && !cards.includes(payer),
    }));
    return { revision:revision+1 };
  },
  'trainer.split.save': (params) => {
    if (params.members?.length && params.members.length !== 2) throw new Error('В сплите ровно два участника.');
    return { row: params.clientRow, name: '', members: params.members || [] };
  },

  'food.search': (params) => {
    const all = [
      { id: 1, name: 'Сникерс', kcal: 507, protein: 9.3, fat: 27.6, carbs: 55.5, piece: 50, uses: 12 },
      { id: 2, name: 'Капучино 300 мл', kcal: 45, protein: 2.4, fat: 2.1, carbs: 3.9, piece: 300, uses: 7 },
    ];
    const q = String(params.q || '').toLowerCase();
    return { foods: all.filter((f) => !q || f.name.toLowerCase().includes(q)) };
  },
  'food.add': (params) => ({ food: { id: 99, name: params.name, kcal: Number(params.kcal) || 0, protein: Number(params.protein) || 0, fat: Number(params.fat) || 0, carbs: Number(params.carbs) || 0, piece: Number(params.piece) || 0, unit: params.unit === 'ml' ? 'ml' : 'g', uses: 0 }, existed: false }),
  'food.use': () => ({ ok: true }),
  'shop.details': params => ({ product: [
    { id: 185, name: 'Творог 5%, 400 г', price: 205, unit: 'шт', weight: { value: 0.4, unit: 'кг' }, nutritionLabel: 'Пищевая и энергетическая ценность в 100 г', rating: { average: 4.8, count: 63284 }, images: ['https://img.vkusvill.ru/pim/images/site/site_BigWebP/d72f5eb8-dc1e-445b-a4a6-a6021868caa5.webp', 'https://img.vkusvill.ru/pim/images/site/site_BigWebP/186f701b-050b-4d45-a01a-dd8c723bcf20.webp'], nutrition: 'ООО НИКОН: белки 16 г, жиры 5 г, углеводы 3 г; 121 ккал ООО МОЖАЙСКИЙ: белки 15 г, жиры 5 г, углеводы 3.1 г; 117.4 ккал ООО КОСМОЛ: белки 16 г, жиры 5 г, углеводы 3 г; 121 ккал ООО МИЛКЭКСПРЕСС: белки 15 г, жиры 5 г, углеводы 3 г; 117 ккал ООО ПРИВОЛЖСКИЙ: белки 16 г, жиры 5 г, углеводы 3 г; 121 ккал' },
    { id: 186, name: 'Творог 9%, 300 г', price: 168, unit: 'шт', weight: { value: 0.3, unit: 'кг' }, nutritionLabel: 'Пищевая и энергетическая ценность в 100 г', nutrition: 'Белки 16 г, жиры 9 г, углеводы 3 г, 156 ккал' },
  ].find(p => p.id === params.id) || null }),
  'shop.search': () => ({ products: [
    { id: 185, name: 'Творог 5%, 400 г', price: 205, unit: 'шт', weight: { value: 0.4, unit: 'кг' }, nutritionLabel: 'Пищевая и энергетическая ценность в 100 г', rating: { average: 4.8, count: 63284 }, images: ['https://img.vkusvill.ru/pim/images/site/site_BigWebP/d72f5eb8-dc1e-445b-a4a6-a6021868caa5.webp', 'https://img.vkusvill.ru/pim/images/site/site_BigWebP/186f701b-050b-4d45-a01a-dd8c723bcf20.webp'], nutrition: 'ООО НИКОН: белки 16 г, жиры 5 г, углеводы 3 г; 121 ккал ООО МОЖАЙСКИЙ: белки 15 г, жиры 5 г, углеводы 3.1 г; 117.4 ккал ООО КОСМОЛ: белки 16 г, жиры 5 г, углеводы 3 г; 121 ккал ООО МИЛКЭКСПРЕСС: белки 15 г, жиры 5 г, углеводы 3 г; 117 ккал ООО ПРИВОЛЖСКИЙ: белки 16 г, жиры 5 г, углеводы 3 г; 121 ккал' },
    { id: 186, name: 'Творог 9%, 300 г', price: 168, unit: 'шт', weight: { value: 0.3, unit: 'кг' }, nutritionLabel: 'Пищевая и энергетическая ценность в 100 г', nutrition: 'Белки 16 г, жиры 9 г, углеводы 3 г, 156 ккал' },
  ] }),
  'shop.barcode': () => ({ product: { id: 185, name: 'Творог 5%, 400 г', price: 205, unit: 'шт', weight: null, nutritionLabel: 'Пищевая и энергетическая ценность в 100 г', nutrition: 'Белки 16 г, жиры 5 г, углеводы 3 г, 121 ккал' } }),
  'shop.analogs': () => ({ products: [{ id: 190, name: 'Творог зернёный, 200 г', price: 119, unit: 'шт' }] }),
  'shop.cart': () => ({ link: 'https://vkusvill.ru/mobile?basket&share=1' }),
  'dishes.list': () => ({
    dishes: RECIPES_DEMO.map((r, i) => ({
      ...r,
      scope: 'mine',
      shareable: true,
      editable: true,
      sharedWith: demoSharedWith('dish', r.id),
      items: r.items,
      minutes: 20 + (i % 4) * 10,
      steps: ['Подготовьте продукты.', 'Приготовьте по привычному рецепту.', 'Подавайте тёплым.'],
      tags: i % 3 ? ['быстро'] : ['вегетарианское', 'без молочного'],
      status: i < 3 ? 'draft' : 'published',
      budget: true,
    })),
    foods: Object.entries(FOOD_DEMO).map(([name, f]) => ({ name, ...f, source: 'ru' })),
  }),
  'dish.status': (params) => ({ id: params.id, status: params.status }),
  'dish.save': (params) => ({ id: 'demo-dish', ...params, per: { kcal: 300, protein: 20, fat: 10, carbs: 30 }, tags: [], status: 'draft', items: params.items || [], steps: params.steps || [] }),
  'ration.get': () => ({ saved: false, pantry: null, liked: [], seen: [], extras: [], day: '' }),
  'ration.save': () => ({ ok: true }),
  'ration.extra.add': (params) => ({ id: Date.now(), product: params.product, grams: params.grams, pieces: params.pieces || 0 }),
  'ration.extra.remove': () => ({ ok: true }),
  'ration.summary': () => ({
    saved: true, pantry: ['гречка', 'яйцо', 'курица', 'творог', 'банан'], liked: ['ovsyanka-na-moloke-s-bananom', 'grechnevaya-kasha-na-moloke'], seen: [],
    extras: [{ id: 1, product: { id: 1, name: 'Сникерс', kcal: 507, protein: 9.3, fat: 27.6, carbs: 55.5, piece: 50 }, grams: 50, pieces: 1 }],
    frequent: [{ name: 'Сникерс', times: 6, kcal: 1521 }, { name: 'Капучино 300 мл', times: 4, kcal: 540 }],
    days: [],
  }),
  'food.like': (params) => ({ id: params.id, liked: !!params.liked }),

  'expense.list': (params) => ({
    month: params.month || new Date().toISOString().slice(0, 7),
    expenses: [
      { id: 1, spent_at: new Date().toISOString().slice(0, 10), category: 'Аренда зала', amount: 45000, note: '' },
      { id: 2, spent_at: new Date().toISOString().slice(0, 10), category: 'Реклама', amount: 12000, note: 'Таргет, сентябрь' },
      { id: 3, spent_at: new Date().toISOString().slice(0, 10), category: 'Инвентарь', amount: 5000, note: '' },
    ],
    total: 62000,
    categories: ['Аренда зала', 'Реклама', 'Инвентарь'],
  }),

  // Расписание в демо: занятия клиентов на этой неделе
  // Демо-неделя тренера на любой запрошенный период: утро, день, вечер,
  // одно пересечение, одно отменённое со списанием и одно «не узнано»
  'trainer.schedule': (params = {}) => {
    const from = new Date(params.from || Date.now());
    const to = new Date(params.to || from.getTime() + 7 * 86400000);
    const plan = [
      [8, 0, 60, 3], [10, 30, 75, 5], [14, 0, 60, 7], [19, 0, 60, 30], [19, 30, 60, 6], [20, 30, 60, 3],
    ];
    const events = [];
    const now = Date.now();
    for (let d = new Date(from.getFullYear(), from.getMonth(), from.getDate()); d < to; d.setDate(d.getDate() + 1)) {
      const k = d.getDate();
      // Событие на весь день, как день рождения в Google: дата без времени
      // приходит полуночью по UTC и длится сутки
      if (k % 7 === 4) {
        const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(k).padStart(2, '0')}`;
        events.push({ id: 'demo-all-' + day, clientRow: null, clientName: '', title: 'День рождения',
          startsAt: day + 'T00:00:00.000Z', endsAt: new Date(Date.parse(day + 'T00:00:00.000Z') + 86400000).toISOString(), done: false });
      }
      plan.forEach(([h, m, mins, row], j) => {
        if ((k + j) % 3 === 0) return;
        const s = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m);
        const c = CLIENTS.find((x) => x.row === row);
        const unknown = j === 2 && k % 5 === 0;
        events.push({
          // В номере — вся дата: расписание копит занятия нескольких месяцев,
          // и 28 сентября не должно затирать 28 октября
          id: 'demo-ev-' + d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + k + '-' + j,
          clientRow: unknown ? null : c.row,
          clientName: unknown ? '' : c.name,
          title: unknown ? 'Массаж' : c.name,
          startsAt: s.toISOString(),
          endsAt: new Date(s.getTime() + mins * 60000).toISOString(),
          done: s.getTime() + mins * 60000 < now,
          cancelledCharged: j === 1 && k % 4 === 0,
          // «₽» на плашке: у клиента кончились оплаченные занятия (FT-784)
          unpaid: !unknown && row === 7 && s.getTime() > now,
        });
      });
    }
    const known = new Set(events.map((e) => e.id));
    const changed = events
      .map((e) => DEMO_SCHEDULE_CHANGES.has(e.id) ? DEMO_SCHEDULE_CHANGES.get(e.id) : e)
      .filter(Boolean);
    DEMO_SCHEDULE_CHANGES.forEach((e, id) => {
      if (!e || known.has(id)) return;
      const start = new Date(e.startsAt);
      if (start < to && (start >= from || (params.includeOverlaps && new Date(e.endsAt) > from))) changed.push(e);
    });
    return {
      events: changed,
      calendar: true,
      weeklyRepeat: true,
      serviceEmail: '',
      feedUrl: '',
    };
  },
  // Этап 4 FT-788: в демо клиентов «по записям» нет — записи без подписи
  'trainer.schedule.programs': (p = {}) => {
    const w = demoWeeks[MONTHS[0]];
    if (!w || !w.bySchedule || !String(p.rows || '').split(',').includes('3')) return { programs: {} };
    return { programs: { 3: { month: MONTHS[0], blocks: PLAN_BLOCKS.map((b) => ({
      id: b.id, title: b.title, week: b.week, ...(b.with ? { with: true } : {}),
      cardio: !!b.exercises?.length && b.exercises.every((e) => e.cardio),
    })), weeks: w } } };
  },
  'trainer.schedule.save': (params) => {
    const id = params.id || 'demo-custom-' + Date.now();
    const client = params.personal ? null : CLIENTS.find((x) => x.row === Number(params.clientRow));
    const startsAt = new Date(params.startsAt).toISOString();
    const event = {
      id,
      clientRow: client ? client.row : null,
      clientName: client ? client.name : '',
      personal: !client,
      title: client ? client.name : params.title,
      startsAt,
      endsAt: new Date(new Date(startsAt).getTime() + Number(params.minutes || 60) * 60000).toISOString(),
      done: false,
      cancelledCharged: false,
      color: params.color === undefined ? DEMO_SCHEDULE_CHANGES.get(id)?.color : params.color,
      ...(params.repeat ? { weekly: params.repeat } : {}),
    };
    DEMO_SCHEDULE_CHANGES.set(id, event);
    return { id };
  },
  'trainer.schedule.delete': (params) => {
    if (!['client', 'trainer', 'error'].includes(params.who)) throw new Error('Отметьте, кто отменил занятие.');
    DEMO_SCHEDULE_CHANGES.set(params.id, null);
    return params.charge ? { cancelled: params.id, charged: true } : { deleted: params.id };
  },
  'trainer.schedule.stats': () => ({
    total: { done: 41, cancelClient: 5, cancelTrainer: 1, cancelLate: 3, cancelCharged: 2, moveClient: 4, moveTrainer: 2 },
    lateHours: 24,
    clients: [
      { clientRow: 3, name: 'Анна Морозова', done: 6, cancelClient: 2, cancelTrainer: 0, cancelLate: 1, cancelCharged: 1, moveClient: 2, moveTrainer: 0 },
      { clientRow: 4, name: 'Евгений и Екатерина', done: 8, cancelClient: 1, cancelTrainer: 1, cancelLate: 1, cancelCharged: 0, moveClient: 1, moveTrainer: 1 },
    ],
    recent: [
      { kind: 'cancel', who: 'client', late: true, charged: true, reason: 'заболела', clientRow: 3, clientName: 'Анна Морозова', fromAt: daysAgo(1), toAt: null },
      { kind: 'move', who: 'client', late: false, charged: false, reason: 'работа', clientRow: 3, clientName: 'Анна Морозова', fromAt: daysAgo(4), toAt: daysAgo(3) },
      { kind: 'cancel', who: 'trainer', late: false, charged: false, reason: '', clientRow: 4, clientName: 'Евгений и Екатерина', fromAt: daysAgo(6), toAt: null },
    ],
  }),
  'client.schedule.feed': () => ({ url: '' }),

  // Семья в демо: у Анны — брат, за которого она платит
  'family.list': () => ({ members: [{ row: 5, name: 'Дмитрий Соколов', payer: false }] }),
  'trainer.client.family': (params) => ({
    row: params.clientRow,
    family: { enabled: !!params.enabled, members: [{ name: 'Дмитрий Соколов', payer: false, enabled: true }] },
  }),

  'client.measurements': () => ({
    series: [{ label: '', sheetName: 'Показатели', rows: mockEmpty() ? [] : MEASURE_ROWS }],
    fields: FIELDS,
  }),

  // Правка программы. Демо держит её в памяти: показать редактор без
  // настоящего сервера иначе нечем, а результат должен быть виден сразу.
  'plan.save': (params) => {
    const blocks = (params.blocks || [])
      .map((b, k) => ({
        title: b.title,
        id: b.id || 'n' + Date.now().toString(16).padStart(8, '0') + String(k).padStart(8, '0'),
        ...(b.week ? { week: b.week } : {}),
        ...(b.load ? { load: b.load } : {}),
        exercises: (b.exercises || []).filter((e) => String(e.name || '').trim()),
      }))
      .filter((b) => b.exercises.length);

    saveDemoProgram(params, blocks);
    PLAN_BLOCKS.length = 0;
    PLAN_BLOCKS.push(...blocks);

    return { month: params.month, blocks, weeks: demoWeeks[params.month] };
  },

  'plan.month.create': (params) => ({ month: params.month, blocks: [] }),

  // Профиль клиента. Живёт в памяти демо: показать экран без настоящего
  // сервера иначе нечем, а сохранение должно быть видно сразу.
  'profile.get': () => ({
    clientRow: 3,
    name: 'Анна Морозова',
    profile: { ...demoProfile },
    age: demoProfile.birthAt ? new Date().getFullYear() - Number(demoProfile.birthAt.slice(0, 4)) : null,
    canEdit: true,
  }),

  'profile.save': (params) => {
    ['birthAt', 'sex', 'height', 'phone', 'email'].forEach((field) => {
      if (params[field] !== undefined) demoProfile[field] = String(params[field] || '').trim();
    });

    if (params.telegram !== undefined) {
      const name = String(params.telegram || '').trim().replace(/^https?:\/\//i, '')
        .replace(/^t\.me\//i, '').replace(/^@/, '').split(/[/?#]/)[0];

      if (name && !/^[a-zA-Z0-9_]{4,32}$/.test(name)) {
        throw new Error('Имя пользователя в Telegram — латиница, цифры и подчёркивание.');
      }

      demoProfile.telegram = name;
      demoProfile.telegramUrl = name ? 'https://t.me/' + name : '';
    }

    if (demoProfile.height && Number(demoProfile.height) < 100) {
      throw new Error('Рост: ожидали от 100 до 250 см.');
    }

    return MOCK['profile.get']();
  },

  'profile.telegram.link': () => ({ url: 'https://t.me/demo_fit_bot?start=tg_demo' }),

  // Замер из приложения. Демо-сервер ведёт себя как настоящий: пустое поле
  // значит «не мерил», замер за тот же день заменяет прежний, а не
  // добавляет вторую точку на график.
  'measure.create': (params) => {
    const values = {};
    FIELDS.forEach((field) => {
      const raw = params.values && params.values[field];
      const text = String(raw === undefined || raw === null ? '' : raw).trim().replace(',', '.');
      if (text) values[field] = Math.round(Number(text) * 10) / 10;
    });

    if (!Object.keys(values).length) throw new Error('Введите хотя бы один показатель.');

    const date = String(params.date || '').trim() || new Date().toISOString().slice(0, 10);
    const existing = MEASURE_ROWS.find((r) => String(r.date).slice(0, 10) === date);

    if (existing) Object.assign(existing, values);
    else MEASURE_ROWS.push({ date, ...values });

    return { sheetName: 'Показатели', date, values, replaced: !!existing };
  },
  'measure.move': (params) => {
    const from = String(params.from || '').slice(0, 10);
    const to = String(params.to || '').slice(0, 10);
    const existing = MEASURE_ROWS.find((r) => String(r.date).slice(0, 10) === from);
    if (!existing) throw new Error('Замера за эту дату нет.');
    if (from !== to && MEASURE_ROWS.some((r) => String(r.date).slice(0, 10) === to)) {
      throw new Error('На эту дату замер уже есть.');
    }
    existing.date = to;
    return { moved: from !== to, date: to };
  },
  'measure.delete': (params) => {
    const date = String(params.date || '').slice(0, 10);
    const index = MEASURE_ROWS.findIndex((r) => String(r.date).slice(0, 10) === date);
    if (index < 0) throw new Error('Замера за эту дату нет.');
    MEASURE_ROWS.splice(index, 1);
    return { deleted: true, date, count: 1 };
  },

  // Видимость месяцев живёт здесь же: демо должно показывать оба состояния
  // кнопки, иначе проверить её нечем.
  'client.plan': (params) => {
    const clientView = params.clientView === true || String(params.clientView).toLowerCase() === 'true';
    const trainer = !!params.clientRow && !clientView;
    const visible = MONTHS.filter((m) => trainer || hiddenMonths.indexOf(m) === -1);
    const month = visible.indexOf(params.month) !== -1 ? params.month : visible[0] || '';

    return {
      month,
      available: visible,
      hidden: trainer ? hiddenMonths.slice() : [],
      canHide: trainer,
      // «Мои тренировки» в демо — карточка №99
      self: trainer && Number(params.clientRow) === 99,
      // Сплит в демо — «Евгений и Екатерина» (строка 4)
      members: Number(params.clientRow) === 4 ? ['Евгений', 'Екатерина'] : [29, 30, 31].includes(Number(params.clientRow)) ? ['Олег', 'Светлана'] : [],
      blocks: month
        ? withDemoMuscles(Number(params.clientRow) === 4
          ? PLAN_BLOCKS.map((b) => ({ ...b, exercises: b.exercises.map((e, i) => ({
            ...e,
            performers: i === 1 ? ['Екатерина'] : [],
            splitWeights: i === 1 ? { Екатерина: '20' } : { Евгений: '60', Екатерина: '30' },
            splitPrev: {},
          })) }))
          : withDemoWeeks(PLAN_BLOCKS))
        : [],
      // Программа по неделям (IDEA-7): правило о пропущенных и выборы
      weeks: demoWeeks[month] || { rule: 'client', choices: {} },
      ...(demoWeeks[month] && demoWeeks[month].schedule === 1 ? { programBlocks: PLAN_BLOCKS, ...(trainer ? {} : { blocks: versionAt(PLAN_BLOCKS, demoWeeks[month], dateKey()).blocks }) } : {}),
      note: month ? '' : 'В таблице клиента пока нет ни одного листа с программой.',
    };
  },

  'plan.weeks.save': (params) => {
    const w = params.weeks || {};
    const was = demoWeeks[params.month] || {};
    demoWeeks[params.month] = { ...was, ...w, rule: w.rule || was.rule || 'client', startWeek: w.startWeek || was.startWeek || 1, choices: was.choices || {} };
    return { weeks: demoWeeks[params.month] };
  },
  // Правки недель (FT-788): весь список правок целиком, версия — от затирания чужой
  'plan.week.solo': (params) => {
    const w = demoWeeks[params.month] || demoWeeks[MONTHS[0]];
    const marks = { ...((w.weekSolo || {})[params.week] || {}) };
    if (params.solo === (w.solo || []).includes(params.id)) delete marks[params.id]; else marks[params.id] = params.solo === true;
    w.weekSolo = { ...(w.weekSolo || {}), [params.week]: marks };
    return { weeks: w };
  },
  'plan.week.edit': (params) => {
    const w = demoWeeks[params.month] || (demoWeeks[params.month] = { rule: 'client', choices: {} });
    if (Number(params.rev || 0) !== Number(w.weekEditsRev || 0)) throw Object.assign(new Error('План недель уже изменили на другом устройстве. Откройте редактор заново.'), { code: 409 });
    const before = JSON.stringify(w.weekEdits || {});
    const changed = [...new Set([...Object.keys(w.weekEdits || {}), ...Object.keys(params.weekEdits || {})])]
      .filter((k) => JSON.stringify((w.weekEdits || {})[k] || null) !== JSON.stringify((params.weekEdits || {})[k] || null)).sort();
    if (before !== JSON.stringify(params.weekEdits || {})) {
      w.weekEdits = { ...(params.weekEdits || {}) };
      w.weekEditsRev = Number(w.weekEditsRev || 0) + 1;
    }
    return { weeks: w, changed };
  },
  'plan.week.choose': (params) => {
    const w = demoWeeks[params.month] || (demoWeeks[params.month] = { rule: 'client', choices: {} });
    w.choices[params.week + ':' + params.blockId] = params.choice;
    return { weeks: w };
  },

  'plan.month.visibility': (params) => {
    const month = String(params.month || '');
    const want = params.hidden === true || String(params.hidden) === 'true';
    const at = hiddenMonths.indexOf(month);

    if (want && at === -1) hiddenMonths.push(month);
    if (!want && at !== -1) hiddenMonths.splice(at, 1);

    return { row: params.clientRow || 3, month, hidden: want };
  },

  'client.progress': () => ({
    series: [{
      label: '',
      rows: mockEmpty() ? [] : MEASURE_ROWS,
      deltas: {
        'Вес': { first: 82.4, firstDate: daysAgo(150), last: 76.9, lastDate: daysAgo(4), delta: -5.5, points: 6 },
        'Талия': { first: 94, firstDate: daysAgo(150), last: 85.5, lastDate: daysAgo(4), delta: -8.5, points: 6 },
        'Грудь': { first: 104, firstDate: daysAgo(150), last: 106.5, lastDate: daysAgo(4), delta: 2.5, points: 6 },
        'Рука': { first: 34, firstDate: daysAgo(150), last: 36.5, lastDate: daysAgo(4), delta: 2.5, points: 6 },
      },
    }],
    // «Мой путь» (этап 1 «Прогресса», 20.11.2026)
    journey: mockEmpty() ? null : { since: daysAgo(150).slice(0, 10), workouts: 46, streak: 6 },
    // «Активность» (этап 3): месяц сеткой
    activity: mockEmpty() ? null : (() => {
      const now = new Date();
      const y = now.getFullYear();
      const m = now.getMonth();
      const tones = ['legs', 'back', 'chest', 'legs', 'back', 'arms', ''];
      const today = now.getDate();
      const days = [2, 4, 6, 9, 11, 13, 16, 18, 20, 23, 25, 27].filter((d) => d <= today).map((day, i) => ({ day, tone: tones[i % tones.length] }));
      return { month: y + '-' + String(m + 1).padStart(2, '0'), today, length: new Date(y, m + 1, 0).getDate(),
        offset: (new Date(y, m, 1).getDay() + 6) % 7, days, paused: [14, 15].filter((d) => d <= today), goal: 13, streak: 6 };
    })(),
    // «Сила» (этап 2): рекорды, объём по неделям по мышцам, упражнения с графиками
    strength: mockEmpty() ? null : {
      records: [
        { name: 'Присед со штангой', tone: 'legs', weight: 95, reps: 8, day: daysAgo(3).slice(0, 10), fresh: true },
        { name: 'Тяга штанги в наклоне', tone: 'back', weight: 65, reps: 10, day: daysAgo(9).slice(0, 10), fresh: false },
        { name: 'Жим лёжа', tone: 'chest', weight: 72.5, reps: 6, day: daysAgo(16).slice(0, 10), fresh: false },
        { name: 'Подъём на бицепс', tone: 'arms', weight: 14, reps: 12, day: daysAgo(23).slice(0, 10), fresh: false },
      ],
      weeks: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
        const k = [0.55, 0.62, 0.48, 0.7, 0.76, 0.84, 0.95, 0.4][i];
        return { week: daysAgo((7 - i) * 7).slice(0, 10), total: Math.round(14000 * k),
          tones: { legs: Math.round(5600 * k), back: Math.round(3800 * k), chest: Math.round(3000 * k), arms: Math.round(1000 * k), core: Math.round(600 * k) } };
      }),
      growth: 18,
      exercises: [
        { name: 'Присед со штангой', tone: 'legs', first: 80, last: 95, points: [80, 82.5, 85, 87.5, 90, 92.5, 95] },
        { name: 'Румынская тяга', tone: 'legs', first: 75, last: 85, points: [75, 77.5, 80, 80, 82.5, 85] },
        { name: 'Тяга штанги в наклоне', tone: 'back', first: 60, last: 65, points: [60, 60, 62.5, 62.5, 65] },
        { name: 'Жим лёжа', tone: 'chest', first: 70, last: 72.5, points: [70, 70, 72.5, 70, 72.5] },
        { name: 'Жим гантелей сидя', tone: 'chest', first: 24, last: 24, points: [22, 24, 24, 24] },
      ],
    },
    lifts: mockEmpty() ? [] : [
      { name: 'Присед со штангой', block: 'Тренировка 2 — низ', weight: 95, prevWeight: 90, delta: 5, deltaPct: 5.6 },
      { name: 'Румынская тяга', block: 'Тренировка 2 — низ', weight: 85, prevWeight: 80, delta: 5, deltaPct: 6.3 },
      { name: 'Жим лёжа', block: 'Тренировка 1 — верх', weight: 72.5, prevWeight: 70, delta: 2.5, deltaPct: 3.6 },
      { name: 'Тяга штанги в наклоне', block: 'Тренировка 1 — верх', weight: 65, prevWeight: 62.5, delta: 2.5, deltaPct: 4 },
      { name: 'Жим гантелей сидя', block: 'Тренировка 1 — верх', weight: 24, prevWeight: 24, delta: 0, deltaPct: 0 },
    ],
    monthsAvailable: MONTHS,
    currentMonth: 'Сентябрь 2026',
    hasCurrentMonthSheet: true,
  }),

  'client.nutrition': () => ({
    configured: !!nutrition,
    survey: nutrition ? nutrition.survey : null,
    targets: nutrition ? nutrition.targets : null,
    filledAt: nutrition ? nutrition.filledAt : null,
    daysSinceFilled: nutrition ? 0 : null,
    isNew: !!nutrition,
    pace: nutrition ? nutrition.pace : null,
    plans: nutrition ? nutrition.plans : [],
    options: NUTRITION_OPTIONS,
    // Цель из «Целей» — подставляется в анкету (FT-787)
    prefill: { goal: mockGoalOf(nutrition) },
    meals: [],
    sheetName: 'Питание',
    note: nutrition ? '' : 'Анкета питания ещё не заполнена.',
  }),

  // Запись анкеты. Считаем по-настоящему, той же формулой, что и таблица:
  // демо нужно, чтобы смотреть экран на живых числах, а заглушка с
  // фиксированной нормой показывала бы одно и то же при любых ответах.
  // Проверки тоже настоящие — иначе форму нечем проверить.
  'nutrition.save': (params) => {
    const survey = mockParseSurvey(params);
    const calc = mockCompute(survey);
    const name = params.clientRow ? 'Дмитрий Соколов' : 'Анна Морозова';

    nutrition = {
      survey: {
        age: survey.age,
        weight: survey.weight,
        height: survey.height,
        sex: survey.sex,
        activity: survey.activity,
        activityLabel: NUTRITION_OPTIONS.activity.find((a) => a.value === survey.activity).label,
        lifestyle: survey.lifestyle,
        lifestyleLabel: NUTRITION_OPTIONS.lifestyles.find((l) => l.value === survey.lifestyle).label,
        trainings: survey.trainings,
        goal: survey.goal,
        goalLabel: NUTRITION_OPTIONS.goal.find((g) => g.value === survey.goal).label,
        pace: calc.pace,
        paceLabel: calc.paceLabel,
      },
      targets: { kcal: calc.kcal, protein: calc.protein, fat: calc.fat, carbs: calc.carbs },
      pace: calc.pace,
      plans: calc.plans,
      filledAt: new Date().toISOString().slice(0, 19),
    };

    return {
      row: params.clientRow || 3,
      name,
      clientName: name,
      survey: nutrition.survey,
      targets: nutrition.targets,
      pace: calc.pace,
      plans: calc.plans,
      bmr: calc.bmr,
      tdee: calc.tdee,
      adjusted: calc.adjusted,
      notes: calc.notes,
      filledAt: nutrition.filledAt,
      filledBy: params.clientRow ? 'trainer' : 'client',
      columnsCreated: [],
    };
  },

  // Смена темпа. Анкету не трогаем — ровно как настоящая операция: она
  // читает ответы из строки клиента, а здесь они лежат в nutrition.
  'nutrition.pace': (params) => {
    if (!nutrition) mockFail('Анкета питания ещё не заполнена');

    const survey = { ...nutrition.survey, pace: mockPace(nutrition.survey.goal, params.pace).id };
    const calc = mockCompute(survey);
    const name = params.clientRow ? 'Дмитрий Соколов' : 'Анна Морозова';

    nutrition.survey = { ...nutrition.survey, pace: calc.pace, paceLabel: calc.paceLabel };
    nutrition.targets = { kcal: calc.kcal, protein: calc.protein, fat: calc.fat, carbs: calc.carbs };
    nutrition.pace = calc.pace;
    nutrition.plans = calc.plans;

    return {
      row: params.clientRow || 3,
      name,
      clientName: name,
      survey: nutrition.survey,
      targets: nutrition.targets,
      pace: calc.pace,
      plans: calc.plans,
      bmr: calc.bmr,
      tdee: calc.tdee,
      adjusted: calc.adjusted,
      notes: calc.notes,
    };
  },

  // Демо локального пересчёта баланса по расписанию.
  'trainer.schedule.refresh': () => ({
    clients: 5, trainings: 34, revenue: 102000,
    mirrorUpdated: true, ms: 12400, at: new Date().toISOString(),
  }),

  'trainer.client.update': (params) => {
    const client = CLIENTS.find(c => c.row === Number(params.clientRow));
    if (!client) throw new Error('Клиент не найден');
    if (typeof params.test === 'boolean') client.test = params.test;
    if (typeof params.online === 'boolean') client.online = params.online;
    if (params.onlineUntil !== undefined) client.onlineUntil = params.onlineUntil || null;
    if (params.source !== undefined) client.source = params.source || '';
    return { ok: true };
  },

  'trainer.clients': () => ({
    // Программа сейчас («Назначить клиенту», 17.11.2026): эта же, скоро конец, занята; остальные свободны
    // Те же объекты, не копии: правки карточки (client.update) видны по ссылке
    clients: CLIENTS.map((c) => { if (!('programNow' in c)) c.programNow = DEMO_PROGRAM_NOW()[c.row] || null; return c; }),
    summary: {
      count: CLIENTS.length,
      totalTrainings: 26,
      today: demoTrainerDay(),
      negativeBalance: 1,
      staleClients: 1,
      staleDays: 14,
      currentMonth: 'Сентябрь 2026',
    },
    // Плитки «Сделать» — те же сигналы, что в «Сводке» (demoOverview)
    signals: demoOverview().signals,
  }),

  'trainer.invites': () => ({ invites: trainerInvites }),

  'trainer.invite.create': (params) => {
    const invite = {
      id: 'demo-' + Date.now(), kind: params.kind === 'single' ? 'single' : 'reusable',
      label: String(params.label || ''), createdAt: new Date().toISOString(),
      expiresAt: daysAhead(params.kind === 'single' ? 7 : 90, '12:00'), useCount: 0, active: true,
      url: window.location.origin + window.location.pathname + '?invite=demo-' + Date.now(),
    };
    trainerInvites = [invite, ...trainerInvites];
    return invite;
  },

  'trainer.invite.revoke': (params) => {
    trainerInvites = trainerInvites.filter((invite) => invite.id !== params.inviteId);
    return { ok: true, id: params.inviteId };
  },

  'trainer.client.create': (params) => {
    const row = Math.max(...CLIENTS.map((client) => client.row)) + 1;
    const created = {
      row, name: String(params.name || '').trim(), price: 0, count: 0, balance: 0,
      trainings: 0, revenue: 0, payer: '', template: '', monthStatus: '',
      lastMeasureStatus: '', monthSheetStatus: '', lastTrainingDate: null,
      startDate: new Date().toISOString().slice(0, 10), birthDate: null,
      chatId: '', clientKey: 'demo_' + row, hasLink: false,
    };
    CLIENTS.push(created);
    return { row, name: created.name, clientKey: created.clientKey, created: true, mirrored: true };
  },

  'trainer.client.link': (params) => ({ link: accessLinks[params.clientRow] || null }),

  'trainer.client.link.create': (params) => {
    const token = 'demo-access-' + params.clientRow + '-' + Date.now();
    accessLinks[params.clientRow] = {
      id: token, clientRow: params.clientRow, createdAt: new Date().toISOString(),
      expiresAt: daysAhead(30, '12:00'), useCount: 0, maxUses: 5, usesLeft: 5,
      lastUsedAt: null, active: true, token,
      url: window.location.origin + window.location.pathname + '?access=' + token,
    };
    return { link: accessLinks[params.clientRow] };
  },

  'trainer.client.link.revoke': (params) => {
    delete accessLinks[params.clientRow];
    return { revoked: 1 };
  },

  // Шаги из телефона (client/Steps.jsx): две недели похожих на правду чисел
  // У Дмитрия (строка 5) приложение стоит, а шагов нет — тренер видит почему
  'steps.list': (params = {}) => {
    const device = { platform: 'android', appVersion: '1.2 (3)', webVersion: '2.1', steps: 'on', seenAt: daysAgo(0) };
    if (Number(params.clientRow) === 5) {
      return { from: daysAgo(13), days: [], syncedAt: null, device: { ...device, steps: 'empty' } };
    }
    const days = [];
    const base = [7400, 9100, 6200, 11800, 8300, 4100, 12600, 9800, 7200, 10400, 6900, 8800, 13100, 5300];
    for (let i = 13; i >= 0; i -= 1) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      days.push({ member: '', date, steps: base[13 - i] });
    }
    return { from: days[0].date, days, syncedAt: daysAgo(0), ...(params.clientRow ? { device } : {}) };
  },
  'steps.sync': (params) => ({ saved: (params.days || []).length }),
  // Цели и награды (FT-490): сервер считает их из журнала, календаря, часов,
  // шагов и замеров (server/src/lib/awards.js); здесь — правдоподобный снимок
  // с целью, которую можно поменять
  'client.awards': (params = {}) => mockAwards(params),
  'client.summary': (params = {}) => mockSummary(params),
  'client.summary.stories': () => mockSummaryStories(),
  // «Разбор дня» (FT-738): в демо — только с ?mockDay=1, чтобы снимки и
  // браузерные проверки «Обзора» не поменялись
  'client.day': (params = {}) => mockDayReview(params),
  'client.goals.save': (params = {}) => {
    const week = Math.round(Number(params.week));
    const steps = Math.round(Number(params.steps) / 500) * 500;
    if (!(week >= 1 && week <= 7)) mockFail('Тренировок в неделю — от 1 до 7.');
    if (!(steps >= 1000 && steps <= 50000)) mockFail('Шагов в день — от 1000 до 50000.');
    mockGoal = { week, steps, setBy: params.clientRow ? 'trainer' : 'client', updatedAt: new Date().toISOString() };
    if (params.goal) {
      setMockGoal(params.goal);
      // Анкета питания заполнена — цель и в ней (FT-787)
      if (nutrition && nutrition.survey) nutrition.survey.goal = { lose: 'lose', fitness: 'keep', muscle: 'gain' }[params.goal] || nutrition.survey.goal;
    }
    return mockAwards(params);
  },
  // Тренировки с часов в «Моих тренировках»: одна совмещена с занятием, две короткие скрыты
  'health.workouts.list': () => {
    const at = (dAgo, h, m) => { const d = new Date(); d.setDate(d.getDate() - dAgo); d.setHours(h, m, 0, 0); return d.toISOString(); };
    return {
      workouts: [
        { id: 'hw1', type: 'traditionalStrengthTraining', startedAt: at(1, 19, 12), endedAt: at(1, 20, 20), duration: 4080, kcal: 412, distance: null, source: 'Apple Watch', hrAvg: 118, hrMax: 162,
          session: { id: 's1', title: 'Верх', minutes: 75, notes: ['часы включили на 7 мин позже'] } },
        { id: 'hw2', type: 'running', startedAt: at(3, 8, 5), endedAt: at(3, 8, 41), duration: 2160, kcal: 356, distance: 5230, source: 'Apple Watch', hrAvg: 149, hrMax: 176 },
        { id: 'hw3', type: 'walking', startedAt: at(5, 18, 30), endedAt: at(5, 19, 25), duration: 3300, kcal: 190, distance: 4800, source: 'iPhone' },
        // Запустили и сразу закрыли — в списке их нет; пять настоящих — свёрнуты до трёх
        { id: 'hw4', type: 'traditionalStrengthTraining', startedAt: at(6, 19, 3), endedAt: at(6, 19, 3), duration: 12, kcal: 0, distance: null, source: 'Fit Track' },
        { id: 'hw5', type: 'traditionalStrengthTraining', startedAt: at(8, 9, 28), endedAt: at(8, 9, 30), duration: 130, kcal: 6, distance: null, source: 'Fit Track' },
        { id: 'hw6', type: 'traditionalStrengthTraining', startedAt: at(8, 17, 5), endedAt: at(8, 18, 1), duration: 3360, kcal: 235, distance: null, source: 'Fit Track' },
        { id: 'hw7', type: 'yoga', startedAt: at(10, 8, 0), endedAt: at(10, 8, 40), duration: 2400, kcal: 120, distance: null, source: 'Apple Watch' },
      ],
    };
  },
  'health.workouts.sync': (params) => ({ saved: (params.workouts || []).length }),
  // Данные о здоровье (FT-708, client/HealthDaily.jsx): месяц сна, пульса,
  // калорий и взвешиваний. У Дмитрия (строка 5) — ничего: блока нет.
  // Отозвали согласие в «Моих данных» — данных нет до новой отправки
  'health.daily.list': (params = {}) => mockHealthDaily(params),
  'health.daily.sync': (params) => (mockHealthAccess.consent ? { saved: (params.days || []).length } : { saved: 0, skipped: 'no-consent' }),
  'health.access.get': () => ({ ...mockHealthAccess }),
  'health.access.set': (p) => {
    if (p.decision === 'granted' && p.scope === 'full' && p.consent !== true && !mockHealthAccess.consent) mockFail('Отметьте согласие на обработку данных о здоровье.');
    mockHealthAccess = {
      decision: p.decision, scope: p.scope || mockHealthAccess.scope, decidedAt: new Date().toISOString(),
      consent: p.decision === 'granted' && p.scope === 'full' ? (p.consent === true || mockHealthAccess.consent) : false,
    };
    if (mockHealthAccess.consent) mockHealthRevoked = false;
    return { ...mockHealthAccess };
  },
  'health.access.revoke': () => {
    mockHealthAccess = { ...mockHealthAccess, decision: 'declined', consent: false, decidedAt: new Date().toISOString() };
    mockHealthRevoked = true;
    return { ...mockHealthAccess };
  },
  // «Записать подходы?» на «Обзоре» (пункт 12): в демо — только с
  // ?mockWatch=1, чтобы проверки «Обзора» видели прежний экран. id
  // тренировки пустой, как у демо-программы: «Тренировки» найдут её по названию
  'health.workouts.suggest': () => {
    if (!new URLSearchParams(window.location.search).get('mockWatch')) return { suggestion: null };
    const at = (h, m) => { const d = new Date(); d.setHours(h, m, 0, 0); return d.toISOString(); };
    return {
      suggestion: {
        workout: { id: 'hw-today', type: 'strengthTraining', startedAt: at(8, 30), endedAt: at(9, 30), duration: 3600, kcal: 410 },
        block: { id: '', title: PLAN_BLOCKS[0].title },
        month: MONTHS[0],
      },
    };
  },
  'device.report': () => ({ saved: true }),
  'account.delete': () => ({ deleted: true }),
  'push.native.status': () => ({ enabled: true }),
  'push.native.register': () => ({ saved: true }),
  'push.native.unregister': () => ({ dropped: 1 }),
  'auth.access.inspect': () => ({
    active: true, name: 'Анна Морозова', expiresAt: daysAhead(30, '12:00'), usesLeft: 5,
  }),

  'auth.access.enter': () => ({
    token: 'demo-session', name: 'Анна Морозова', expiresAt: daysAhead(90, '12:00'),
  }),

  'auth.invite.inspect': () => ({
    active: true, kind: 'reusable', label: '', expiresAt: daysAhead(30, '12:00'),
    telegramUrl: 'https://t.me/example_bot?start=join_demo',
    methods: { telegram: true, email: false },
  }),

  'trainer.client.access.reset': (params) => ({
    clientRow: params.clientRow,
    clientName: CLIENTS.find((client) => client.row === params.clientRow)?.name || 'Клиент',
    revokedSessions: 2,
    hadTelegram: true,
    unlinked: params.unlinkTelegram === true,
  }),

  'library.exercise.setup': (params) => {
    const e = demoExercises.find((x) => x.id === Number(params.id));
    if (!e) throw new Error('Упражнение не найдено');
    const setup = String(params.setup ?? e.setup).trim().slice(0, 1500);
    Object.assign(e, { setup, setupOk: !!setup && (params.ok === undefined ? e.setupOk : !!params.ok) });
    return { ...e };
  },
  'exercise.setup': (params = {}) => {
    const ids = String(params.ids || '').split(',').map(Number);
    const setups = {};
    demoExercises
      .filter((e) => ids.includes(e.id))
      .forEach((e) => { setups[e.id] = { name: e.name, setup: e.setupOk ? e.setup : '', machines: e.machines || [], alternatives: e.alternatives || [], noteKey: 'e:' + e.name.toLowerCase(),
        // Как сервер (exerciseSetupFor): техника, анимация и мышцы
        notes: e.notes || '', mistakes: e.mistakes || '', primaryEquipmentUid: e.primaryEquipmentUid || null, media: e.media || null, ...demoMuscles(e.name), ...(e.muscles ? { muscles: e.muscles } : {}) }; });
    return { setups, notes: { ...demoNotes } };
  },
  // Своя настройка тренажёра у клиента — у каждого своя (07.10.2026)
  'client.machine.note.save': (params) => {
    const note = String(params.text || '').trim().slice(0, 300);
    // Поля (FT-760): строка из них и заметки — как на сервере (composeText)
    const values = Array.isArray(params.values) ? params.values.filter((v) => v && v.name && v.value) : null;
    const line = values ? values.map((v) => v.name + ' ' + v.value).join(', ') : '';
    const text = (line && note ? line + '. ' + note : line || note).slice(0, 300);
    if (!text) { delete demoNotes[params.target]; return { target: params.target, note: null }; }
    demoNotes[params.target] = { text, ...(values ? { values, note } : {}), by: params.__role === 'trainer' ? 'trainer' : 'client', updatedAt: new Date().toISOString() };
    return { target: params.target, note: demoNotes[params.target] };
  },
  'library.exercise.machine.save': (params) => {
    const e = demoEditable(params.exerciseId);
    const machines = e.machines || (e.machines = []);
    const name = String(params.name || '').trim();
    if (name.length < 2) throw new Error('Назовите тренажёр — например, «Hammer у окна».');
    let m = params.uid && machines.find((x) => x.uid === params.uid);
    if (params.uid && !m) throw new Error('Тренажёр не найден.');
    if (!m) {
      if (machines.length >= 8) throw new Error('Тренажёров у упражнения — не больше 8.');
      m = { uid: 'demo' + (++demoMachineSeq), name, photo: '', setup: '' };
      demoMachines.push(m);
      machines.push(m);
    }
    // Как на сервере: вид, фото списком, убрать одно или все
    const drop = [].concat(params.removePhotoUrls || [], params.removePhotoUrl || []);
    const photos = params.removePhoto ? [] : (m.photos || (m.photo ? [m.photo] : [])).filter((u) => !drop.includes(u));
    Object.assign(m, { originalName: params.originalName ?? m.originalName, brand: params.brand ?? m.brand, muscleGroups: params.muscleGroups ?? m.muscleGroups ?? [], setupOk: params.setupOk ?? false, name, setup: String(params.setup || '').trim(), kind: params.kind === 'equipment' ? 'equipment' : (params.kind ? 'machine' : m.kind || 'machine'), photos, photo: photos[0] || '',
      fields: Array.isArray(params.setupFields) ? params.setupFields : m.fields || [] });
    return { exercise: { ...e }, uid: m.uid };
  },
  'library.exercise.machine.delete': (params) => {
    const e = demoEditable(params.exerciseId);
    e.machines = (e.machines || []).filter((x) => x.uid !== params.uid);
    return { exercise: { ...e } };
  },
  'library.exercise.machine.primary': (params) => {
    const e = demoEditable(params.exerciseId);
    e.primaryEquipmentUid = params.uid || null;
    return { exercise: { ...e } };
  },
  'library.exercise.machine.move': (params) => {
    const e = demoEditable(params.exerciseId);
    const uids = params.uids || [];
    e.machines = [...(e.machines || [])].sort((a, b) => (uids.includes(b.uid) ? 1 : 0) - (uids.includes(a.uid) ? 1 : 0));
    return { exercise: { ...e } };
  },
  'library.machines': () => ({
    machines: demoMachines.map((m) => ({
      ...m,
      sharedWith: demoSharedWith('machine', m.uid),
      kind: m.kind === 'equipment' ? 'equipment' : 'machine',
      photos: m.photos || (m.photo ? [m.photo] : []),
      mine: true,
      common: false,
      uses: demoExercises.filter((e) => (e.machines || []).some((x) => x.uid === m.uid))
        .map((e) => ({ id: e.id, name: e.name, muscle: e.muscle, mine: e.mine, common: e.common })),
    })),
    exercises: demoExercises.map((e) => ({ id: e.id, name: e.name, muscle: e.muscle, mine: e.mine, common: e.common })),
    owner: true,
  }),
  'library.machine.save': (params) => {
    const name = String(params.name || '').trim();
    if (name.length < 2) throw new Error('Назовите тренажёр или оборудование.');
    let m = params.uid && demoMachines.find((x) => x.uid === params.uid);
    if (params.uid && !m) throw new Error('Тренажёр или оборудование не найдено.');
    if (!m) {
      m = { uid: 'demo' + (++demoMachineSeq), name, photo: '', photos: [], setup: '', kind: 'machine' };
      demoMachines.push(m);
    }
    const drop = [].concat(params.removePhotoUrls || [], params.removePhotoUrl || []);
    const photos = params.removePhoto ? [] : (m.photos || (m.photo ? [m.photo] : [])).filter((u) => !drop.includes(u));
    Object.assign(m, { originalName: params.originalName ?? m.originalName, brand: params.brand ?? m.brand, muscleGroups: params.muscleGroups ?? m.muscleGroups ?? [], setupOk: params.setupOk ?? false, name, setup: String(params.setup || '').trim(), kind: params.kind === 'equipment' ? 'equipment' : 'machine', photos, photo: photos[0] || '' });
    return { machine: { ...m }, uid: m.uid };
  },
  'library.machine.delete': (params) => {
    const at = demoMachines.findIndex((m) => m.uid === params.uid);
    if (at < 0) throw new Error('Тренажёр или оборудование не найдено.');
    demoMachines.splice(at, 1);
    demoExercises.forEach((e) => { e.machines = (e.machines || []).filter((m) => m.uid !== params.uid); });
    return { ok: true };
  },
  'library.exercise.machine.attach': (params) => {
    const e = demoEditable(params.exerciseId);
    const m = demoMachines.find((x) => x.uid === params.uid);
    if (!m) throw new Error('Тренажёр или оборудование не найдено.');
    if (!(e.machines || []).some((x) => x.uid === m.uid)) e.machines = [...(e.machines || []), m];
    return { exercise: { ...e }, uid: m.uid };
  },
  'library.exercise.alternatives': (params) => {
    const e = demoEditable(params.exerciseId);
    e.alternatives = (params.ids || []).map(Number).filter((id) => id !== e.id)
      .map((id) => demoExercises.find((x) => x.id === id)).filter(Boolean).map((x) => ({ id: x.id, name: x.name }));
    return { exercise: { ...e } };
  },
  'library.exercises': (params = {}) => {
    const ownDemo = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('mockOwnExercise') === '1';
    const exercises = demoExercises.filter((e) => demoHidden.has(e.id) === !!params.hidden).map((e, i) => ({
      uses: DEMO_USES[e.id] || 0,
      ...e,
      ...(ownDemo && i === 0 ? { mine: true, common: false } : {}),
      sharedWith: demoSharedWith('exercise', e.id),
      ...demoMuscles(e.name),
    }));
    return { exercises, muscles: DEMO_MUSCLES, hiddenCount: demoHidden.size, owner: true };
  },
  'library.exercise.save': (params) => {
    const existing = demoExercises.find((e) => e.id === Number(params.id));
    const extras = { shortName: params.shortName ?? existing?.shortName ?? '', mistakes: params.mistakes ?? existing?.mistakes ?? '', contentOk: params.contentOk ?? false, setup: params.setup ?? existing?.setup ?? '', setupOk: params.setupOk ?? existing?.setupOk ?? false, primaryEquipmentUid: params.primaryEquipmentUid ?? existing?.primaryEquipmentUid ?? null, track: params.track ?? existing?.track, muscles: params.muscles ?? existing?.muscles, musclesCustom: !!params.muscles, machines: params.machineUids ? params.machineUids.map(uid => demoMachines.find(m => m.uid === uid)).filter(Boolean) : existing?.machines || [] };
    if (existing && existing.mine) {
      Object.assign(existing, extras,
 { name: params.name, muscle: params.muscle, equipment: params.equipment, notes: params.notes, media: params.link ? { kind: 'link', url: params.link } : existing.media });
      return existing;
    }
    const inherited = existing && existing.media && existing.media.kind === 'animation' ? existing.media : null;
    const mine = { ...extras, id: ++demoExerciseSeq, name: params.name, muscle: params.muscle || '', equipment: params.equipment || '', notes: params.notes || '', media: params.link ? { kind: 'link', url: params.link } : inherited, mine: true, common: false };
    demoExercises = [...demoExercises.filter((e) => !(existing && e.id === existing.id)), mine];
    return mine;
  },
  // Вид упражнения — в базу: своё правится, у общего — своя версия, нет в базе — новое своё
  'library.exercise.track': (params) => {
    const key = String(params.name || '').trim().toLowerCase();
    const found = demoExercises.find((e) => e.id === Number(params.exerciseId))
      || demoExercises.find((e) => e.name.trim().toLowerCase() === key);
    const mine = (found && found.mine && found)
      || (found && demoExercises.find((e) => e.mine && e.name === found.name))
      || { id: ++demoExerciseSeq, name: (found && found.name) || params.name, muscle: (found && found.muscle) || '', equipment: '', notes: '', media: found ? found.media : null, mine: true, common: false };
    mine.track = { ...params.track, auto: false };
    demoExercises = [...demoExercises.filter((e) => e !== mine && !(found && found.common && e === found)), mine];
    return { exercise: mine };
  },
  // Карта мышц упражнения (FT-491): null — снова как угадано
  'library.exercise.muscles': (params) => {
    const found = demoExercises.find((e) => e.id === Number(params.exerciseId));
    const name = (found && found.name) || params.name;
    const key = String(name || '').trim().toLowerCase();
    if (params.muscles) demoMuscleEdits.set(key, { primary: params.muscles.primary || [], secondary: params.muscles.secondary || [] });
    else demoMuscleEdits.delete(key);
    const mine = found || { id: ++demoExerciseSeq, name, muscle: '', equipment: '', notes: '', media: null, mine: true, common: false };
    if (!found) demoExercises = [...demoExercises, mine];
    return { exercise: { ...mine, ...demoMuscles(name) } };
  },
  'library.exercise.delete': (params) => {
    const e = demoExercises.find((x) => x.id === Number(params.id));
    if (e && e.common) { demoHidden.add(e.id); return { deleted: true, hidden: true }; }
    demoExercises = demoExercises.filter((x) => x.id !== Number(params.id));
    return { deleted: true };
  },
  'library.exercise.restore': (params) => {
    const ids = (params.ids || [params.id]).map(Number);
    ids.forEach((id) => demoHidden.delete(id));
    return { restored: ids.length };
  },
  // «Мои тренировки»: карточка самого тренера — в демо №99 (своей нет в списке клиентов)
  'trainer.self': () => {
    if (new URLSearchParams(window.location.search).get('mockSelfConsent') === '1' && sessionStorage.getItem('mock_trainer_self_consent') !== '1') {
      throw Object.assign(new Error('Подтвердите согласие, чтобы открыть «Мои тренировки».'), { code: 409 });
    }
    return { clientRow: 99, name: 'Константин' };
  },
  'trainer.self.accept': () => {
    sessionStorage.setItem('mock_trainer_self_consent', '1');
    return { consent: true, version: '2026-12-01' };
  },
  // Похожие: одна демо-группа — общее, своя копия и вписанное руками
  'library.exercises.similar': () => (demoMerged ? { groups: [] } : { groups: [{ keep: 9001, items: [
    { kind: 'library', id: 9001, name: 'Жим лёжа', common: true, mine: false, clients: 5, templates: 2 },
    { kind: 'library', id: 9002, name: 'Жим штанги лёжа на скамье 30', common: false, mine: true, clients: 2, templates: 1 },
    { kind: 'name', key: 'жим лежа со штангой', name: 'жим лежа со штангой', clients: 1, templates: 0 },
  ] }] }),
  'library.exercise.merge': () => {
    demoMerged = true;
    return { plans: 3, templates: 1, sessions: 4, removed: 1, hidden: 0, keep: { id: 9001, name: 'Жим лёжа' } };
  },
  'library.templates': (params) => demoTemplatesList(params),
  // Как сервер (templateGet): у упражнения — картинка и мышцы из базы
  'library.template.get': (params) => {
    const card = demoTemplateCard(demoTemplate(params.id), true);
    const byName = (name) => demoExercises.find((e) => e.name.toLowerCase() === String(name || '').toLowerCase());
    card.blocks = card.blocks.map((b) => ({ ...b, exercises: b.exercises.map((e) => {
      const base = byName(e.name);
      return { ...e, ...demoMuscles(e.name), ...(base ? { exercise: { id: base.id, shortName: base.shortName || '', media: base.media || null, machines: base.machines || [] } } : {}) };
    }) }));
    // Как на сервере: программы, где стоит копия тренировки
    if (card.kind === 'workout') {
      card.inPrograms = demoTemplates.filter((p) => p.kind === 'program' && (p.blocks || []).some((b) => Number(b.sourceId) === card.id))
        .map((p) => ({ id: p.id, title: p.title, goal: p.goal || '' }));
    }
    return card;
  },
  'library.template.usage': (params) => ({
    programs: demoTemplates.filter((p) => p.kind === 'program' && (p.blocks || []).some((b) => Number(b.sourceId) === Number(params.id)))
      .map((p) => ({ id: p.id, title: p.title, copies: 1 })),
  }),
  'library.template.save': (params) => demoTemplateSave(params),
  'library.template.delete': (params) => {
    demoTemplates = demoTemplates.filter((t) => t.id !== Number(params.id));
    return { deleted: true };
  },
  'library.template.flags': (params) => {
    const t = demoTemplate(params.id);
    if (params.forClients !== undefined) t.forClients = !!params.forClients;
    if (params.isPublic !== undefined) t.isPublic = !!params.isPublic;
    return { id: t.id, forClients: !!t.forClients, isPublic: !!t.isPublic };
  },
  'library.template.copy': (params) => {
    const source = demoTemplate(params.id);
    return demoTemplateSave({ ...source, id: undefined, isPublic: false });
  },
  'library.template.fromClient': (params) => demoTemplateSave({ kind: params.kind || 'program', title: params.title, goal: params.goal, isPublic: params.isPublic, blocks: demoBlocks }),
  'library.share.get': (params) => {
    const ids = params.ids || [params.id];
    const lists = ids.map((id) => demoLibraryShares.get(params.kind + ':' + id) || new Set());
    return {
      kind: params.kind,
      id: ids.length === 1 ? String(ids[0]) : undefined,
      ids: ids.map(String),
      selectedCount: demoLibraryTrainers.filter((t) => lists.every((set) => set.has(t.id))).length,
      trainers: demoLibraryTrainers.map((t) => {
        const accessCount = lists.filter((set) => set.has(t.id)).length;
        return { ...t, accessCount, selected: accessCount === ids.length };
      }),
    };
  },
  'library.share.save': (params) => {
    const ids = params.ids || [params.id];
    const selected = new Set((params.trainerIds || []).filter((id) => demoLibraryTrainers.some((t) => t.id === Number(id))).map(Number));
    ids.forEach((id) => demoLibraryShares.set(params.kind + ':' + id, new Set(selected)));
    return { kind: params.kind, id: ids.length === 1 ? String(ids[0]) : undefined, ids: ids.map(String), selectedCount: selected.size };
  },
  'plan.fromTemplate': (params) => {
    // Как сервер: назначенная программа закрывает заявку клиента на неё (FT-497)
    mockWishes.filter((w) => w.templateId === Number(params.templateId) && w.status !== 'done').forEach((w) => {
      w.status = 'done';
      w.reply = w.reply || `Программа назначена — «${params.month}» в «Тренировках».`;
    });
    // Как клиент пойдёт по списку (FT-775): по кругу — неделя 1, разложить — поровну, списком — без недель
    const how = params.how || '';
    const n = how === 'cycle' ? 1 : how === 'split' ? Number(params.length) || 2 : 0;
    const blocks = how && params.mode !== 'append' ? withLength(demoTemplate(params.templateId).blocks, n) : demoTemplate(params.templateId).blocks;
    if (params.mode !== 'append') {
      PLAN_BLOCKS.length = 0;
      PLAN_BLOCKS.push(...blocks.map((b, i) => ({ ...b, id: b.id || demoBlockId(i), exercises: b.exercises.map((e) => ({ ...e })) })));
      demoWeeks[params.month] = { rule: 'client', startWeek: Number(params.startWeek) || 1, choices: {}, ...(params.weeks || {}),
        firstSessionId: Number.isInteger(params.weeks?.firstSessionAt) ? sessionQueue(PLAN_BLOCKS)[params.weeks.firstSessionAt]?.[0].id || '' : '' };
      saveDemoProgram(params, PLAN_BLOCKS);
    }
    return { month: params.month, blocks };
  },
  // Справка форме «Назначить» (FT-775): в демо октябрь — та же программа на 2 недели с ?mockWeeks=1
  'plan.assign.info': (params) => {
    const cycles = monthWeeks(params.month);
    const prevLabel = MONTHS[0];
    const prev = cycles && mockWeeksOn && params.month !== prevLabel
      ? { month: prevLabel, length: 2, startWeek: 1, rule: 'client', cycles: (monthWeeks(prevLabel) || []).length, same: Number(params.templateId) === 1, continueWeek: 2 }
      : null;
    return { month: params.month, cycles: cycles ? cycles.length : 0, startsOn: cycles ? cycles[0].start : '', count: MONTHS.includes(params.month) ? PLAN_BLOCKS.length : 0, prev };
  },

  'trainer.metrics': (params) => demoMetrics(params),
  'trainer.metrics.series': (params) => demoSeries(params),
  'trainer.metrics.overview': () => demoOverview(),
  'trainer.metrics.targets': () => ({ targets: demoTargets }),
  'trainer.learning.list': (params) => {
    const month = params.month || thisMonthKey();
    const entries = demoLearning.filter((e) => e.day.startsWith(month)).sort((a, b) => (a.day < b.day ? 1 : -1));
    return { month, entries, hours: Math.round(entries.reduce((s, e) => s + e.hours, 0) * 10) / 10 };
  },
  'trainer.learning.add': (params) => {
    const hours = Number(String(params.hours || '').replace(',', '.'));
    if (!(hours > 0) || hours > 24) throw new Error('Часы — число от 0 до 24.');
    const entry = { id: Date.now(), day: params.day || new Date().toISOString().slice(0, 10), hours: Math.round(hours * 10) / 10, note: String(params.note || '').trim() || null };
    demoLearning = [entry, ...demoLearning];
    return entry;
  },
  'trainer.learning.delete': (params) => {
    demoLearning = demoLearning.filter((e) => e.id !== Number(params.id));
    return { deleted: Number(params.id) };
  },
  'trainer.metrics.targets.set': (params) => {
    Object.entries(params.targets || {}).forEach(([k, v]) => {
      if (v === '' || v === null || v === undefined) delete demoTargets[k];
      else demoTargets[k] = Number(String(v).replace(/\s+/g, '').replace(',', '.'));
    });
    return { targets: demoTargets };
  },

  'trainer.finance': () => ({
    sheet: 'BSC_Финансы',
    columns: [
      ...MONTH_COLUMNS.map((label, i) => ({ index: 6 + i, label, isYearTotal: false })),
      { index: 11, label: '2026', isYearTotal: true },
    ],
    metrics: [
      financeMetric('Выручка', '₽', ['214 000', '228 500', '196 000', '243 000', '81 000', '962 500']),
      financeMetric('Прибыль', '₽', ['152 000', '166 500', '134 000', '181 000', '19 000', '652 500']),
      financeMetric('Средний чек', '₽', ['3 100', '3 150', '3 200', '3 200', '3 200', '3 170']),
      financeMetric('Тренировок проведено', 'шт', ['69', '73', '62', '76', '26', '306']),
      financeMetric('Активных клиентов', 'чел', ['12', '13', '11', '14', '5', '5']),
      financeMetric('Банк(предоплата)', '₽', ['180 000', '195 000', '160 000', '210 000', '96 000', '96 000']),
      financeMetric('Выручка на тренировку', '₽', ['3 101', '3 130', '3 161', '3 197', '3 115', '3 141']),
      financeMetric('Выручка на клиента', '₽', ['17 833', '17 577', '17 818', '17 357', '16 200', '17 357']),
      financeMetric('Доля топ-5 клиентов', '%', ['52,1', '49,8', '54,3', '47,6', '100', '60,8']),
      financeMetric('Покрытие банком', 'мес', ['0,84', '0,85', '0,82', '0,86', '1,19', '0,91']),
    ],
  }),

  'trainer.processes': () => ({
    sheet: 'BSC_Процессы',
    columns: MONTH_COLUMNS.map((label, i) => ({ index: 6 + i, label, isYearTotal: false })),
    metrics: [
      financeMetric('Клиентов с замерами в месяц', 'чел', ['9', '11', '8', '12', '3']),
      financeMetric('% охвата замерами', '%', ['75%', '85%', '73%', '86%', '60%']),
      financeMetric('Тренировок на клиента', 'шт', ['5,8', '5,6', '5,6', '5,4', '5,2']),
      financeMetric('Клиентов с актуальной программой', 'чел', ['12', '13', '10', '14', '4']),
      financeMetric('Клиентов без таблиц тренировок', 'чел', ['0', '0', '1', '0', '1']),
      financeMetric('Клиентов без тренировок > 14 дней', 'чел', ['1', '0', '2', '1', '1']),
    ],
  }),

  'trainer.lost': () => ({
    clients: [
      { row: 2, name: 'Олег Петров', moveDate: daysAgo(40), balance: -3000, price: 3000, revenue: 9000, trainings: 3 },
      { row: 3, name: 'Светлана Гусева', moveDate: daysAgo(95), balance: 0, price: 2800, revenue: 22400, trainings: 8 },
    ],
  }),

  'trainer.logs': () => ({
    entries: [
      { at: '17.09.2026 12:04:11', action: 'Оплата', client: 'Анна Морозова', row: '3', details: '+30000', result: '✅' },
      { at: '17.09.2026 11:58:02', action: 'Календарь', client: 'ALL', row: '0', details: 'Обновить (row2)', result: '✅ Обновлено' },
      { at: '16.09.2026 19:22:47', action: 'Создать мес', client: 'Игорь Лебедев', row: '7', details: 'template=P02', result: '✅ Сентябрь 2026 создан по шаблону P02' },
      { at: '16.09.2026 09:15:30', action: 'Архив', client: 'Олег Петров', row: '8', details: 'Клиенты → Пропащие, баланс на момент переноса: -3000', result: '✅' },
      { at: '15.09.2026 21:40:05', action: 'BSC', client: 'ALL', row: '0', details: 'Обновить с дашборда, месяцев: 9', result: '✅' },
      { at: '15.09.2026 08:03:19', action: 'Статистика клиентов', client: 'ALL', row: '0', details: 'обновлено: 5, пропущено: 1', result: '⚠️' },
    ],
    total: 482,
  }),

  'trainer.sheets': () => ({
    spreadsheetName: 'Админ панель тренировок',
    sheets: [
      { name: 'Клиенты', rows: 5, cols: 24 },
      { name: 'Пропащие', rows: 2, cols: 18 },
      { name: 'БанкИстория', rows: 128, cols: 4 },
      { name: 'Логи', rows: 482, cols: 6 },
      { name: 'BSC_Финансы', rows: 10, cols: 11 },
      { name: 'BSC_Процессы', rows: 6, cols: 11 },
      { name: 'Август 2026', rows: 14, cols: 24 },
      { name: 'Июль 2026', rows: 11, cols: 24 },
    ],
  }),

  'payment.list': (params) => ({
    billingClientRow: ((c) => c?.splitRates ? c.splitRates.account ?? c.row : c?.splitOf || Number(params.clientRow))(
      CLIENTS.find(c => c.row === Number(params.clientRow))),
    billingBalance: CLIENTS.find((c) => c.row === Number(params.clientRow))?.balance || 0,
    pastTrainingCandidates: [],
    payments: [
      ...DEMO_FREE_PACKAGES.map((p) => ({
        id: `free:${p.id}`,
        packageId: p.id,
        kind: 'free',
        date: p.date,
        amount: 0,
        count: p.count,
        used: 0,
        remaining: p.remaining,
        cancellable: true,
      })),
      { id: 'P12', date: daysAgo(3), client: 'Анна Морозова', amount: 30000, cancellable: true },
      { id: 'P8', date: daysAgo(34), client: 'Анна Морозова', amount: 30000, cancellable: true },
      { id: '', date: daysAgo(70), client: 'Анна Морозова', amount: 28000, cancellable: false },
    ],
  }),

  'payment.create': (params) => {
    const product = params.productId ? ONLINE_PRODUCTS.find((p) => p.id === Number(params.productId)) : null;
    if (product) {
      const client = CLIENTS.find((c) => c.row === Number(params.clientRow));
      const until = addOnlineMonths(client && client.onlineUntil, product.months);
      if (client) client.onlineUntil = until;
      return { ok: true, paymentId: 'P14', amount: params.amount || product.price, until, product: product.name, months: product.months };
    }
    return {
      ok: true,
      paymentId: 'P13',
      amount: Math.round((params.price || 0) * (params.count || 0)),
      clientName: 'Анна Морозова',
    };
  },

  'payment.free.create': (params) => {
    const count = Math.max(1, Math.min(200, Math.round(Number(params.count) || 1)));
    const id = Date.now();
    DEMO_FREE_PACKAGES.unshift({ id, count, remaining: count, date: new Date().toISOString() });
    return { ok: true, packageId: id, count, remaining: DEMO_FREE_PACKAGES.reduce((sum, p) => sum + p.remaining, 0) };
  },
  'payment.free.cancel': (params) => {
    const index = DEMO_FREE_PACKAGES.findIndex((p) => p.id === Number(params.packageId));
    const found = index >= 0 ? DEMO_FREE_PACKAGES.splice(index, 1)[0] : null;
    if (!found) throw new Error('Бесплатный пакет уже отменён.');
    return { ok: true, packageId: found.id, count: found.count, remaining: DEMO_FREE_PACKAGES.reduce((sum, p) => sum + p.remaining, 0) };
  },

  'online.products': () => ({ products: ONLINE_PRODUCTS.map((p) => ({ ...p })) }),
  'online.product.save': (params) => {
    const found = ONLINE_PRODUCTS.find((p) => p.id === Number(params.id));
    const product = { id: found ? found.id : Date.now(), name: params.name || params.months + ' мес.', months: Number(params.months), price: Number(params.price) };
    if (found) Object.assign(found, product); else ONLINE_PRODUCTS.push(product);
    return { product };
  },
  'online.product.archive': (params) => {
    const i = ONLINE_PRODUCTS.findIndex((p) => p.id === Number(params.id));
    if (i >= 0) ONLINE_PRODUCTS.splice(i, 1);
    return { ok: true };
  },

  'payment.cancel': (params) => ({
    ok: true,
    paymentId: params.paymentId,
    amount: 30000,
  }),

  'trainer.sheet': (params) => ({
    name: params.name,
    headers: ['Дата оплаты', 'Имя клиента', 'Сумма', 'Строка'],
    rows: [
      ['17.09.2026', 'Анна Морозова', '30 000', '3'],
      ['12.09.2026', 'Игорь Лебедев', '28 000', '7'],
      ['05.09.2026', 'Дмитрий Соколов', '30 000', '5'],
      ['02.09.2026', 'Евгений и Екатерина', '32 000', '4'],
    ],
    total: 128,
    truncated: true,
  }),
};

/** Роль после входа в демо (FT-574): вход на /trainer открывает кабинет тренера */
function demoLoginRole() {
  try { return window.sessionStorage.getItem('mockRole') || ''; } catch (_) { return ''; }
}
function setDemoLoginRole(role) {
  try { window.sessionStorage.setItem('mockRole', role); } catch (_) { /* приватный режим */ }
}

const mockGameProgress = { enabled: false, states: {} };

export function mockApi(action, params) {
  const role = new URLSearchParams(window.location.search).get('mockRole') || demoLoginRole() || 'client';
  // Тренер без номера карточки — свой дневник «Моих тренировок» (№99), как на сервере (selfAsClient)
  const handler = action.startsWith('diary.') || ['food.add', 'food.search', 'food.review', 'food.hide', 'shop.import'].includes(action) ? p => diaryMock(action, role === 'trainer' && !p.clientRow && action.startsWith('diary.') ? { ...p, clientRow: 99 } : p)
    : action.includes('.onboarding.') ? p => onboardingMock(action, p, mockCompute)
    : action === 'client.focus' ? () => focusMock(nutrition, mockCompute)
    : action.startsWith('client.firstSteps.') ? p => firstStepsMock(action, p)
    : action.startsWith('chat.') ? p => chatMock(action, p)
    : action.startsWith('workout.') ? p => workoutMock(action, p) : MOCK[action];

  return new Promise((resolve, reject) => {
    // Небольшая задержка — чтобы скелетоны и состояния загрузки были видны
    // при разработке, а не проскакивали мгновенно.
    setTimeout(() => {
      // Демо без связи (FT-566): браузерная проверка работы без сети
      // выключает «сервер» так — как будто он не ответил вовсе (код 0)
      let offline = false;
      try { offline = localStorage.getItem('demo_offline') === '1'; } catch (_) {}
      if (offline) {
        reject(Object.assign(new Error('Сервер не отвечает. Проверьте связь и попробуйте ещё раз.'), { code: 0 }));
        return;
      }
      if (!handler) {
        reject(Object.assign(new Error('Нет демо-данных для ' + action), { code: 404 }));
        return;
      }

      // Отказ демо-сервера должен доехать до экрана отклонённым обещанием.
      // Исключение, брошенное прямо из таймера, не поймает никто: оно
      // уронит вкладку, а форма так и останется ждать ответа.
      try {
        resolve(handler({ ...params, __role: role }));
      } catch (err) {
        if (action.startsWith('workout.')) err.code = err.code || 400;
        reject(err);
      }
    }, 180 + extraDelay());
  });
}

/** Демо: задержка ответа в мс (localStorage demo_delay_ms) — проверка медленной сети */
function extraDelay() {
  try { return Math.max(0, Number(localStorage.getItem('demo_delay_ms')) || 0); } catch (_) { return 0; }
}
