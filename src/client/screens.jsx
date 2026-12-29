import { currentMonthLabel, inMonthLabel, trainingMonths } from './training-months.js';
import { SplitStart } from '../SplitTurns.jsx';
import { SplitResults } from '../SplitHistory.jsx';
import { useChatInbox } from '../chat/chat-context.js';
import { useReturnScroll } from '../scroll.js';
import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { useData } from '../useData.js';
import RationSummary from '../nutrition/RationSummary.jsx';
import { apiBatch, apiMutate, apiPublic, apiStoredAt } from '../api.js';
import { dateKey, nextMonday, programSize, addDays, isOnce } from '../program-timeline.js';
import { addedToWeek, freeDay, firstOpenDay, reorderedWeek, weekItems } from '../week-edits.js';
import { planExerciseForSave } from '../plan-payload.js';
import { priceSkipped, priceWarning, journalList, onOutboxChange, justSynced, localWorkouts, withLocalWeights } from '../workout-outbox.js';
import { isOffline, localWrites, onWritesChange, queueWrite, withLocalMeasures } from '../offline-writes.js';
import { LineChart } from '../charts.jsx';
import Steps from './Steps.jsx';
import HealthWorkouts from './HealthWorkouts.jsx';
import HealthDaily, { SpentKcal, HealthTiles } from './HealthDaily.jsx';
import DayCard from './DayReview.jsx';
import Goals from './Goals.jsx';
import Summary from './Summary.jsx';
import Wishes, { WISH_DRAFT } from './Wishes.jsx';
import MeasureMove from './MeasureMove.jsx';
import {
  Lead, Section, Panel, Rows, Row, Loading, ErrorState, Empty, StatusBadge,
  Chips, Segmented, Field, Note, Delta, Qty,
  formatNumber, formatMoney, formatDate, formatWhen, relativeDays, daysSince, plural,
} from '../ui.jsx';
import { IconRuler, IconPlan, IconProgress, IconNutrition, IconAlert, IconCheck, IconPlus, IconCopy, IconTrash, IconUsers, IconSnow } from '../icons.jsx';
import { haptic } from '../telegram.js';
import { captureScreen, useBackGesture } from '../gestures.jsx';
import { blockSessions, pickBlock } from '../plan-model.js';
import { weekPlan, weekQueue, monthWeeks, shownLength, withWeekLoad, movedToWeek, copiedWeek, weekOrder, joinedSession, splitSession, removedBlocks, regroupedAfterMove, followerOf, looseCardio, attachedCardio } from '../plan-weeks.js';
import { WeekStrip, WeekChoice, MonthStatus, SpreadSheet, WeeksSheet, WeekSections, SessionGroups, LooseCardio } from './PlanWeeks.jsx';
import { PlanTabs, CardHead, CardMuscles, ExerciseStrip, StartButton, MoreToggle, TrainerTools, MoveButton, MoveWeekTool, DoneLine, CardExercises, ExerciseSheet, BlockMenu, DoneRow, DoneEmpty } from './PlanCard.jsx';
import { dayLabel, sessionVolume, planSets, kg } from '../plan-card-model.js';
import WeekEditor from './WeekEditor.jsx';
import WeekCard from './WeekCard.jsx';
import { holdToReorder } from '../hold-reorder.js';
import { recentDeltas, savedPeriod, savePeriod, PROGRESS_TABS, savedProgressTab, saveProgressTab } from './deltas.js';
import { WeightCard, MeasuresCard, StrengthCard, WeekRings, JourneyCard, RecordsStrip, VolumeCard, LiftsCard, MonthCard, StepsWeek } from './ProgressVisual.jsx';
import { lazyPage, Deferred } from '../lazy.js';
import WorkoutBoundary from '../WorkoutBoundary.jsx';
import SwipeRow from '../SwipeRow.jsx';
import { copyPlanBlocks, workoutRenameParams } from '../plan-block-actions.js';
import { uid } from '../workout-model.js';
import { trainerOverview } from './trainer-overview.js';
import { SCHEDULE_UNKNOWN } from './schedule-text.js';
import { GoalBanner } from './focus.jsx';
import { SurveyWizard, NormPlate, PaceCard } from '../nutrition/SurveyParts.jsx';
import { onlineDaysLeft, onlineDay } from '../online.js';
import { MuscleSummary, tallyExercises } from '../muscles/MuscleMap.jsx';
import { useRights, isPro, can, gate } from '../rights.js';
import { PlusBadge, openPlusOffer } from '../plus.jsx';
import { useQuickRequest, requestQuick } from '../quick-actions.js';
import { revealSoon } from '../reveal.js';
import { takeStart } from './start-request.js';
import { slotTones, slotClass, slotLetter } from '../data-tones.js';
import { NextCard, PackageCard, HomeTiles } from './HomeCards.jsx';
import { ClientPause, TrainerPause, PauseSheet } from '../pause/Pause.jsx';

// По требованию (lazy.js): тренировка и рацион — когда их открыли,
// редактор программы и шаблоны — только тренеру
const SplitBookingForm = lazyPage(() => import('../trainer/Schedule.jsx'), 'SplitBookingForm');
const SplitArrival = lazyPage(() => import('../trainer/QuickBooking.jsx'), 'SplitArrival');
const WorkoutPage = lazyPage(() => import('../Workout.jsx'));
// Ошибка на экране занятия — «Не удалось открыть занятие» и «Повторить»,
// а не серый экран всего приложения (WorkoutBoundary.jsx, 19.10.2026)
export function WorkoutJournal(props) {
  return <WorkoutBoundary onClose={props.onClose} backLabel={props.backLabel || 'К программе'}><WorkoutPage {...props} /></WorkoutBoundary>;
}
WorkoutJournal.preload = WorkoutPage.preload;
export const Ration = lazyPage(() => import('../nutrition/Ration.jsx'));
const NutritionDiary = lazyPage(() => import('../nutrition/Diary.jsx'));
const TemplateApply = lazyPage(() => import('../trainer/Library.jsx'), 'TemplateApply');
const SaveAsTemplate = lazyPage(() => import('../trainer/Library.jsx'), 'SaveAsTemplate');
// Правка программы прямо на экране (03.10.2026) — только у тренера
const BlockEdit = lazyPage(() => import('../trainer/PlanInline.jsx'), 'BlockEdit');
const AddBlock = lazyPage(() => import('../trainer/PlanInline.jsx'), 'AddBlock');
const AddFromLibrary = lazyPage(() => import('./AddFromLibrary.jsx'));
// «Программы тренера» (FT-497) — клиенту с тренером и тренеру «глазами клиента»
const ProgramsSection = lazyPage(() => import('./Programs.jsx'), 'ProgramsSection');
const ProgramsShowcase = lazyPage(() => import('./Programs.jsx'), 'ProgramsShowcase');
const waiting = <Loading lead={false} rows={3} />;

/* ==================================================================
 * Обзор
 * ================================================================== */

/** Как часто открытый «Обзор» клиента сверяет баланс и занятия с сервером */
const LIVE_MS = 15000;

// afterLead — блоки, которые бывают не всегда (тренировка с часов, первый
// день в режиме, ClientApp.jsx): под главной карточкой, чтобы, появившись
// позже, не сдвигать её (аудит 24.10.2026)
// onTrainer — открыть «Мой тренер» (ID для привязки) из пустого «Обзора»
// onCardTab — у тренера в карточке клиента: открыть вкладку карточки («Обсудить» паузу)
export function Overview({ clientRow, clientView = false, trainerClient, trainerClients, afterLead = null, onTrainer = null, onGo = null, onCardTab = null, onPartner = null }) {
  // У клиента — живой: тренер провёл оплату, баланс меняется без «потянуть»
  // (у тренера карточка перечитывается сама после его записи — onMutated)
  const { loading, data: loaded, error, reload } = useData(
    'client.overview', clientRow ? { clientRow } : {}, [clientRow], { live: LIVE_MS }
  );
  const data = trainerOverview(loaded, trainerClient, trainerClients);
  // Лист «Пауза» клиента: 'short' — до 30 дней, 'long' — дольше (заморозка)
  const [bookingMode, setBookingMode] = useState(null);
  const [pauseSheet, setPauseSheet] = useState(null);
  const ownCabinet = !clientRow && !clientView;
  // «Пауза» из «+» (QuickAdd) — тот же лист; пауза уже есть — она и так сверху
  useQuickRequest('pause', () => {
    if (loading) return false;
    if (loaded && !loaded.unlinked && !loaded.pause) setPauseSheet('short');
    return true;
  }, ownCabinet && !!onGo);

  if (loading) return <Loading rows={2} />;
  if (error) return <ErrorState error={error} onRetry={reload} />;

  // Тренера пока нет: ни оплат, ни занятий, ни программы. Пустые нули
  // «Баланс 0 ₽ · исчерпан» читались бы как долг, поэтому вместо них —
  // что можно делать уже сейчас и как появится остальное.
  if (data.unlinked) {
    return (
      <>
      <Section title="Тренера пока нет">
        <Panel pad>
          <p className="small">
            Программа — в «Тренировках», норма и рацион — в «Питании», замеры,
            шаги и награды — в «Прогрессе».
          </p>
          <p className="small muted">
            Когда тренер привяжет вас — по вашему ID или своей ссылкой, —
            здесь появятся тренировки с ним, расписание и оплата.
          </p>
          {/* Кнопка к ID, а не «из меню „Мой тренер“» словами (аудит 24.10.2026) */}
          {onTrainer && (
            <div className="state__action">
              <button type="button" className="button" onClick={onTrainer}>Мой ID для тренера</button>
            </div>
          )}
        </Panel>
      </Section>
      {afterLead}
      </>
    );
  }

  const sinceTraining = daysSince(data.lastTrainingDate);

  // Онлайн-ведение (FT-530): занятий с тренером нет — вместо пакета срок
  const online = data.online || null;
  const onlineLeft = online ? onlineDaysLeft(online.until) : null;
  // Кнопки карточек главной: клиент — работают, «глазами клиента» — видны,
  // но не нажимаются, тренер в карточке клиента — их нет
  const mode = clientRow && !clientView ? 'trainer' : clientView ? 'preview' : 'own';
  // Пауза в тренировках (заморозка, src/pause/): просьба, впереди или идёт
  const pause = data.pause || null;
  const paused = !!pause && pause.state === 'active';

  return (
    <>
      {online ? (
        <Lead
          label={onlineLeft !== null && onlineLeft >= 0 ? 'Онлайн-ведение оплачено' : 'Онлайн-ведение'}
          value={onlineLeft === null ? 'Срок не указан' : onlineLeft < 0 ? 'Срок истёк' : 'по ' + onlineDay(online.until)}
          tone={onlineLeft !== null && onlineLeft < 0 ? 'critical' : onlineLeft !== null ? 'good' : undefined}
          hint={
            // Что куплено («Онлайн-ведение · 3 месяца», 21.10.2026) и
            // сколько осталось, когда срок на исходе
            (online.product && online.product.name && (onlineLeft === null || onlineLeft >= 0) ? '«' + online.product.name + '» · ' : '')
            + (onlineLeft !== null && onlineLeft < 0
              ? 'Закончился ' + onlineDay(online.until) + ' · ' + (clientRow && !clientView ? 'напомните клиенту об оплате' : 'напишите тренеру, чтобы продлить')
              : onlineLeft !== null && onlineLeft <= 3
                ? (onlineLeft === 0 ? 'сегодня последний день' : 'осталось ' + onlineLeft + ' ' + plural(onlineLeft, 'день', 'дня', 'дней'))
                  + (clientRow && !clientView ? '' : ' — продлите у тренера')
                : (clientRow && !clientView ? 'Клиент сам строит график' : 'График строите сами, тренер на связи в мессенджере'))
          }
        />
      ) : null}

      {/* Главная клиента, этап 1 (макет home-redesign-2026-11-19, 19.11.2026):
          «Следующая тренировка» цветом своей тренировки — первой, это
          главный вопрос, с которым открывают приложение; «Оплачено вперёд» —
          билетиками, конец пакета и долг — в той же карточке с кнопкой
          (раньше — три карточки, повторявшие одно и то же) */}
      {/* Пауза (заморозка): у клиента идущая — вместо «Следующей тренировки»,
          просьба и пауза впереди — над ней; у тренера — управление паузой */}
      {pause && mode !== 'trainer' && <ClientPause pause={pause} mode={mode} onChanged={reload}
        onTrain={() => { if (onGo) { haptic(); onGo('plan'); requestQuick('workout', {}); } }} />}
      {pause && mode === 'trainer' && <TrainerPause pause={pause} clientRow={clientRow} name={data.name} online={!!online}
        onChanged={reload} onDiscuss={onCardTab ? () => onCardTab('plan') : null} />}
      {!(pause && pause.state === 'active' && mode !== 'trainer') && (
        <NextCard onBooking={mode === 'trainer' && data.split && 'splitBooking' in data
          ? action => setBookingMode({ mode: action, event: data.splitBooking }) : null} data={data} clientRow={clientRow} mode={mode} onGo={onGo}
          onPause={mode !== 'trainer' && !pause ? () => setPauseSheet('short') : null} />
      )}
      {bookingMode && data.split && <Deferred fallback={waiting}><SplitBookingForm split={data.split} booking={bookingMode.event} mode={bookingMode.mode}
        onClose={() => setBookingMode(null)} onDone={() => { setBookingMode(null); reload(); }} /></Deferred>}
      {!online && <PackageCard data={data} mode={mode} onGo={onGo} />}
      {!pause && mode === 'trainer' && data.program && data.program.paused && (
        <section className="pause-soon enter" aria-label="Пауза программы">
          <IconSnow size={20} />
          <div className="pause-soon__text">
            <strong>Программа на паузе</strong>
            <span className="small">пауза стоит в настройках программы</span>
          </div>
          {onCardTab && <div className="pause-soon__actions">
            <button type="button" className="button button--small" onClick={() => { haptic(); onCardTab('plan'); }}>Возобновить</button>
          </div>}
        </section>
      )}
      {!pause && mode === 'trainer' && <TrainerPause pause={null} clientRow={clientRow} name={data.name} online={!!online} onChanged={reload} />}
      {pauseSheet && <PauseSheet startLong={pauseSheet === 'long'} onClose={() => setPauseSheet(null)}
        onSent={() => { setPauseSheet(null); reload(); }} />}

      {afterLead}

      {!online && !paused && sinceTraining !== null && sinceTraining > 14 && (
        <Section>
          <Panel pad>
            <div className="warn">
              <span className="warn__icon">
                <IconAlert size={18} />
              </span>
              <div className="small">
                Больше двух недель без тренировок — {relativeDays(data.lastTrainingDate)}.
                Напишите тренеру, чтобы вернуться в график.
              </div>
            </div>
          </Panel>
        </Section>
      )}

      {/* «Следующей тренировки» здесь нет: она первым фактом главной
          карточки, второй раз другим форматом только путала (аудит
          24.10.2026). Клиенту — «тренировки», не «занятия» */}
      {/* Этап 2 главной: вес и месяц плитками вместо строк «Программа
          месяца ✅ / Последний замер ✅ / Дата» — они были клиенту ни о чём.
          Ответ без home (старый сервер) — прежние строки */}
      <HomeTiles data={data} mode={mode} onGo={onGo} />
      {(!data.home || mode === 'trainer') && (
      <Section title={data.home ? 'Занятия' : 'Тренировки'}>
        <Panel>
          <Rows>
            {!data.home && (
            <>
            <Row label="Программа месяца">
              <StatusBadge value={data.monthSheetStatus} fallback="не создана" />
            </Row>
            <Row label="Последний замер">
              <StatusBadge value={data.lastMeasureStatus} fallback="не было" />
            </Row>
            {data.lastTrainingDate && (
              <Row label="Дата последней тренировки">{formatDate(data.lastTrainingDate)}</Row>
            )}
            </>
            )}
            {mode === 'trainer' && onPartner && trainerClient?.splitOf && trainerClients?.filter(c =>
              c.splitOf === trainerClient.splitOf && c.row !== clientRow && !c.pairHidden
            ).map(c => (
              <button type="button" className="split-partner" key={c.row} onClick={() => onPartner(c)}
                aria-label={'Открыть карточку · ' + c.name}>
                <span>Партнёр по сплиту</span>
                <strong>{c.name}</strong>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                  strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
              </button>
            ))}
            {clientRow && !clientView && data.startDate && <Row label="Занимается с">{formatDate(data.startDate)}</Row>}
            {clientRow && !clientView && data.scheduleChanges && (
              <>
                <Row label="Отмены">{changeLine(data.scheduleChanges, 'cancel')}</Row>
                <Row label="Переносы">{changeLine(data.scheduleChanges, 'move')}</Row>
              </>
            )}
          </Rows>
        </Panel>
      </Section>
      )}

      {data.hasSplitHistory && <SplitResults clientRow={clientRow} />}

      {/* Выход переехал в боковое меню, к «Моим данным»: он про себя, а
          не про тренировки, и на обзоре стоял только потому, что меню не
          было. */}
    </>
  );
}

/* ==================================================================
 * Тренировочный план
 * ================================================================== */

// familyRow — программа члена семьи: только чтение, без журнала и без
// «Начать тренировку». Записывать подходы за другого человека нельзя.
/**
 * Отмены или переносы клиента строкой: «2 в этом месяце · 5 всего (клиент 4,
 * тренер 1; поздних 2, списано 1)». Нет ни одной — «не было».
 */
function changeLine(counts, kind) {
  const part = (c) => (kind === 'cancel' ? c.cancelClient + c.cancelTrainer : c.moveClient + c.moveTrainer);
  const all = part(counts.total);
  if (!all) return 'не было';
  const t = counts.total;
  const detail = kind === 'cancel'
    ? ['отменил клиент — ' + t.cancelClient, 'тренер — ' + t.cancelTrainer, t.cancelLate ? 'поздних — ' + t.cancelLate : '', t.cancelCharged ? 'списано — ' + t.cancelCharged : '']
    : ['перенёс клиент — ' + t.moveClient, 'тренер — ' + t.moveTrainer];
  // Число этого месяца — главное; разбивка за всё время — мелко под ним
  return (
    <span className="changes">
      <strong>{part(counts.month)} в этом месяце</strong>
      <span className="changes__detail">за всё время {all}: {detail.filter(Boolean).join(', ')}</span>
    </span>
  );
}

/** Перечёркнутый глаз — месяц скрыт от клиента */
function EyeOff() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label="скрыт от клиента">
      <path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 3.9M6.6 6.6C3.7 8.5 2 12 2 12s4 7 10 7a9.6 9.6 0 0 0 4.4-1" />
    </svg>
  );
}

export function Plan({ clientRow, clientView = false, familyRow = null }) {
  const [arrivalBlock, setArrivalBlock] = useState(null);
  const [workout, setWorkout] = useState(null);
  // Из журнала тренировки — обратно к тому же месту программы
  useReturnScroll(!!workout);
  // «Программы тренера» целиком (FT-497): поверх программы, назад — жестом
  // или стрелкой, на то же место
  const [showcase, setShowcase] = useState(false);
  useReturnScroll(showcase);
  useBackGesture(() => setShowcase(false), showcase);

  // Переход вперёд снимает экран — его покажет жест «назад» под журналом
  const [splitStart, setSplitStart] = useState(null);
  const openWorkout = value => {
    if (value.block && !clientRow && !familyRow && data?.me) {
      if (value.block.id && !value.startedAt && value.together === undefined) {
        setSplitStart(value);
        return;
      }
      value = { ...value, members:[data.me] };
    }
    captureScreen();
    setWorkout(value);
  };
  const [month, setMonth] = useState('');
  const [archive, setArchive] = useState('');
  const params = {
    ...(clientRow ? { clientRow } : {}),
    ...(clientView ? { clientView: true } : {}),
    ...(month ? { month } : {}),
    ...(familyRow ? { familyRow } : {}),
  };
  const { loading, data, error, reload } = useData('client.plan', params, [clientRow, clientView, month, familyRow]);

  // Незакрытое занятие. Раньше о нём не было видно ничего: «К программе»
  // выглядит как выход, а занятие продолжает идти, и человек узнавал об
  // этом, только когда не мог начать следующее — оно молча открывало
  // старое.
  // Журнал занятий: из него берутся и незакрытое занятие, и отметка
  // «тренировка проведена» у блоков программы.
  const [sessions, setSessions] = useState([]);
  // Переименование тренировки или месяца меняет и журнал (на сервере) —
  // перечитать его, иначе проведённые на миг окажутся в «Очереди»
  const [journalTick, setJournalTick] = useState(0);

  // Правка программы доступна только тренеру и только из карточки
  // клиента: в режиме «смотрю как клиент» кнопок быть не должно.
  const [creating, setCreating] = useState(false);
  // Переименование месяца — тапом по выбранному месяцу
  const [renamingMonth, setRenamingMonth] = useState(null); // null | строка
  const [monthFailure, setMonthFailure] = useState('');

  // Правка программы прямо в тренировках (03.10.2026): пока правки уходят
  // на сервер, экран показывает свой снимок месяца; сервер ответил и новых
  // правок не было — снова его данные (с id новых тренировок)
  const [draft, setDraft] = useState(null); // { month, blocks }
  const [saveState, setSaveState] = useState(''); // '' | 'saving' | 'error'
  const editSeq = useRef(0);
  const saveTimer = useRef(null);
  // Новая тренировка получает id только после сохранения. Ключ строки при
  // этом не должен меняться: иначе правка пересоздаётся и закрывает открытую
  // карточку упражнения (этап 5, 17.11.2026)
  const keyAlias = useRef({});
  const blocksRef = useRef(null);

  // Шаблоны: взять готовую программу из библиотеки или сохранить эту как
  // шаблон. Только тренер, как и правка.
  const [templateTool, setTemplateTool] = useState(null); // 'apply' | 'save'
  const [savedTemplate, setSavedTemplate] = useState(false);

  // Очередь и выполненные. Наверху всегда та тренировка, которую делать
  // следующей: проведённые уезжают во вторую вкладку и не отодвигают её
  // вниз — к середине месяца их больше, чем оставшихся.
  const [planTab, setPlanTab] = useState('queue');
  // Тренировки свёрнуты: список из шести тренировок по шесть упражнений —
  // это лента в несколько экранов, где нужная теряется. Свёрнутая
  // показывает, что в ней, и сразу даёт начать; развернуть — по нажатию.
  const [openBlocks, setOpenBlocks] = useState({});
  // Карточка тренировки (FT-791): лист техники упражнения, «⋯» тренера и
  // переименование из него (номер запроса — BlockTitle открывает поле)
  const [techSheet, setTechSheet] = useState(null);
  const [blockMenu, setBlockMenu] = useState(null);
  const [renameAsk, setRenameAsk] = useState({});
  const [selectingBlocks, setSelectingBlocks] = useState(false);
  const [selectedBlocks, setSelectedBlocks] = useState(() => new Set());
  const [blockUndo, setBlockUndo] = useState(null);
  // Недельные циклы (IDEA-7, plan-weeks.js): какая неделя открыта (null —
  // текущая), настройка после правки до перечитывания, закрытый лист выбора
  const [weekSel, setWeekSel] = useState(null);
  const [weeksLocal, setWeeksLocal] = useState(null); // { month, weeks }
  const [libOpen, setLibOpen] = useState(false);
  const [libError, setLibError] = useState('');
  const [orderError, setOrderError] = useState('');
  const orderBusy = useRef(false);
  const [choiceClosed, setChoiceClosed] = useState(false);
  // Редактор по неделям (FT-788, этап 3): с какой недели открыт, '' — закрыт
  const [weekEditor, setWeekEditor] = useState('');
  const [visBusy, setVisBusy] = useState(false);
  // Неделя — раздел (FT-775): открытый лист («Разложить по неделям» /
  // «Настроить»), выбранная длина больше той, что у тренировок (пустые недели)
  const [editOn, setEditOn] = useState(nextMonday());
  const [weeksSheet, setWeeksSheet] = useState(''); // '' | 'spread' | 'settings'
  const [lengthPick, setLengthPick] = useState(0);
  const [weeksBusy, setWeeksBusy] = useState(false);
  const [weeksFailure, setWeeksFailure] = useState('');
  useEffect(() => { setWeekSel(null); setWeeksLocal(null); setWeeksSheet(''); setLengthPick(0); setWeeksFailure(''); }, [month]);
  useEffect(() => {
    setSelectingBlocks(false);
    setSelectedBlocks(new Set());
    setBlockUndo(null);
    setOpenBlocks({});
  }, [planTab, month]);

  // Журнал может ответить не сразу, поэтому экран его не
  // ждёт: программа рисуется сразу, строка про занятие появляется, когда
  // придёт ответ. Перечитываем после выхода из журнала — там занятие
  // могли завершить или отменить.
  // Без связи (FT-566) — последний полученный список и занятия, ещё не
  // отправленные с телефона: они сразу во «Выполненных» и считаются
  // проведёнными в программе
  const [journalOffline, setJournalOffline] = useState(false);
  // Журнал хоть раз ответил — до этого «+» не знает, идёт ли занятие
  const [journalReady, setJournalReady] = useState(false);
  useEffect(() => {
    let alive = true;
    journalList(clientRow, familyRow ? { familyRow } : {})
      .then((r) => {
        if (!alive) return;
        setSessions(r.sessions);
        setJournalOffline(r.offline);
        setJournalReady(true);
      })
      .catch(() => { if (alive) { setSessions([]); setJournalReady(true); } });
    return () => { alive = false; };
  }, [clientRow, workout, familyRow, journalTick]);
  // Очередь телефона ушла на сервер или пополнилась — перечитать список
  useEffect(() => onOutboxChange(() => setJournalTick((t) => t + 1)), []);
  // «+» нижнего меню (quick-actions.js): только свой кабинет и «глазами
  // клиента» — у семьи и в карточке клиента у тренера запросов нет
  const quickHere = !familyRow && !clientRow;

  // «Начать занятие» из «+» — то же, что кнопки этого экрана: идёт занятие —
  // вернуться к нему, иначе тренировка из листа (или первая в очереди), а
  // без программы — свободная. Ждём программу и журнал.
  // Той же просьбой приходит «Записать подходы» с «Обзора» (WatchSuggest.jsx):
  // та самая тренировка программы, даже проведённая, начало — по часам
  // (startedAt), чтобы сервер совместил занятие с их тренировкой. Какую
  // тренировку взять, решает pickBlock (plan-model.js)
  const monthLeft = useRef(null);
  useQuickRequest('workout', (want) => {
    if (workout) return true;
    // Открыт другой месяц — лист «+» считал по текущей программе: вернуться
    // к ней и дождаться её данных, а не начать по прежнему месяцу
    if (month) { monthLeft.current = data; setMonth(''); return false; }
    if (monthLeft.current && data === monthLeft.current) return false;
    monthLeft.current = null;
    if (loading || !journalReady) return false;
    if (error || !data) return true;
    const live = sessions.find((x) => x.status === 'active' || x.status === 'paused');
    if (live) { openWorkout({ sessionId: live.id }); return true; }
    // Программа по неделям — очередь текущего цикла; лёгкая тренировка —
    // занятие с пометкой (deload): её веса не станут «было» для обычных
    const qplan = weekPlan({ blocks: data.programBlocks || data.blocks, sessions, month: data.month, cfg: data.weeks, prev: data.prev, latest: (data.available || [])[0] === data.month });
    const qweek = qplan && qplan.currentIndex >= 0 ? qplan.weeks[qplan.currentIndex] : null;
    const queue = qplan
      ? (qweek ? weekQueue(qweek).map((r) => r.block) : [])
      : (data.blocks || []).filter((b) => !blockSessions(sessions, b, data.month).length);
    const block = pickBlock(data.blocks, queue, want);
    const light = !!(block && block.load === 'light');
    // С часов и такой тренировки в текущем месяце нет — просьба снимается
    if (!block) { if (!want.blockId && !want.startedAt) openWorkout({ block: FREE_BLOCK, month: '' }); return true; }
    // «Было» — с занятиями, ещё не дошедшими до сервера, как у «Начать тренировку».
    // Долг прошлого месяца — занятие его программы (block.month)
    localWorkouts(clientRow).catch(() => []).then((local) => {
      openWorkout({ block: withLocalWeights(block, local), month: block.month || data.month, members: data.members || [], ...(light ? { deload: true } : {}), ...(want.startedAt ? { startedAt: want.startedAt } : {}) });
    });
    return true;
  }, quickHere);

  const inbox = useChatInbox();
  const trainerChat = !clientRow && !familyRow && inbox.enabled && inbox.chats[0];
  useQuickRequest('wish', (payload) => {
    if (trainerChat) {
      inbox.setOpen({ name: trainerChat.trainerName, initialText: payload?.text });
      return true;
    }
    if (workout) { setWorkout(null); reload(); return false; }
    if (loading) return false;
    // Экран отрисован, а поля нет (ошибка загрузки) — запрос снимаем
    const field = document.querySelector('main:not([hidden]) .wishes__input');
    if (!field) return true;
    // Готовый текст с главной («Написать тренеру об оплате», «Попросить
    // время») — в поле, отправляет человек сам (Wishes.jsx, WISH_DRAFT)
    if (payload && payload.text) window.dispatchEvent(new CustomEvent(WISH_DRAFT, { detail: payload.text }));
    try { field.focus({ preventScroll: true }); } catch (_) { /* старый браузер */ }
    revealSoon(() => field.closest('.wishes') || field);
    return true;
  }, quickHere && !clientRow);

  // Из карточки занятия — к записи журнала или к запуску тренировки.
  useEffect(() => {
    if (loading || error || !data || workout || !clientRow || !journalReady) return;
    const target = takeStart(clientRow);
    if (!target) return;
    if (target.sessionId) { openWorkout({ sessionId: target.sessionId }); return; }
    const live = sessions.find((x) => x.status === 'active' || x.status === 'paused');
    if (live) { openWorkout({ sessionId: live.id }); return; }
    if (!target.blockId) { openWorkout({ block: FREE_BLOCK, month: '', splitEventId: target.splitEventId, members: target.solo ? [target.solo] : data.members || [] }); return; }
    const block = [...(data.blocks || []), ...(data.programBlocks || [])].find((b) => b.id === target.blockId);
    if (block) startBlock(block, target.solo, target.splitEventId);
  }, [loading, error, data, workout, clientRow, journalReady]);

  // Выход из журнала — перечитать и программу: тренер мог переименовать
  // занятие, и тренировка в программе переименовалась вместе с ним
  // (сервер, renameBlockFromJournal). Старые данные остаются на экране до ответа.
  if (workout) return <Deferred fallback={waiting}><WorkoutJournal key={clientRow || 'self'} clientRow={clientRow} clientView={clientView} launch={workout.block || workout.sessionId ? workout : null} onClose={() => { setWorkout(null); reload(); }} /></Deferred>;

  if (showcase) return <Deferred fallback={waiting}><ProgramsShowcase clientRow={clientRow} clientView={clientView} onClose={() => setShowcase(false)} /></Deferred>;

  if (loading || error) return <>
    {loading ? <Loading lead={false} rows={4} /> : <ErrorState error={error} onRetry={reload} />}
  </>;

  const months = (data.available || []).filter(m => !data.historyMonths?.includes(m));
  const blocks = data.blocks || [];
  const shownBlocks = draft && draft.month === data.month ? draft.blocks : blocks;
  // Цвет тренировки программы (макет colors-mockup, 18.11.2026): тот же, что
  // буква в календаре «Назначить»; одна тренировка в плане — без цвета
  const slotMap = slotTones(data.programBlocks || blocks);
  const tones = new Set(slotMap.values()).size > 1 ? slotMap : null;
  const running = sessions.find((x) => x.status === 'active' || x.status === 'paused') || null;

  // Пока занятие не закрыто, новое начать нельзя: журнал всё равно откроет
  // текущее. Поэтому вместо «Начать тренировку» у блоков показывается одна
  // строка про идущее занятие — обещать кнопкой то, чего она не сделает,
  // хуже, чем её не показывать.
  const runningLine = running && !familyRow && (
    <Section>
      <Panel pad>
        <p className="small muted" style={{ marginTop: 0, marginBottom: 12 }}>
          {running.status === 'active' ? 'Идёт тренировка' : 'Тренировка на паузе'}
          {' «' + running.title + '»'}
          {running.done ? ' · ' + running.done + ' ' + plural(running.done, 'подход', 'подхода', 'подходов') : ''}.
          {' '}Новую можно начать, когда эта завершена или отменена.
        </p>
        {/* Номер идущего — не «какое-нибудь»: иначе открывался черновик
            последнего завершённого (02.10.2026) */}
        <button className="button button--primary button--block" onClick={() => openWorkout({ sessionId: running.id })}>
          Вернуться к тренировке
        </button>
      </Panel>
    </Section>
  );

  // Скрытые месяцы приезжают только тренеру: клиент про них не знает и
  // знать не должен, иначе появится вопрос «а что там».
  const hiddenMonths = data.hidden || [];
  const isHidden = hiddenMonths.indexOf(data.month) !== -1;

  const totalExercises = shownBlocks.reduce((s, b) => s + b.exercises.length, 0);

  // Проведённой считается тренировка, у которой есть завершённое занятие
  // этого месяца. Порядок в «Очереди» — тот же, что в программе.
  // Один проход по журналу на все тренировки, а не три фильтра на каждую
  // Программа по неделям (IDEA-7) — проведённой считается в выбранном
  // цикле, очередь — его недели программы с долгами прошлого первыми; без
  // недель у тренировок — как было
  // Стык месяцев (28.10.2026): это последний лист — программа крутится,
  // пока не назначена следующая; долг последнего цикла прошлого месяца
  // (data.prev) — первым в первый цикл этого
  const weeksCfg = weeksLocal && weeksLocal.month === data.month ? weeksLocal.weeks : data.weeks;
  const wplan = shownBlocks.length ? weekPlan({ blocks: draft ? shownBlocks : data.programBlocks || shownBlocks, sessions, month: data.month, cfg: weeksCfg, prev: data.prev, latest: months[0] === data.month }) : null;
  const weekIndex = wplan ? (weekSel !== null && weekSel < wplan.weeks.length ? weekSel : Math.max(0, wplan.currentIndex)) : -1;
  const week = wplan ? wplan.weeks[weekIndex] : null;
  const rowOf = new Map(week ? week.rows.map((r) => [r.block, r]) : []);
  const programWeeks = Math.max(shownLength(shownBlocks, lengthPick), programSize(shownBlocks, weeksCfg));
  // «Вся программа» по неделям — разделами (FT-775)
  const grouped = planTab === 'all' && programWeeks > 0;
  const pastOf = new Map(shownBlocks.map((b) => [b, week ? (rowOf.has(b) ? rowOf.get(b).sessions : []) : blockSessions(sessions, b, data.month)]));
  const queueBlocks = week ? weekQueue(week).map((r) => r.block) : shownBlocks.filter((b) => !pastOf.get(b).length);
  const currentQueue = wplan && wplan.scheduled
    ? new Set(weekQueue(wplan.weeks[wplan.currentIndex]).map((r) => r.block.id)) : null;
  // Долг прошлого месяца — тренировка той программы: своей строкой над очередью, не в правке
  const foreignDebts = planTab === 'queue' ? queueBlocks.filter((b) => b.foreign) : [];
  const visibleBlocks = (planTab === 'all' ? shownBlocks : queueBlocks).filter((b) => !b.foreign && !(planTab === 'all' && isOnce(b)));
  // «Выполненные» (01.10.2026) — все завершённые занятия месяца по дате
  // занятия, свежие сверху: тренировки программы (и повторы), свободные.
  // Какого месяца: открыли лист программы сами — того месяца; иначе —
  // текущего календарного, даже если программа ещё прошлого (решение
  // владельца: в октябре сентябрьские занятия по умолчанию не показываем)
  const doneLabel = archive || (month ? data.month : currentMonthLabel());
  // Листа текущего месяца ещё нет (в октябре программа сентябрьская) — в
  // переключателе всё равно есть «Октябрь 2026»: по умолчанию выбран он
  // («Выполненные» за октябрь), а «Сентябрь 2026» открывает сентябрьские.
  // Иначе с одним листом переключателя не было, и прошлый месяц не открыть
  const nowLabel = currentMonthLabel();
  const monthChips = trainingMonths(months, nowLabel, sessions).map((m) => ({
      value: m === nowLabel && !months.includes(m) ? '' : m,
      // Пометка прямо в подписи, а не значком: тренер листает месяцы
      // глазами, и «скрыт» должно читаться, не требуя расшифровки.
      // С 14.11.2026 — перечёркнутый глаз вместо «· скрыт» (макет week-zone-mockup-v2.html)
      label: hiddenMonths.indexOf(m) !== -1 ? <span className="plan__month-hidden">{m}<EyeOff /></span> : m,
    }));
  const chipValue = archive || (!month && !months.includes(nowLabel) ? '' : data.month);
  const doneSessions = sessions
    .filter((s) => s.status === 'completed' && inMonthLabel(s.startedAt || s.updatedAt, doneLabel))
    .sort((a, b) => String(b.startedAt || b.updatedAt).localeCompare(String(a.startedAt || a.updatedAt)));
  const freeWorkout = () => openWorkout({ block: FREE_BLOCK, month: '' });
  // «Было» — с учётом занятий, ещё не дошедших до сервера (FT-566): без
  // связи вторая подряд тренировка подсказывала бы вес двухнедельной давности
  const startBlock = async (block, solo, splitEventId) => {
    const local = familyRow ? [] : await localWorkouts(clientRow).catch(() => []);
    // Лёгкая тренировка программы — занятие с пометкой: «было» для обычных
    // берётся не с неё (сервер, exercise-history.js). Долг прошлого месяца —
    // занятие его программы (block.month)
    openWorkout({ block: withLocalWeights(block, local), month: block.month || data.month, splitEventId, members: typeof solo === 'string' ? [solo] : data.members || [], ...(block.load === 'light' ? { deload: true } : {}) });
  };
  // Нет связи — честно: что на экране и от какого числа
  const savedAt = journalOffline ? apiStoredAt('client.plan', params) : 0;

  // Переименовать тренировку — тапом по названию (02.10.2026), без
  // редактора программы. Сохраняется тем же снимком месяца, что и редактор:
  // по id тренировки сервер переименует её и в журнале занятий
  const canRename = !!(data.canHide && data.month && !familyRow);
  const canEdit = canRename && !clientView && (!(weeksCfg && weeksCfg.schedule === 1) || planTab === 'all');
  // Карточка недели (14.11.2026) — у программы по датам; месячные циклы — прежняя полоска
  const cardShown = !!(wplan && wplan.scheduled && wplan.weeks.length);
  const toggleVisibility = async () => {
    setVisBusy(true);
    haptic();
    try { await apiMutate('plan.month.visibility', { clientRow, month: data.month, hidden: !isHidden }); reload(); } catch (_) { /* лист останется как был */ }
    setVisBusy(false);
  };
  // Недели правят тренер и сам клиент (решение владельца 13.11.2026); семья и «как видит клиент» — только смотрят
  const canWeekEdit = !!(wplan && wplan.scheduled && data.month && !familyRow && !clientView && !draft && (clientRow ? canRename : true));

  const blocksForSave = (list) => list
    .map((b) => ({
      title: b.title,
      ...(b.id ? { id: b.id } : {}),
      ...(b.sourceId ? { sourceId: b.sourceId } : {}),
      // Неделя программы и пометка (plan-weeks.js)
      ...(b.week ? { week: b.week } : {}),
      ...(b.load ? { load: b.load } : {}),
      // Занятие (FT-788): вместе с предыдущей тренировкой
      ...(b.with ? { with: true } : {}),
      // Только то, что сервер хранит (plan-payload.js): иначе большая
      // программа не пролезала в предел запроса
      exercises: b.exercises.filter((e) => String(e.name || '').trim()).map(planExerciseForSave),
    }))
    .filter((b) => b.exercises.length);
  const unnamed = (list) => list.some((b) => !b.exercises.length || b.exercises.some((e) => !String(e.name || '').trim()));
  const push = async (list, seq, tries = 0) => {
    setSaveState('saving');
    try {
      const saved = await apiMutate('plan.save', {
        clientRow,
        month: data.month,
        ...(weeksCfg && weeksCfg.schedule === 1 ? { effectiveOn: weeksCfg.effectiveOn > dateKey() ? weeksCfg.effectiveOn : editOn } : {}),
        blocks: blocksForSave(list),
      });
      if (saved && Array.isArray(saved.blocks)) {
        list.filter((b) => b.exercises.some((e) => String(e.name || '').trim())).forEach((b, k) => {
          const got = saved.blocks[k];
          if (!b.id && got && got.id) keyAlias.current[got.id] = 'new' + list.indexOf(b);
        });
      }
      if (editSeq.current !== seq) return;
      setSaveState('');
      // plan.save возвращает тот же снимок истории, что client.plan.
      // Показываем его до фонового перечитывания, чтобы новое упражнение
      // сразу получило свои lastWeight/startSets, а не старые из draft.
      if (!unnamed(list) && saved && Array.isArray(saved.blocks)) {
        setDraft({ month: saved.month || data.month, blocks: saved.blocks });
      }
      await reload();
      // Пока есть упражнение без названия, держим свой снимок: сервер его
      // не хранит, и строка пропала бы из-под пальца
      if (editSeq.current === seq && !unnamed(list)) setDraft(null);
      setJournalTick((t) => t + 1);
    } catch (error) {
      // Сервер просит подождать (429, предел частоты) — повторить самим, тихо:
      // красная строка «Не сохранилось» и прыжок страницы тут ни к чему (18.11.2026)
      if (error && error.code === 429 && tries < 3 && editSeq.current === seq) {
        clearTimeout(saveTimer.current);
        saveTimer.current = setTimeout(() => push(list, seq, tries + 1), 5000 * (tries + 1));
        return;
      }
      if (editSeq.current === seq) setSaveState('error:' + (error.message || 'не сохранилось'));
    }
  };
  /** Новый снимок месяца: сразу на экран, на сервер — через ~0,7 с тишины */
  const commit = (list, { keepUndo = false } = {}) => {
    if (!keepUndo) setBlockUndo(null);
    editSeq.current += 1;
    const seq = editSeq.current;
    setDraft({ month: data.month, blocks: list });
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => push(list, seq), 700);
  };
  // Настройка месяца по неделям (plan.weeks.save): правило, с какой недели начался
  // «Разложить по неделям» (FT-775): список становится программой по неделям —
  // тренировки с неделями тем же снимком, правило и «с какой недели» — у месяца
  const applyProgram = async ({ blocks: laid, weeks, effectiveOn }) => {
    setWeeksBusy(true); setWeeksFailure('');
    clearTimeout(saveTimer.current);
    editSeq.current += 1;
    try {
      const res = await apiMutate('plan.save', { clientRow, month: data.month, effectiveOn,
        blocks: laid.map((b) => ({ ...b, exercises: b.exercises.filter((e) => String(e.name || '').trim()).map(planExerciseForSave) })), weeks });
      setWeeksLocal({ month: data.month, weeks: res.weeks });
      setDraft(null); setLengthPick(weeks.length); setWeeksSheet(''); setPlanTab('all');
      await reload(); haptic('success');
    } catch (error) { setWeeksFailure(error.message || 'Не сохранилось. Повторите сохранение.'); }
    finally { setWeeksBusy(false); }
  };
  // Снять идущую паузу программы с сегодняшнего дня (кнопка «Возобновить»)
  const resumeProgram = async () => {
    const today = dateKey();
    const pauses = (weeksCfg.pauses || []).flatMap((p) => {
      if (p.from > today || (p.to && p.to < today)) return [p];
      return p.from < today ? [{ from: p.from, to: addDays(today, -1) }] : [];
    });
    setWeeksBusy(true); setWeeksFailure('');
    clearTimeout(saveTimer.current);
    editSeq.current += 1;
    try {
      const res = await apiMutate('plan.save', { clientRow, month: data.month, effectiveOn: today,
        blocks: shownBlocks.map((b) => ({ ...b, exercises: b.exercises.filter((e) => String(e.name || '').trim()).map(planExerciseForSave) })),
        weeks: { schedule: 1, pauses } });
      setWeeksLocal({ month: data.month, weeks: res.weeks });
      setDraft(null);
      await reload(); haptic('success');
    } catch (error) { setWeeksFailure(error.message || 'Не получилось возобновить. Повторите.'); }
    finally { setWeeksBusy(false); }
  };
  const spreadWeeks = ({ blocks: laid, ...weeks }) => applyProgram({ blocks: laid, weeks, effectiveOn: weeks.startsOn });
  const renameBlock = async (block, title) => {
    commit(shownBlocks.map((b) => (b === block ? { ...b, title } : b)));
  };
  const newBlock = (made, toWeek = 0) => {
    const list = [...shownBlocks, {
      ...(made || {
        title: 'Тренировка № ' + (shownBlocks.length + 1),
        exercises: [{ name: '', sets: '3', reps: '', weight: '', prevWeight: '', rpe: '', supersetGroup: '', performers: [], splitWeights: {}, splitPrev: {}, exerciseId: null, technique: '', cardio: null }],
      }),
      // Программа по неделям — в неделю раздела (FT-775), а из «Очереди» — открытого цикла
      ...(toWeek ? { week: toWeek } : week ? { week: week.week } : {}),
    }];
    commit(list);
    const tab = planTab === 'done' ? 'queue' : planTab;
    if (tab !== planTab) setPlanTab(tab);
    setOpenBlocks((prev) => ({ ...prev, [tab + ':' + (list.length - 1)]: true }));
  };
  // Внеплановая тренировка из библиотеки (только тренер): блок программы с
  // пометкой once живёт вне круга, а на эту неделю встаёт правкой недели
  const weekTrainer = canWeekEdit && canRename && !clientView && cardShown && !!week && week.editable !== false && week.end >= dateKey();
  const addDays7 = week && weekTrainer
    ? Array.from({ length: 7 }, (_, k) => k + 1).filter((d) => d >= firstOpenDay(week.start, dateKey())).map((d) => ({
      day: d,
      label: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'][d - 1] + ' ' + Number(addDays(week.start, d - 1).slice(8)),
    }))
    : [];
  const addFromLibrary = async (made, pickedDay) => {
    setLibError('');
    clearTimeout(saveTimer.current);
    editSeq.current += 1;
    const known = new Set(shownBlocks.map((b) => b.id).filter(Boolean));
    const effectiveOn = weeksCfg.effectiveOn > dateKey() ? weeksCfg.effectiveOn : editOn;
    let added = null;
    try {
      const saved = await apiMutate('plan.save', {
        clientRow,
        month: data.month,
        effectiveOn,
        blocks: blocksForSave([...shownBlocks, { ...made, load: 'once' }]),
      });
      added = ((saved && saved.blocks) || []).find((b) => b.id && !known.has(b.id) && isOnce(b));
      if (!added) throw new Error('Тренировка не сохранилась. Повторите.');
      const edits = weeksCfg.weekEdits || {};
      const day = pickedDay || freeDay(edits[week.start] || week.layout, firstOpenDay(week.start, dateKey()));
      const res = await apiMutate('plan.week.edit', {
        clientRow,
        month: data.month,
        rev: Number(saved.weeks && saved.weeks.weekEditsRev) || 0,
        weekEdits: addedToWeek(edits, wplan, week.start, added.id, day),
      });
      setWeeksLocal({ month: data.month, weeks: res.weeks });
      setLibOpen(false);
      setPlanTab('queue');
      haptic('success');
      await reload();
    } catch (error) {
      // Блок уже сохранён, а на неделю не встал — убираем, иначе повтор наплодит скрытых
      if (added) {
        try { await apiMutate('plan.save', { clientRow, month: data.month, effectiveOn, blocks: blocksForSave(shownBlocks) }); } catch (_) { /* останется скрытым до следующей правки программы */ }
      }
      setLibError((error && error.message) || 'Не получилось добавить. Повторите.');
      reload();
      throw error;
    }
  };
  // Порядок занятий недели: удержание карточки в «На неделе»
  const weekReorder = weekTrainer && planTab === 'queue' && !week.byBookings && !selectingBlocks;
  const headIdOf = (block) => {
    const at = week.rows.findIndex((r) => r.block === block);
    if (at < 0) return block.id;
    for (let k = at; k >= 0; k -= 1) if (!week.rows[k].extra) return week.rows[k].block.id;
    return block.id;
  };
  // Двигаются занятия, что ещё впереди: сделанные, прошедшие дни и долги — нет
  const weekMovable = (block) => {
    if (!weekReorder) return false;
    const id = headIdOf(block);
    const open = firstOpenDay(week.start, dateKey());
    return weekItems(week).some((it) => it.id === id && !it.done && !(it.day > 0 && it.day < open));
  };
  const reorderWeek = async (order) => {
    if (orderBusy.current) return;
    const edits = weeksCfg.weekEdits || {};
    const ids = order.map(headIdOf).filter((id, k, all) => id && all.indexOf(id) === k);
    const next = reorderedWeek(edits, wplan, week.start, ids, dateKey());
    if (next === edits) return;
    const before = weeksCfg;
    orderBusy.current = true;
    setOrderError('');
    setWeeksLocal({ month: data.month, weeks: { ...before, weekEdits: next } });
    try {
      const res = await apiMutate('plan.week.edit', {
        ...(clientRow ? { clientRow } : {}), month: data.month, rev: Number(before.weekEditsRev) || 0, weekEdits: next,
      });
      setWeeksLocal({ month: data.month, weeks: res.weeks });
      haptic('success');
      reload();
    } catch (error) {
      setWeeksLocal({ month: data.month, weeks: before });
      setOrderError((error && error.message) || 'Порядок не сохранился. Повторите.');
    } finally {
      orderBusy.current = false;
    }
  };
  const copyBlocks = (indices) => {
    commit(copyPlanBlocks(shownBlocks, indices));
    setSelectedBlocks(new Set());
    setSelectingBlocks(false);
    haptic('success');
  };
  const removeBlocks = (indices) => {
    if (!indices.length || shownBlocks.length - indices.length < 1) return;
    setBlockUndo({ blocks: shownBlocks, count: indices.length });
    commit(removedBlocks(shownBlocks, indices), { keepUndo: true });
    setSelectedBlocks(new Set());
    setSelectingBlocks(false);
    haptic('success');
  };
  const renameSession = async (session, title) => {
    const current = await apiPublic('workout.get', {
      ...(clientRow ? { clientRow } : {}),
      id: session.id,
    });
    const result = await apiMutate('workout.save', {
      ...(clientRow ? { clientRow } : {}),
      ...workoutRenameParams(current.session, title, uid()),
    });
    setSessions((current) => current.map((item) => (item.id === session.id ? result.session : item)));
    await reload();
    return result.session;
  };

  // Новый месяц — следующий за самым поздним, пустой: «Из шаблона» или
  // копия прошлого — в нём самом (решение владельца 03.10.2026)
  const addMonth = async () => {
    const name = monthAfter(months[0]) || nextMonthLabel();
    setCreating(true);
    setMonthFailure('');
    try {
      await apiMutate('plan.month.create', { clientRow, month: name });
      setMonth(name);
      reload();
    } catch (error) {
      setMonthFailure(error.message);
    } finally {
      setCreating(false);
    }
  };
  const renameMonth = async () => {
    const to = String(renamingMonth || '').trim();
    if (!to || to === data.month) { setRenamingMonth(null); return; }
    setCreating(true);
    setMonthFailure('');
    try {
      await apiMutate('plan.month.rename', { clientRow, from: data.month, to });
      setRenamingMonth(null);
      setMonth(to);
      reload();
      setJournalTick((t) => t + 1);
    } catch (error) {
      setMonthFailure(error.message);
    } finally {
      setCreating(false);
    }
  };
  // Пустой месяц — скопировать программу другого: веса становятся «было»
  const copyMonth = async (from) => {
    setCreating(true);
    setMonthFailure('');
    try {
      const src = await apiPublic('client.plan', { clientRow, month: from });
      await apiMutate('plan.save', {
        clientRow,
        month: data.month,
        blocks: (src.blocks || []).map((b) => ({
          title: b.title,
          ...(b.sourceId ? { sourceId: b.sourceId } : {}),
          ...(b.week ? { week: b.week } : {}),
          ...(b.load ? { load: b.load } : {}),
          exercises: b.exercises.map((e) => ({
            name: e.name, sets: e.sets, reps: e.reps, rpe: e.rpe, supersetGroup: e.supersetGroup,
            performers: e.performers || [], exerciseId: e.exerciseId || null, technique: e.technique || '', cardio: e.cardio || null,
            weight: '', prevWeight: e.weight || e.prevWeight || '', splitWeights: {}, splitPrev: e.splitWeights || {},
          })),
        })),
      });
      reload();
    } catch (error) {
      setMonthFailure(error.message);
    } finally {
      setCreating(false);
    }
  };

  const doneRows = (archive || planTab === 'done') && doneSessions.map((s) => {
        const source = !archive && s.sourceBlockId ? shownBlocks.find((b) => b.id === s.sourceBlockId) : null;
        const volume = sessionVolume(s);
        return (
          <DoneRow
            key={s.id}
            title={!archive && canEdit ? <BlockTitle title={s.title} onRename={(title) => renameSession(s, title)} /> : s.title}
            when={formatDate(s.startedAt || s.updatedAt)}
            done={s.done}
            planned={source ? planSets(source.exercises) : 0}
            volume={volume ? kg(volume) : ''}
            sync={<SyncMark session={s} trainerRow={!clientView && !familyRow ? clientRow : null} />}
            onOpen={familyRow ? null : () => openWorkout({ sessionId: s.id })}
          />
        );
      });

  return (
    <>
      {splitStart && <SplitStart launch={splitStart} plan={data} onClose={() => setSplitStart(null)}
        onStart={value => { setSplitStart(null); openWorkout(value); }} />}
      {arrivalBlock && <Deferred fallback={waiting}><SplitArrival clientRow={clientRow} block={arrivalBlock}
        onClose={() => setArrivalBlock(null)} onStart={(solo,id) => { setArrivalBlock(null); startBlock(arrivalBlock, solo, id); }} /></Deferred>}
      {/* Журнал тренировок — в боковом меню (решение владельца 28.09.2026:
          один журнал, а не два). Здесь — только незакрытое занятие: это
          первое, что человек должен узнать на этом экране. */}
      {journalOffline && (
        <p className="small muted plan__offline" role="status">
          Нет связи. Программа и тренировки — сохранённые на телефоне{savedAt ? ', обновлены ' + formatDate(new Date(savedAt).toISOString()) : ''}.
          {' '}Тренировку можно провести: результат сохранится здесь и уйдёт на сервер, когда появится связь.
        </p>
      )}
      {runningLine}

      {/* Пожелания клиента (FT-498) — тренеру до того, как он возьмётся
          править программу: их ради этого и пишут. Заявку на программу из
          «Программ тренера» (FT-497) назначают отсюда — открываем её месяц */}
      {clientRow && !clientView && !familyRow && !data.self && <Wishes clientRow={clientRow} trainer onAssigned={(m) => { setArchive(''); setMonth(m); }} />}

      {/* Месяцы: «+» слева — новый месяц; тап по выбранному — переименовать
          (владелец, 03.10.2026: вместо меню «Изменить программу») */}
      {(monthChips.length > 1 || canEdit) && renamingMonth === null && (
        <div className="plan__months">
          {canEdit && !archive && (
            <button type="button" className="plan__month-add" aria-label="Новый месяц" disabled={creating} onClick={addMonth}>
              <IconPlus size={18} />
            </button>
          )}
          <Chips
            items={monthChips}
            value={chipValue}
            onChange={(v) => {
              if (v && !months.includes(v)) {
                setArchive(v);
                setPlanTab('done');
                return;
              }
              setArchive('');
              if (canEdit && v === chipValue && data.month && v === data.month) { setRenamingMonth(data.month); return; }
              setMonth(v);
            }}
          />
        </div>
      )}
      {archive ? <>
        <div className="plan__tabs-row">
          <PlanTabs items={[{ value: 'done', label: 'Сделано', count: doneSessions.length, tone: 'good' }]}
            value="done" onChange={() => {}} />
        </div>
        {doneRows}
      </> : <>
      {renamingMonth !== null && (
        <form className="plan__month-rename" onSubmit={(e) => { e.preventDefault(); renameMonth(); }}>
          <input className="field__input" aria-label="Название месяца" autoFocus value={renamingMonth} maxLength={40} onChange={(e) => setRenamingMonth(e.target.value)} />
          <button type="submit" className="button button--primary" disabled={creating}>Готово</button>
          <button type="button" className="button button--ghost" onClick={() => { setRenamingMonth(null); setMonthFailure(''); }}>Отмена</button>
        </form>
      )}
      {monthFailure && <p className="small plan__failure" role="alert">{monthFailure}</p>}

      {/* Своя программа тренера («Мои тренировки») — прятать не от кого */}
      {data.canHide && !data.self && data.month && !cardShown && (
        <MonthVisibility
          month={data.month}
          hidden={isHidden}
          clientRow={clientRow}
          onChanged={reload}
        />
      )}

      {/* Сначала — какой месяц и видит ли его клиент, потом — что с этим
          месяцем делать: кнопки правки относятся к выбранному месяцу и
          стоят под ним, а не над переключателем месяцев. */}
      {data.canHide && templateTool === 'apply' && (
        <Section title="Программа из шаблона">
          <Deferred fallback={waiting}>
            <TemplateApply
              clientRow={clientRow}
              month={data.month}
              onApplied={(m) => { setTemplateTool(null); setMonth(m); reload(); }}
              onCancel={() => setTemplateTool(null)}
            />
          </Deferred>
        </Section>
      )}

      {data.canHide && templateTool === 'save' && (
        <Section title="Сохранить как шаблон">
          <Deferred fallback={waiting}>
            <SaveAsTemplate
              clientRow={clientRow}
              month={data.month}
              onDone={() => { setTemplateTool(null); setSavedTemplate(true); }}
              onCancel={() => setTemplateTool(null)}
            />
          </Deferred>
        </Section>
      )}

      {savedTemplate && (
        <p className="small muted">Шаблон сохранён — он в разделе «Библиотека» нижнего меню.</p>
      )}
      {saveState.startsWith('error:') && (
        <p className="small plan__failure" role="alert">
          Не сохранилось: {saveState.slice(6)}{' '}
          <button type="button" className="button button--ghost" onClick={() => draft && push(draft.blocks, editSeq.current)}>Повторить</button>
        </p>
      )}


      {/* Пока программа правится, текущие тренировки под редактором не
          показываем: они мешали и путали, что правится, а что нет */}
      <>
      {/* Сплит: программа одна на двоих. Кто делает упражнение и какой у
          каждого вес, задаётся внутри упражнения — снаружи этого не видно
          (FT-540: «не понял, как создавать им программу») */}
      {canEdit && (data.members || []).length > 1 && (
        <Note tone="info" icon={IconUsers}>
          Программа общая для пары: {data.members.join(' и ')}. Новую тренировку добавляйте один раз — она появится у обоих.
          Откройте упражнение: кнопки с именами — кто его делает, рядом вес каждого.
        </Note>
      )}
      {shownBlocks.length === 0 && canEdit && !templateTool && (
        <Section title={'Месяц «' + data.month + '» пуст'}>
          <Panel pad>
            <div className="plan__tools">
              <button className="button" onClick={() => { setTemplateTool('apply'); setSavedTemplate(false); }}>Из шаблона</button>
              {months.filter((m) => m !== data.month).slice(0, 1).map((m) => (
                <button className="button" key={m} disabled={creating} onClick={() => copyMonth(m)}>Скопировать «{m}»</button>
              ))}
              <button className="button button--primary" onClick={() => newBlock(null)}>Новая тренировка</button>
            </div>
          </Panel>
        </Section>
      )}
      {shownBlocks.length === 0 && !canEdit && (
        <Empty
          icon={IconPlan}
          title="Программы пока нет"
          // Без «листов»: про Google-таблицы человеку знать незачем (аудит 24.10.2026)
          text={data.note || (data.month
            ? `Программа «${data.month}» ещё не готова. Тренер составляет её в начале месяца.`
            : 'Тренер ещё не составил программу.')}
        />
      )}

      {/* Подразделы месяца — «где я», а не фильтр: утопленная дорожка
          (variant="nav", как в «Питании»). Синей заливкой остаётся один ряд —
          месяцы над ним (DESIGN-APP §6, §10; аудит 24.10.2026) */}
      {/* Программа по неделям (IDEA-7): на сколько недель, пометки, правило */}
      {canRename && !clientView && shownBlocks.length > 0 && monthWeeks(data.month) && !cardShown && (
        <MonthStatus
          month={data.month}
          blocks={shownBlocks}
          plan={wplan}
          cfg={weeksCfg}
          months={months}
          onSpread={() => setWeeksSheet('spread')}
          onSettings={() => setWeeksSheet('settings')}
        />
      )}
      {weeksSheet === 'spread' && (
        <SpreadSheet month={data.month} blocks={shownBlocks} cfg={weeksCfg} busy={weeksBusy} onClose={() => setWeeksSheet('')} onApply={spreadWeeks} />
      )}
      {weeksSheet === 'settings' && (
        <WeeksSheet
          month={data.month}
          blocks={shownBlocks}
          length={programWeeks}
          cfg={weeksCfg}
          busy={weeksBusy}
          failure={weeksFailure}
          visibility={data.canHide && !data.self && data.month && cardShown ? { hidden: isHidden, busy: visBusy, onToggle: toggleVisibility, sheet: chipValue === data.month ? '' : data.month } : null}
          onApply={applyProgram}
          onClose={() => setWeeksSheet('')}
        />
      )}
      {canRename && !clientView && weeksCfg && weeksCfg.schedule === 1 && planTab === 'all' && <Panel pad>
        <label className="field"><span className="field__label">Изменения программы вступят в силу</span><input className="field__input" type="date" min={dateKey()} value={weeksCfg.effectiveOn > dateKey() ? weeksCfg.effectiveOn : editOn} onChange={(e) => setEditOn(e.target.value)} disabled={weeksCfg.effectiveOn > dateKey()} /></label>
        <p className="small muted">Прошлые недели сохранят прежнюю программу. Очередь клиента до этой даты не изменится.</p>
      </Panel>}
      {data.nextProgram && <Note>Следующая программа начнётся {data.nextProgram.startsOn.split('-').reverse().join('.')}.</Note>}
      {wplan && planTab !== 'done' && !cardShown && <WeekStrip plan={wplan} sel={weekIndex} onSelect={setWeekSel} onEdit={canWeekEdit ? (w) => setWeekEditor(w.start) : null} />}
      {cardShown && planTab !== 'done' && (
        <WeekCard
          plan={wplan}
          sessions={sessions}
          onOpenSession={familyRow ? null : (s) => openWorkout({ sessionId: s.id })}
          tones={tones}
          sel={weekIndex}
          onSelect={setWeekSel}
          cfg={weeksCfg}
          month={data.month}
          clientRow={clientRow}
          trainer={!!clientRow}
          canEdit={canWeekEdit}
          onSettings={canRename && !clientView ? () => setWeeksSheet('settings') : null}
          onEdit={canWeekEdit ? (start) => setWeekEditor(start) : null}
          onStart={!running && !familyRow ? startBlock : null}
          onSaved={(weeks) => { setWeeksLocal({ month: data.month, weeks }); reload(); }}
        />
      )}
      {weekEditor && canWeekEdit && (
        <WeekEditor
          blocks={data.programBlocks || data.blocks}
          sessions={sessions}
          month={data.month}
          cfg={weeksCfg}
          clientRow={clientRow}
          trainer={!!clientRow}
          start={weekEditor}
          onClose={() => setWeekEditor('')}
          onSaved={(weeks) => { setWeeksLocal({ month: data.month, weeks }); setWeekEditor(''); reload(); }}
        />
      )}
      {wplan && wplan.pending.length > 0 && !choiceClosed && !clientRow && !familyRow && (
        <WeekChoice
          plan={wplan}
          month={data.month}
          clientRow={clientRow}
          onClose={() => setChoiceClosed(true)}
          // Выбор за прошлый месяц хранится у него — сюда он придёт с перечитыванием (data.prev)
          onChosen={(weeks) => { if (wplan.pendingMonth === data.month) setWeeksLocal({ month: data.month, weeks }); setChoiceClosed(true); reload(); }}
        />
      )}
      {foreignDebts.length > 0 && (
        <Section title="Перенесённые тренировки">
          <Panel pad>
            {foreignDebts.map((block) => (
              <div className="plan__done" key={'debt' + block.id}>
                <div>
                  <strong>{block.title}</strong>
                  <span>Программа «{block.month}» · не выполнена в последнем цикле</span>
                </div>
                {!running && !familyRow && <button className="button button--primary" onClick={() => startBlock(block)}>Начать</button>}
              </div>
            ))}
          </Panel>
        </Section>
      )}

      {(shownBlocks.length > 0 || doneSessions.length > 0) && (
        <div className="plan__tabs-row">
          {/* FT-791: словами, число — значком, ноль не показываем; без
              недель (прежний список) — «В очереди» */}
          <PlanTabs
            items={[
              { value: 'queue', label: week ? 'На неделе' : 'В очереди', count: queueBlocks.length },
              { value: 'done', label: 'Сделано', count: doneSessions.length, tone: 'good' },
              // Вся программа месяца: проведённые отмечены зелёным
              ...(shownBlocks.length ? [{ value: 'all', label: 'Вся программа' }] : []),
            ]}
            value={planTab}
            onChange={setPlanTab}
          />
        </div>
      )}
      {!running && !familyRow && shownBlocks.length === 0 && doneSessions.length === 0 && (
        <button className="button button--block plan__free" onClick={freeWorkout}>Свободная тренировка</button>
      )}

      {/* Пусто — гантель и одна кнопка к ближайшей тренировке недели, а не
          «В ноябре ещё нет проведённых» (FT-791) */}
      {planTab === 'done' && doneSessions.length === 0 && (() => {
        const next = queueBlocks.find((b) => !b.foreign && (!currentQueue || currentQueue.has(b.id)));
        const can = !running && !familyRow;
        return (
          <DoneEmpty
            week={!!week}
            next={next && can && (!week || week.current) ? next.title : ''}
            onStart={next ? () => startBlock(next) : null}
            onFree={can ? freeWorkout : null}
          />
        );
      })()}

      {planTab === 'done' && doneRows}

      {planTab === 'queue' && queueBlocks.length === 0 && shownBlocks.length > 0 && (
        <Empty
          icon={IconPlan}
          title={week ? week.status === 'scheduled' ? 'Программа скоро начнётся' : week.status === 'paused' ? 'Программа на паузе' : week.status === 'expired' ? 'Программа завершена' : week.status === 'empty' ? 'Неделя отдыха' : 'Все тренировки недели проведены' : 'Все тренировки месяца проведены'}
          text={week ? ['scheduled', 'paused', 'expired', 'empty'].includes(week.status) ? 'Состав программы доступен во вкладке «Вся программа».' : 'Неделя выполнена. Следующая — в полоске недель выше.' : 'Программа пройдена целиком. Выполненные — на соседней вкладке.'}
          action={week && week.status === 'paused' && week.current && canWeekEdit && weeksCfg && (weeksCfg.pauses || []).some((p) => p.from <= dateKey() && (!p.to || p.to >= dateKey())) ? (
            <>
              <button type="button" className="button button--primary" disabled={weeksBusy} onClick={resumeProgram}>{weeksBusy ? 'Возобновляю…' : 'Возобновить программу'}</button>
              {weeksFailure && <p className="small form__error" role="alert">{weeksFailure}</p>}
            </>
          ) : null}
        />
      )}

      {/* «Выбрать несколько» — из «⋯» карточки (FT-791); здесь — пока выбирают */}
      {canEdit && selectingBlocks && (planTab === 'queue' || planTab === 'all') && visibleBlocks.length > 0 && (
        <div className="plan__manage-bar">
          <button
            type="button"
            className="button button--ghost"
            onClick={() => setSelectedBlocks(selectedBlocks.size === visibleBlocks.length
              ? new Set()
              : new Set(visibleBlocks.map((block) => shownBlocks.indexOf(block))))}
          >
            {selectedBlocks.size === visibleBlocks.length ? 'Снять все' : 'Выбрать все'}
          </button>
          <button type="button" className="button" onClick={() => { setSelectingBlocks(false); setSelectedBlocks(new Set()); }}>Отмена</button>
        </div>
      )}

      {blockUndo && (
        <div className="plan__block-undo" role="status">
          <span>{blockUndo.count === 1 ? 'Тренировка удалена' : 'Тренировки удалены'}</span>
          <button type="button" className="button button--ghost" onClick={() => { commit(blockUndo.blocks); setBlockUndo(null); }}>Вернуть</button>
        </div>
      )}

      {/* Карта мышц всей программы месяца (FT-491): что нагружено и где
          пробел — тренеру при составлении, клиенту — понять замысел */}
      {planTab === 'all' && shownBlocks.length > 0 && (
        <MuscleSummary tally={tallyExercises(shownBlocks.flatMap((b) => b.exercises))} section="Мышцы программы" />
      )}

      {canEdit && planTab === 'all' && !selectingBlocks && (() => {
        const loose = looseCardio(shownBlocks);
        return <LooseCardio count={loose.length} storeKey={`c${clientRow}:${data.month}`} disabled={saveState === 'saving'} onAttach={() => commit(attachedCardio(shownBlocks, loose))} />;
      })()}

      {weekTrainer && planTab === 'queue' && !selectingBlocks && (
        <button type="button" className="plan__free-add plan__free-add--top" onClick={() => { haptic(); setLibError(''); setLibOpen(true); }}>
          <span className="plan__free-add-icon" aria-hidden="true"><IconPlus size={20} /></span>
          Добавить из библиотеки
        </button>
      )}
      {libOpen && weekTrainer && (
        <Deferred fallback={null}>
          <AddFromLibrary onClose={() => setLibOpen(false)} onPick={addFromLibrary} days={addDays7} error={libError} />
        </Deferred>
      )}
      {orderError && <p className="small form__error" role="alert">{orderError}</p>}

      {(planTab === 'queue' || planTab === 'all') && <div className={'plan__blocks' + (selectingBlocks ? ' plan__blocks--selecting' : '')} ref={blocksRef}>{grouped
        ? (
          <WeekSections
            blocks={visibleBlocks}
            length={programWeeks}
            canEdit={canEdit && !selectingBlocks}
            current={week ? week.week : 0}
            disabled={saveState === 'saving'}
            renderBlock={(block) => renderBlock(block)}
            onJoin={(head) => commit(joinedSession(shownBlocks, head))}
            onSplit={(group) => commit(splitSession(shownBlocks, group))}
            onLoad={(w, load) => commit(withWeekLoad(shownBlocks, w, load))}
            onCopyWeek={(from, to) => commit(copiedWeek(shownBlocks, from, to))}
            addSlot={(w, label) => (
              <Deferred fallback={null} key={'add' + w}>
                <AddBlock label={label} primary={label === 'Новая тренировка'} busy={saveState === 'saving'} onAdd={(made) => newBlock(made, w)} />
              </Deferred>
            )}
          />
        )
        : planTab === 'all'
          ? <SessionGroups blocks={visibleBlocks} renderBlock={(block) => renderBlock(block)} canEdit={canEdit && !selectingBlocks} disabled={saveState === 'saving'}
            onJoin={(head) => commit(joinedSession(shownBlocks, head))} onSplit={(group) => commit(splitSession(shownBlocks, group))} />
          : visibleBlocks.map((block) => renderBlock(block))}</div>}

      {/* Свободная тренировка — без программы: что делал, то и записал.
          Появится в «Сделано» этого месяца. С 14.11.2026 — подписанная
          кнопка под списком, а не круглая «+» в строке вкладок (макет
          program-settings-mockup.html, вариант А) */}
      {!running && !familyRow && !selectingBlocks && (shownBlocks.length > 0 || doneSessions.length > 0) && !(planTab === 'done' && doneSessions.length === 0) && (
        <button type="button" className="plan__free-add" onClick={() => { haptic(); freeWorkout(); }}>
          <span className="plan__free-add-icon" aria-hidden="true"><IconPlus size={20} /></span>
          Свободная тренировка
        </button>
      )}

      {/* Лист техники упражнения и «⋯» тренера (FT-791) */}
      {techSheet && <ExerciseSheet ex={techSheet} onClose={() => setTechSheet(null)} />}
      {blockMenu && (
        <BlockMenu
          title={blockMenu.block.title}
          onClose={() => setBlockMenu(null)}
          onRename={() => { const key = blockMenu.block.id || blockMenu.bi; setRenameAsk((prev) => ({ ...prev, [key]: (prev[key] || 0) + 1 })); }}
          onCopy={() => copyBlocks([blockMenu.bi])}
          onRemove={shownBlocks.length > 1 ? () => removeBlocks([blockMenu.bi]) : null}
          onSelect={() => { setSelectingBlocks(true); setSelectedBlocks(new Set([blockMenu.bi])); setOpenBlocks({}); }}
        />
      )}

      {selectingBlocks && selectedBlocks.size > 0 && (
        <div className="plan__block-actions" role="toolbar" aria-label="Действия с выбранными тренировками">
          <span>Выбрано: {selectedBlocks.size}</span>
          <button type="button" className="button" onClick={() => copyBlocks([...selectedBlocks])}><IconCopy size={16} />Копировать</button>
          {/* Удаление обратимо («Вернуть» ниже) — мягкая опасная .button.danger;
              класса button--danger в стилях не было (аудит 24.10.2026) */}
          <button type="button" className="button danger" disabled={shownBlocks.length - selectedBlocks.size < 1} onClick={() => removeBlocks([...selectedBlocks])}><IconTrash size={16} />Удалить</button>
        </div>
      )}

      {/* «+» под последней тренировкой: из шаблонов тренировок или новая;
          в разделах недель — свой «+» у каждой недели */}
      {canEdit && (planTab === 'queue' || planTab === 'all') && shownBlocks.length > 0 && !grouped && (
        <Deferred fallback={null}>
          <AddBlock onAdd={newBlock} busy={saveState === 'saving'} />
        </Deferred>
      )}
      {canEdit && planTab === 'all' && shownBlocks.length > 0 && !templateTool && (
        <button className="button button--block plan__as-template" onClick={() => { setTemplateTool('save'); setSavedTemplate(false); try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (_) { /* старый браузер */ } }}>
          Сохранить как шаблон
        </button>
      )}

      {totalExercises > 0 && !familyRow && (
        <p className="small muted" style={{ marginTop: 22, textAlign: 'center' }}>
          Откройте тренировку, чтобы записывать подходы и рабочие веса
        </p>
      )}

      {/* «Программы тренера» (FT-497) — перед пожеланием: выбрать готовую
          и попросить тренера. Клиенту с тренером и тренеру «глазами
          клиента»; без тренера, у семьи и в «Моих тренировках» — нет */}
      {(!clientRow || clientView) && !familyRow && !data.self && (
        <Deferred fallback={null}>
          <ProgramsSection clientRow={clientRow} clientView={clientView} onOpenAll={() => { captureScreen(); setShowcase(true); }} />
        </Deferred>
      )}

      {/* Пожелание тренеру своими словами (FT-498) — клиенту, в конце
          программы: прочитал, что предстоит, — тут же можно попросить
          поменять. В «глазами клиента» и у семьи — нет: писать за другого
          нельзя */}
      {!clientRow && !familyRow && !data.self && !trainerChat && <Wishes />}
      </>
      </>}
    </>
  );

  // Одна тренировка программы — в «Очереди» и во «Всей программе». Функция
  // объявлена после return, чтобы видеть всё состояние экрана
  function renderBlock(block) {
        const past = pastOf.get(block) || [];
        const bi = shownBlocks.indexOf(block);
        const editHere = canEdit && !made0(planTab);
        // Ключ — по месту в месяце: переименование не сворачивает тренировку
        const blockKey = planTab + ':' + (bi >= 0 ? bi : block.id);
        const open = !!openBlocks[blockKey];
        // Правка — только кнопкой «Править», не любым раскрытием (FT-791):
        // тренер не правит случайно
        const editing = editHere && openBlocks[blockKey] === 'edit';
        const picked = selectedBlocks.has(bi);
        const row = rowOf.get(block);
        // Тренер в карточке клиента: «Провести» среди своих кнопок вместо
        // большой «Начать»; в «Моих тренировках» тренер — сам себе клиент
        const trainerView = !!clientRow && !clientView && !data.self;
        const canStart = !running && !familyRow && (!week || week.current) && (!currentQueue || currentQueue.has(block.id));
        const day = week && row && row.day ? dayLabel(week.start, row.day) : null;
        const tools = editHere && !selectingBlocks;
        const movable = tools && grouped && programWeeks > 1
          ? <MoveWeekTool block={block} length={programWeeks} here={block.week || 1} onMove={(w) => commit(movedToWeek(shownBlocks, block, w))} />
          : tools && canWeekEdit && cardShown && week && week.editable !== false && planTab === 'queue'
            ? <MoveButton onClick={() => setWeekEditor(week.start)} />
            : null;
        const setOpen = (value) => setOpenBlocks((prev) => ({ ...prev, [blockKey]: value }));
        const titleNode = canEdit
          ? <BlockTitle title={block.title} request={renameAsk[block.id || bi] || 0} onRename={(v) => renameBlock(block, v)} />
          : block.title;

        return (
        // Тренировку — удержанием вверх или вниз (владелец, 03.10.2026).
        // Не из правки упражнений внутри: там своё перетаскивание
        <PlanBlockSwipe
          key={(block.id && keyAlias.current[block.id]) || block.id || 'new' + bi}
          enabled={canEdit && !selectingBlocks && shownBlocks.length > 1}
          block={block}
          index={bi}
          done={past.length > 0}
          onDelete={() => removeBlocks([bi])}
        >
        <div
          className="plan__block"
          data-picked={picked ? '' : undefined}
          role={selectingBlocks ? 'checkbox' : undefined}
          aria-checked={selectingBlocks ? picked : undefined}
          tabIndex={selectingBlocks ? 0 : undefined}
          onClick={selectingBlocks ? () => setSelectedBlocks((current) => {
            const next = new Set(current);
            if (next.has(bi)) next.delete(bi); else next.add(bi);
            return next;
          }) : undefined}
          onKeyDown={selectingBlocks ? (event) => {
            if (event.key !== ' ' && event.key !== 'Enter') return;
            event.preventDefault();
            event.currentTarget.click();
          } : undefined}
          // Проведённые стоят на месте: их не тащат и между ними не ставят —
          // переставляются только оставшиеся, на свои же места
          data-done={past.length || (!canEdit && !weekMovable(block)) ? '' : undefined}
          onPointerDown={(canEdit || weekMovable(block)) && !selectingBlocks && !past.length ? (e) => {
            if (e.target.closest && e.target.closest('.plan-inline, input, textarea, select, .pc-strip')) return;
            if (!canEdit) {
              // Неделя по датам: порядок занятий правкой недели, а не списком программы
              const shown = visibleBlocks.filter((b) => !(pastOf.get(b) || []).length && weekMovable(b));
              holdToReorder(e, {
                row: e.currentTarget,
                rows: () => (blocksRef.current ? [...blocksRef.current.querySelectorAll('.plan__block:not([data-done])')] : []),
                onDrop: (from, to) => {
                  const order = [...shown];
                  const [moved] = order.splice(from, 1);
                  order.splice(to, 0, moved);
                  reorderWeek(order);
                  setOpenBlocks({});
                },
              });
              return;
            }
            // В разделах недель порядок экрана — по неделям: перетащенная в
            // другую неделю тренировка получает неделю соседа (FT-775)
            // Внеплановые скрыты и в порядке не участвуют: индексы DOM совпадают со списком
            const planned = shownBlocks.filter((b) => !isOnce(b));
            const displayed = grouped ? weekOrder(planned, programWeeks) : planned;
            const movable = displayed.filter((b) => !(pastOf.get(b) || []).length);
            holdToReorder(e, {
              row: e.currentTarget.closest('.plan__block-swipe') || e.currentTarget,
              rows: () => (blocksRef.current ? [...blocksRef.current.querySelectorAll('[data-block]:not([data-done])')] : []),
              onDrop: (from, to) => {
                // Переставили среди оставшихся — в месяце они занимают те же места
                const order = [...movable];
                const neighbour = order[to];
                const [moved] = order.splice(from, 1);
                const placed = grouped && neighbour && neighbour !== moved ? movedToWeek([moved], moved, neighbour.week || 1)[0] : moved;
                order.splice(to, 0, placed);
                const slots = displayed.map((b, k) => (movable.includes(b) ? k : -1)).filter((k) => k >= 0);
                const next = [...displayed];
                slots.forEach((at, k) => { next[at] = order[k]; });
                // Занятие (FT-788): вынесенная выходит из него, брошенная внутрь — входит
                commit([...regroupedAfterMove(next, placed, followerOf(displayed, moved), !moved.with), ...shownBlocks.filter(isOnce)]);
                setOpenBlocks({});
              },
            });
          } : undefined}
        >
        {selectingBlocks && <span className={'plan__block-pick' + (picked ? ' is-on' : '')} aria-hidden="true">{picked && <IconCheck size={17} />}</span>}
        {/* Карточка тренировки (FT-791, макет workout-card-mockup.html) */}
        <section className={'section enter plan-card' + (tones && slotClass(tones.get(block.title)) ? ' ' + slotClass(tones.get(block.title)) : '')}>
          <div className="pc-card">
            <CardHead
              day={day}
              slot={tones && typeof tones.get(block.title) === 'number' ? { cls: slotClass(tones.get(block.title)), letter: slotLetter(tones.get(block.title)) } : null}
              title={planTab === 'all' && past.length
                // Во «Всей программе» проведённая — зелёной галочкой
                ? <span className="plan__title-done"><IconCheck size={18} aria-label="Проведена" />{titleNode}</span>
                : titleNode}
              exercises={block.exercises}
              onMenu={tools ? () => setBlockMenu({ block, bi }) : null}
              note={week && planTab === 'queue' && row && (row.missed
                ? <span className="plan__week-debt">не выполнена</span>
                : row.carried && row.done === 0
                  ? <span className="plan__week-debt">долг с цикла {week.n - 1}</span>
                  : isOnce(block) ? <span className="plan__week-debt plan__once">внеплановая</span> : null)}
            />
            {/* Какие мышцы в работе (FT-491) — с первого взгляда ясно, что за день */}
            <CardMuscles exercises={block.exercises} />
            <ExerciseStrip exercises={block.exercises} onOpen={(ex) => setTechSheet(ex)} />
            {/* Веса живут в журнале, а не в программе: здесь «эту тренировку
                ты уже провёл» и прямая дорога к тому, с чем провёл */}
            {past.length > 0 && (
              <DoneLine
                when={formatDate(past[0].updatedAt)}
                sets={past[0].done}
                volume={sessionVolume(past[0]) ? kg(sessionVolume(past[0])) : ''}
                times={past.length}
                onOpen={familyRow ? null : () => openWorkout({ sessionId: past[0].id })}
              />
            )}
            {canStart && !trainerView && <StartButton first={clientRow || clientView ? undefined : 'workout'} onStart={() => startBlock(block)} />}
            {(tools || (trainerView && canStart)) && (
              <TrainerTools
                editing={editing}
                onEdit={tools ? () => setOpen(editing ? false : 'edit') : null}
                move={movable}
                onStart={trainerView && canStart ? () => data.members?.length > 1 ? setArrivalBlock(block) : startBlock(block) : null}
              />
            )}
            {!editing && <MoreToggle open={open} onToggle={() => setOpen(!open)} />}
            {open && !editing && (
              <CardExercises exercises={block.exercises} members={data.members} me={data.me} onOpen={(ex) => setTechSheet(ex)} />
            )}
            {editing && (
              <div className="pc-edit">
                <Deferred fallback={<p className="small muted">Открываю правку…</p>}>
                  <BlockEdit
                    block={block}
                    members={data.members || []}
                    clientRow={clientRow && !clientView ? clientRow : 0}
                    canRemove={shownBlocks.length > 1}
                    onChange={(exercises) => commit(shownBlocks.map((b, k) => (k === bi ? { ...b, exercises } : b)))}
                    onRemove={() => commit(removedBlocks(shownBlocks, [bi]))}
                    // Перенесли историю (HistoryMove) — «Было» и веса заново с сервера
                    onHistoryMoved={() => reload()}
                  />
                </Deferred>
              </div>
            )}
          </div>
        </section>
        </div>
        </PlanBlockSwipe>
        );
  }
}

/** Правка в развёрнутой тренировке — во «Очереди» и во «Всей программе» */
function made0(tab) { return tab === 'done'; }

/** «Октябрь 2026» → «Ноябрь 2026»; не разобрали — '' */
function monthAfter(label) {
  const names = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
    'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
  const m = String(label || '').match(/^(\S+)\s+(\d{4})$/);
  const k = m ? names.indexOf(m[1]) : -1;
  if (k < 0) return '';
  return k === 11 ? names[0] + ' ' + (Number(m[2]) + 1) : names[k + 1] + ' ' + m[2];
}

/**
 * Название тренировки, которое переименовывают тапом: кнопка → поле.
 * Enter или уход из поля — сохранить, Escape — оставить как было. Пока
 * сервер отвечает, видно уже новое название
 */
function BlockTitle({ title, onRename, request = 0 }) {
  const [value, setValue] = useState(null); // null — не правится
  const [saving, setSaving] = useState('');
  const [failure, setFailure] = useState('');
  const done = useRef(false);
  // «Переименовать» из «⋯» карточки (FT-791) — каждый новый номер открывает поле
  useEffect(() => {
    if (!request) return;
    done.current = false;
    setValue(title);
  }, [request]);
  const finish = async (save) => {
    if (done.current) return;
    done.current = true;
    const next = String(value || '').trim();
    setValue(null);
    if (!save || !next || next === title) return;
    setSaving(next);
    setFailure('');
    try { await onRename(next); } catch (error) { setFailure(error.message || 'Не сохранилось'); }
    setSaving('');
  };
  if (value !== null) {
    return (
      <input
        className="field__input plan__title-input"
        autoFocus
        value={value}
        maxLength={160}
        aria-label="Название тренировки"
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => finish(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); finish(true); }
          if (e.key === 'Escape') finish(false);
        }}
      />
    );
  }
  return (
    <>
      <button
        type="button"
        className="plan__title-tap"
        disabled={!!saving}
        aria-label={'Переименовать: ' + title}
        onClick={() => { done.current = false; setValue(title); haptic(); }}
      >
        {saving || title}
      </button>
      {failure && <span className="small plan__title-error">{failure}</span>}
    </>
  );
}

/** Заготовка свободной тренировки — как в журнале (Workout.jsx) */
const FREE_BLOCK = { title: 'Свободная тренировка', exercises: [{ name: 'Первое упражнение', sets: 3 }] };

/** Свайп живёт вокруг карточки, а удержание переставляет эту же обёртку. */
function PlanBlockSwipe({ enabled, block, index, done, onDelete, children }) {
  if (!enabled) return children;
  return (
    <SwipeRow
      className="plan__block-swipe"
      data-block={index}
      data-done={done ? '' : undefined}
      label={'Удалить тренировку «' + block.title + '»'}
      onDelete={onDelete}
    >
      {children}
    </SwipeRow>
  );
}

/**
 * Где занятие (FT-566): ещё только на телефоне, не принято сервером или
 * только что ушло. Обычное занятие с сервера — без пометки.
 */
function SyncMark({ session: s, trainerRow }) {
  if (priceSkipped(trainerRow, s.id)) return <span className="plan__sync plan__sync--problem">{priceWarning}</span>;
  if (s.local === 'conflict') return <span className="plan__sync plan__sync--problem">Не отправлено: тренировку изменили на другом устройстве. Откройте, чтобы выбрать версию.</span>;
  if (s.local === 'error') return <span className="plan__sync plan__sync--problem">Не отправлено: {s.localError || 'сервер не принял тренировку'}. Откройте, чтобы исправить.</span>;
  if (s.local) return <span className="plan__sync">Сохранено на телефоне · отправится, когда появится связь</span>;
  if (justSynced(s.id)) return <span className="plan__sync plan__sync--done">Синхронизировано</span>;
  return null;
}

/** «Октябрь 2026» — название следующего месяца */
function nextMonthLabel() {
  const names = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
    'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];

  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);

  return names[next.getMonth()] + ' ' + next.getFullYear();
}

/**
 * Скрыть месяц от клиента или вернуть его.
 *
 * Листы копятся годами: старые программы, месяцы без занятий, программа на
 * отпуск. Удалять их жалко — в них история, — а клиенту показывать незачем.
 * Раньше выбор был только такой: либо всё это у него в приложении, либо
 * лист удалён насовсем.
 *
 * Скрытие — отметка на сервере: программы с 25 сентября в таблицах не
 * живут, и вкладки там больше не прячутся.
 *
 * Только у тренера: сервер не пустит клиента в это действие по роли, но и
 * кнопки у него нет — решение, какие месяцы показывать, принимает не он.
 */
function MonthVisibility({ month, hidden, clientRow, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);

  const toggle = async () => {
    setBusy(true);
    setFailure(null);
    haptic();

    try {
      await apiMutate('plan.month.visibility', { clientRow, month, hidden: !hidden });
      onChanged();
    } catch (err) {
      setFailure(err);
    } finally {
      setBusy(false);
    }
  };

  // Одной строкой (QA 20.10.2026): панель с абзацем и кнопкой во всю ширину
  // занимала четверть первого экрана ради редкого действия.
  // С названием листа (FT-762, 26.10.2026): листа текущего месяца нет —
  // выбран чип «Октябрь 2026», а программа и эта строка — последнего листа
  // («Октябрь 2025»). Без названия тренер скрыл «Октябрь 2025», думая, что
  // прячет октябрь этого года
  return (
    <div className={'plan__visibility' + (hidden ? ' plan__visibility--hidden' : '')}>
      <span className="plan__visibility-text">
        {'Лист «' + month + '» ' + (hidden ? 'скрыт от клиента' : 'виден клиенту')}
        <span className="plan__visibility-note">{hidden ? ' · останется у вас со всем содержимым' : ''}</span>
      </span>
      <button type="button" className="button button--ghost" onClick={toggle} disabled={busy}>
        {busy ? 'Меняю…' : hidden ? 'Показать клиенту' : 'Скрыть от клиента'}
      </button>
      {failure && (
        <Note tone="critical" icon={IconAlert}>
          {failure.message || 'Не получилось изменить видимость месяца'}
        </Note>
      )}
    </div>
  );
}

/* ==================================================================
 * Прогресс и замеры
 * ================================================================== */

/**
 * Прогресс и замеры — один экран и один поход на сервер.
 *
 * Данные лежат в трёх действиях: client.progress считает дельты и рост
 * рабочих весов, client.measurements отдаёт сами замеры и канонический
 * список показателей, client.nutrition — анкету, из которой нужна одна
 * цель: без неё изменение веса нечем оценить. Спрашивать их по очереди
 * нельзя: у Apps Script платит время сам факт обращения, и три запроса —
 * это три паузы подряд, а не втрое больше данных. Поэтому все действия
 * уезжают одним пакетом.
 *
 * Отказ одного действия не роняет экран: пакет отвечает по каждому
 * отдельно, и того, что доехало, хватает на большую часть страницы.
 * Незаполненная анкета — не отказ, а обычное состояние: экран тогда
 * показывает изменения без окраски.
 */
function useProgressBundle(clientRow, familyRow = null) {
  const [state, setState] = useState({ loading: true, data: null, error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    const params = { ...(clientRow ? { clientRow } : {}), ...(familyRow ? { familyRow } : {}) };

    setState({ loading: true, data: null, error: null });

    // Питание члена семьи не показываем — и не спрашиваем: сервер его
    // всё равно не отдаст, а цель без анкеты просто не окрасит изменения.
    apiBatch([
      { action: 'client.progress', params },
      { action: 'client.measurements', params },
      ...(familyRow ? [] : [{ action: 'client.nutrition', params }]),
    ])
      .then((res) => {
        if (!alive) return;

        const progress = res['client.progress'];
        const measurements = res['client.measurements'];
        const nutrition = res['client.nutrition'];
        const okProgress = progress && progress.ok;
        const okMeasurements = measurements && measurements.ok;

        // Показывать нечего только когда не удалось ничего
        if (!okProgress && !okMeasurements) {
          setState({
            loading: false,
            data: null,
            error: (progress && progress.error)
              || (measurements && measurements.error)
              || new Error('Сервер не ответил.'),
          });
          return;
        }

        // Замеры, записанные без связи (FT-566, этап 2), — сразу в таблицах
        // и изменениях, как будто сервер их уже принял. Семье — только
        // серверное: записывать за неё нельзя
        return (familyRow ? Promise.resolve([]) : localWrites(clientRow, 'measure').catch(() => []))
          .then((pending) => {
            if (!alive) return;
            const merged = okMeasurements || pending.length ? withLocalMeasures(okMeasurements ? measurements.data : null, pending) : null;
            setState({
              loading: false,
              error: null,
              data: {
                // Изменения по сериям — те же, что пересчитаны с телефонными
                progress: okProgress
                  ? (pending.length && merged ? { ...progress.data, series: merged.series } : progress.data)
                  : null,
                measurements: merged,
                pending: pending.length,
                // Без анкеты — цель, поставленная тренером (FT-787)
                goal: (nutrition && nutrition.ok && nutrition.data
                  && ((nutrition.data.survey && nutrition.data.survey.goal)
                    || (nutrition.data.prefill && nutrition.data.prefill.goal))) || null,
              },
            });
          });
      })
      .catch((error) => {
        if (alive) setState({ loading: false, data: null, error });
      });

    return () => { alive = false; };
  }, [clientRow, familyRow, attempt]);

  // Замеры с телефона ушли на сервер или добавились — перечитать
  useEffect(() => onWritesChange(() => setAttempt((n) => n + 1)), []);

  return { ...state, reload: () => setAttempt((n) => n + 1) };
}

// familyRow — показатели члена семьи: смотреть можно, записывать замер — нет
// self — «Мои тренировки» тренера: шаги подключаются с его телефона, как у клиента
// Без «Плюса» график «Динамика» — за столько дней (FT-767)
const CHART_FREE_DAYS = 92;

export function Progress({ clientRow, clientView = false, familyRow = null, self = false }) {
  const { loading, data, error, reload } = useProgressBundle(clientRow, familyRow);
  // График за всё время — в «Плюсе» (FT-767); без него — последние 3 месяца.
  // Тренеру в карточке клиента — всегда целиком. Данные не режутся: итоги и
  // таблица изменений считаются по всем замерам
  const rights = useRights();
  const chartGate = clientRow && !self ? 'open' : gate('progressCharts', rights);
  const [field, setField] = useState('Вес');
  // Изменение за всё время или с прошлого замера: первое отвечает «куда я
  // пришёл», второе — «что дала последняя неделя-две»
  const [period, setPeriodState] = useState(savedPeriod);
  const setPeriod = (value) => { setPeriodState(value); savePeriod(value); };
  // Вкладка ленты (11.11.2026): главное — запись замера и карточка веса —
  // над вкладками, остальное по темам. У семьи «Активности» нет — там пусто
  const [tabState, setTabState] = useState(savedProgressTab);
  const setTab = (value) => { setTabState(value); saveProgressTab(value); };
  const tabs = familyRow ? PROGRESS_TABS.filter((t) => t.value !== 'activity') : PROGRESS_TABS;
  const tab = tabs.some((t) => t.value === tabState) ? tabState : 'body';
  // Переключение вкладок как в iOS (12.11.2026): панель въезжает со стороны
  // выбранной вкладки, экран не прыгает. Вкладки липнут к верху; если они
  // прилипли (ушли за край), новая панель открывается с начала — под ними
  const [dir, setDir] = useState(0);
  const tabsAnchor = useRef(null);
  const tabsBar = useRef(null);
  const pendingScroll = useRef(null);
  const switchTab = (value) => {
    if (value === tab) return;
    const order = tabs.map((t) => t.value);
    setDir(order.indexOf(value) > order.indexOf(tab) ? 1 : -1);
    const anchor = tabsAnchor.current;
    const bar = tabsBar.current;
    if (anchor && bar && typeof window !== 'undefined') {
      const stick = parseFloat(window.getComputedStyle(bar).top) || 0;
      const docTop = anchor.getBoundingClientRect().top + window.scrollY;
      if (window.scrollY > docTop - stick) pendingScroll.current = docTop - stick;
    }
    haptic();
    setTab(value);
  };
  useLayoutEffect(() => {
    if (pendingScroll.current === null) return;
    window.scrollTo(0, pendingScroll.current);
    pendingScroll.current = null;
  }, [tab]);
  const pane = (id) => ({
    className: 'progress__pane' + (id === tab ? ' is-active' + (dir > 0 ? ' from-right' : dir < 0 ? ' from-left' : '') : ''),
    'aria-hidden': id === tab ? undefined : true,
    'data-pane': id,
  });
  // Таблицы и графики по каждому замеру — по кнопке, не в ленте (12.11.2026)
  const [allMeasures, setAllMeasures] = useState(false);
  const [allLifts, setAllLifts] = useState(false);
  const [allHealth, setAllHealth] = useState(false);

  // Форма нового замера. Открыта или нет — состояние экрана, а не данных:
  // после записи закрывается сама и просит перечитать замеры.
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(null);
  // Правка замера — перенос даты или удаление: { from, values, sheetName }
  const [moving, setMoving] = useState(null);

  // «Вес» и «Замеры» из «+» нижнего меню (quick-actions.js): открыть форму
  // и подвести к ней экран. Каждый запрос — новый объект: форма могла быть
  // уже открыта, а экран — уйти от неё прокруткой
  const [quick, setQuick] = useState(null); // { kind: 'weight' | 'measure' }
  const openForm = (kind) => () => {
    if (loading) return false;
    if (!error) {
      setAdded(null);
      setAdding(true);
      setQuick({ kind });
      setTab('body');
    }
    return true;
  };
  const quickHere = !familyRow && (!clientRow || clientView);
  useQuickRequest('weight', openForm('weight'), quickHere);
  useQuickRequest('measure', openForm('measure'), quickHere);

  if (loading) return <Loading rows={3} />;
  if (error) return <ErrorState error={error} onRetry={reload} />;

  const progress = data.progress;
  const measurements = data.measurements;
  const goal = data.goal;

  // Оба действия читают одни и те же листы «Показатели» и в одном
  // порядке, поэтому дельты ложатся на замеры по позиции серии.
  const measureSeries = (measurements && measurements.series) || [];
  const progressSeries = (progress && progress.series) || [];
  const base = measureSeries.length ? measureSeries : progressSeries;

  const series = base.map((s, i) => {
    const total = (progressSeries[i] && progressSeries[i].deltas) || s.deltas || {};
    return {
      label: s.label || '',
      rows: s.rows || [],
      // С прошлого замера — по тем же показателям, что и итог
      deltas: period === 'last' ? recentDeltas(s.rows || [], Object.keys(total)) : total,
    };
  });

  const lifts = (progress && progress.lifts) || [];
  const strength = (progress && progress.strength) || null;
  const grew = lifts.filter((l) => l.delta > 0);
  const hasRows = series.some((s) => s.rows.length > 0);
  const canEditMeasures = !familyRow && !clientView;

  // Замер вносят с телефона сразу после весов, поэтому вход в форму стоит
  // первым на экране, а не под таблицами: до низа в этот момент не листают.
  const addMeasure = !canEditMeasures ? null : adding
    ? (
      <Section title="Новый замер">
        <MeasureForm
          fields={measureFields(measurements, series)}
          series={series.map((x, i) => ({
            label: x.label,
            sheetName: (measurements && measurements.series && measurements.series[i]
              && measurements.series[i].sheetName) || '',
          }))}
          clientRow={clientRow}
          reveal={quick}
          onSaved={(result) => { setAdding(false); setQuick(null); setAdded(result); reload(); }}
          onCancel={() => { setAdding(false); setQuick(null); }}
        />
      </Section>
    )
    : (
      // Кнопка без карточки вокруг: карточка ради одной кнопки — рамка без
      // содержания, и она слипалась с итогом ниже
      <div className="progress__add">
        {added && (
          <Note tone="good" icon={IconRuler}>
            {added.local
              ? 'Нет связи — замер за ' + formatDate(added.date) + ' сохранён на телефоне и отправится, когда появится связь.'
              : added.replaced
                ? 'Замер за ' + formatDate(added.date) + ' обновлён.'
                : 'Замер за ' + formatDate(added.date) + ' записан.'}
          </Note>
        )}
        {!added && data.pending > 0 && (
          <Note icon={IconRuler}>
            {data.pending === 1 ? 'Один замер' : 'Замеров: ' + data.pending} — на телефоне, отправится, когда появится связь.
          </Note>
        )}
        <button className="button button--primary button--block" onClick={() => { setAdded(null); setAdding(true); }}>
          Записать замер
        </button>
      </div>
    );

  // Пустой «Прогресс» (нет замеров и весов, например «Мои тренировки» тренера)
  // рисуется теми же вкладками: пустые состояния — внутри «Тела» и «Силы» (12.11.2026)

  // Одна метрика за раз. Вес и обхваты живут в разных диапазонах: на общей
  // оси линия веса прижмётся к низу, а двух шкал на графике быть не должно.
  const fields = measureFields(measurements, series);
  const weightPoints = ((series[0] && series[0].rows) || [])
    .filter((r) => r['Вес'] !== null && r['Вес'] !== undefined)
    .map((r) => ({ x: r.date, y: r['Вес'] }));
  const available = fields.filter((f) =>
    series.some((s) => s.rows.some((r) => r[f] !== null && r[f] !== undefined))
  );

  const activeField = available.indexOf(field) !== -1 ? field : available[0];
  const unit = activeField === 'Вес' ? ' кг' : ' см';

  const chartSeries = series.map((s) => ({
    label: s.label || 'Замеры',
    points: s.rows
      .filter((r) => r[activeField] !== null && r[activeField] !== undefined)
      .map((r) => ({ x: r.date, y: r[activeField] })),
  }));
  const chartFrom = chartGate === 'open' ? '' : new Date(Date.now() - CHART_FREE_DAYS * 86400000).toISOString().slice(0, 10);
  const chartShown = chartFrom
    ? chartSeries.map((s) => ({ ...s, points: s.points.filter((p) => String(p.x).slice(0, 10) >= chartFrom) }))
    : chartSeries;
  const chartCut = !!chartFrom && chartSeries.some((s, i) => s.points.length > chartShown[i].points.length);

  // Ведущая серия — первая: у сольного клиента она единственная, у
  // сплит-пары крупная цифра всё равно может быть только чья-то одна.
  const points = (chartSeries[0] && chartSeries[0].points) || [];
  const last = points.length ? points[points.length - 1] : null;
  const first = points.length > 1 ? (period === 'last' ? points[points.length - 2] : points[0]) : (points[0] || null);
  const change = points.length > 1 ? Math.round((last.y - first.y) * 10) / 10 : null;

  const facts = [
    change !== null
      ? {
          label: 'Изменение',
          value: <Delta value={change} suffix={unit} aim={measureAim(activeField, goal)} />,
        }
      : null,
    lifts.length
      ? { label: 'Веса выросли', value: grew.length + ' из ' + lifts.length }
      : (points.length ? { label: 'Всего замеров', value: formatNumber(points.length) } : null),
  ].filter(Boolean);

  const hasDeltas = series.some((s) => Object.keys(s.deltas).length > 0);

  // Период изменений: «за всё время» или «с прошлого замера». Меняет
  // таблицу изменений и «Изменение» в карточке веса; стоит дорожкой в шапке
  // таблицы, а не синим рядом над карточкой — на экране было три
  // переключателя подряд (аудит 24.10.2026). График от него не зависит
  const periodChoice = series.some((s) => s.rows.length > 1) && (
    <Segmented
      track
      label="Изменения за период"
      items={[{ value: 'all', label: 'За всё время' }, { value: 'last', label: 'С прошлого замера' }]}
      value={period}
      onChange={setPeriod}
    />
  );

  return (
    <>
      {!familyRow && <GoalBanner clientRow={clientRow} clientView={clientView || self} section="progress" />}
      {/* «Мой путь» — главное за всё время над вкладками (этап 1, 20.11.2026) */}
      <JourneyCard journey={progress && progress.journey} rows={(series[0] && series[0].rows) || []} lifts={lifts} />
      {/* Форма замера открыта — над вкладками, к ней подъезжает экран */}
      {adding && addMeasure}

      {/* «Разбор дня» (FT-738): у клиента — на «Обзоре», тренеру — здесь */}
      {!familyRow && (self || (clientRow && !clientView)) && <DayCard clientRow={clientRow} mine={self} />}

      <div ref={tabsAnchor} aria-hidden="true" />
      <div className="progress__tabs" ref={tabsBar}>
        <Segmented glide label="Раздел прогресса" items={tabs} value={tab} onChange={switchTab} />
      </div>

      {/* Три панели всегда в DOM (12.11.2026): переключение без загрузки заново и
          без прыжка — неактивные скрыты, но сохраняют ширину для графиков */}
      <div className="progress__panes">
      <div {...pane('body')}>
      {/* Тело картинками: вес линией, у каждого замера свой маленький график; таблицы — «Все замеры» */}
      {/* Общий переключатель периода для веса и замеров (FT-782, владелец 12.11.2026);
          тот же выбор, что был у таблицы «Изменения по замерам» */}
      {/* Период — маленькими кнопками в карточке замеров (макет 20.11.2026) */}
      {hasRows && <WeightCard points={weightPoints} aim={measureAim('Вес', goal)} period={period} />}
      {hasRows && <MeasuresCard rows={(series[0] && series[0].rows) || []} fields={fields} aimOf={(f) => measureAim(f, goal)} period={period}
        onPeriod={(v) => { haptic(); setPeriod(v); }}
        open={allMeasures} onAll={() => { haptic(); setAllMeasures((v) => !v); }} />}
      {/* «Записать замер» — внизу «Тела», как в макете (20.11.2026) */}
      {hasRows && !adding && addMeasure}
      {!hasRows && (
        <Empty icon={IconRuler} title="Замеров пока нет"
          text="Запишите вес или обхваты — здесь появится линия веса и изменения на фигуре."
          action={!familyRow && !adding ? <button className="button button--primary" onClick={() => { haptic(); openForm('measure')(); }}>Записать первый замер</button> : null} />
      )}
      {hasRows && allMeasures && <>

      {/* Выбор показателя — прямо над графиком, который он переключает:
          сверху, над итогом, он читался как отдельный фильтр экрана */}
      {available.length > 1 && (
        <div className="progress__fields">
          <Chips items={available} value={activeField} onChange={setField} />
        </div>
      )}

      {hasRows && (
        <Section title="Динамика" note={(chartFrom ? 'за 3 месяца,' : 'по датам замеров,') + unit}>
          <Panel pad>
            <LineChart series={chartShown} unit={unit} />
            {chartCut && chartGate === 'plus' && (
              <button type="button" className="plus-more" onClick={() => openPlusOffer('progressCharts')}>
                <span>Весь путь с первого замера</span> <PlusBadge />
              </button>
            )}
          </Panel>
        </Section>
      )}

      {hasDeltas && (
        <Section title="Изменения по замерам" note={period === 'last' ? 'от прошлого замера к последнему' : 'от первого к последнему'}>
          <Panel pad>
            {series.map((s, i) => (
              <div key={i} style={{ marginBottom: series.length > 1 && i < series.length - 1 ? 20 : 0 }}>
                {s.label && (
                  <div className="small muted" style={{ marginBottom: 8 }}>{s.label}</div>
                )}
                <div className="table-wrap">
                  <table className="data">
                    <thead>
                      <tr>
                        <th>Показатель</th>
                        <th className="num">Было</th>
                        <th className="num">Стало</th>
                        <th className="num">Изменение</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.keys(s.deltas).map((f) => {
                        const d = s.deltas[f];
                        return (
                          <tr key={f}>
                            <td>{f}</td>
                            <td className="num">{formatNumber(d.first)}</td>
                            <td className="num">{formatNumber(d.last)}</td>
                            <td className="num"><Delta value={d.delta} aim={measureAim(f, goal)} /></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </Panel>
        </Section>
      )}

      </>}
      {/* Сырые замеры — в самом низу «Тела»: до них доходят, когда нужна не
          картина, а конкретная цифра за конкретную дату */}
      {hasRows && allMeasures && (hasRows
        ? series.map((s, i) => (
            <Section key={i} title={s.label ? 'Замеры: ' + s.label : 'Замеры'}>
              <Panel pad>
                {/* Ошиблись датой (годом) — перенести замер целиком: лист с
                    выбором даты вместо window.prompt (аудит 24.10.2026) */}
                <MeasureTable rows={s.rows} fields={fields} onMove={!canEditMeasures ? null : (from) => {
                  haptic();
                  setMoving({
                    from: from.date,
                    values: from,
                    sheetName: (measureSeries[i] && measureSeries[i].sheetName) || '',
                  });
                }} />
              </Panel>
            </Section>
          ))
        : (
          <Section title="Замеры">
            <Panel pad>
              {/* Кнопка — здесь же, а не ссылка на «кнопку вверху» (аудит
                  24.10.2026); форма откроется наверху и экран подъедет к ней */}
              <Empty
                icon={IconRuler}
                text={(measurements && measurements.note) || 'Замеров пока нет.'}
                action={!familyRow && !adding ? (
                  <button className="button" onClick={() => { haptic(); openForm('measure')(); }}>
                    Записать первый замер
                  </button>
                ) : null}
              />
            </Panel>
          </Section>
        ))}

      </div>

      <div {...pane('strength')}>
      {/* «Сила» картинками (этап 2, 20.11.2026): рекорды, объём по мышцам,
          упражнения с графиками; без журнала — прежняя карточка «За месяц» */}
      {strength && <RecordsStrip records={strength.records} />}
      {strength && <VolumeCard weeks={strength.weeks} growth={strength.growth} />}
      {strength && strength.exercises.length > 0
        ? <LiftsCard exercises={strength.exercises} lifts={lifts} open={allLifts} onAll={() => { haptic(); setAllLifts((v) => !v); }} />
        : <StrengthCard lifts={lifts} open={allLifts} onAll={() => { haptic(); setAllLifts((v) => !v); }} />}
      {!familyRow && <Summary clientRow={clientRow} compact={!allLifts} />}
      {lifts.length > 0 && allLifts && (
        <Section
          title="Рабочие веса"
          note={(progress && progress.currentMonth ? progress.currentMonth : 'этот месяц') + ' против прошлого месяца'}
        >
          <Panel pad>
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th className="sticky">Упражнение</th>
                    <th className="num">Было</th>
                    <th className="num">Стало</th>
                    <th className="num">Изменение</th>
                  </tr>
                </thead>
                <tbody>
                  {lifts.map((l, i) => (
                    <tr key={i}>
                      <td className="sticky">{l.name}</td>
                      <td className="num">{formatNumber(l.prevWeight)}</td>
                      <td className="num">{formatNumber(l.weight)}</td>
                      <td className="num"><Delta value={l.delta} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </Section>
      )}

      {lifts.length === 0 && !strength && <Empty icon={IconProgress} title="Рабочих весов пока нет" text="Они подтянутся из программы месяца, когда появятся тренировки." />}
      </div>

      {!familyRow && <div {...pane('activity')}>
        {/* Месяц сеткой вместо колец недели — кольца на главной (этап 3, 20.11.2026) */}
        {progress && progress.activity ? <MonthCard activity={progress.activity} /> : <WeekRings clientRow={clientRow} />}
        {/* Шаги недели с линией цели; подключение и две недели — прежним блоком */}
        <StepsWeek clientRow={clientRow} more={allHealth} fallback={<Steps clientRow={clientRow} self={self} preview={clientView} />} />
        <HealthTiles clientRow={clientRow} />
        {/* Цели и награды — под шагами; месяц уже сеткой выше, второй раз его не рисуем */}
        <Goals clientRow={clientRow} preview={clientView} compact={!allHealth} noMonth={!!(progress && progress.activity)} modern />
        {/* Остальное здоровье и тренировки с часов — по кнопке: много цифр (12.11.2026) */}
        <button type="button" className="pv-link pv-link--block" aria-expanded={allHealth} onClick={() => { haptic(); setAllHealth((v) => !v); }}>
          {allHealth ? 'Свернуть' : 'Все данные «Здоровья» ›'}
        </button>
        {allHealth && <HealthDaily clientRow={clientRow} />}
        {allHealth && <HealthWorkouts clientRow={clientRow} self={self} preview={clientView} />}
      </div>}
      </div>

      {moving && (
        <MeasureMove from={moving.from} values={moving.values} sheetName={moving.sheetName} clientRow={clientRow}
          onClose={() => setMoving(null)} onChanged={reload} />
      )}

    </>
  );
}

/**
 * Форма замера.
 *
 * Раньше лист «Показатели» заполнял только тренер, а приложение его
 * показывало: человек вставал на весы дома, запоминал число и ждал
 * встречи. Половина замеров так и не доезжала.
 *
 * Пустое поле здесь значит «не мерил», а не ноль, и таких полей будет
 * большинство: обхваты снимают раз в месяц, а на весы встают чаще.
 * Поэтому ничего не обязательно, кроме одного любого значения.
 *
 * Пределы вменяемости («вес 7 кг» — это 70) проверяет сервер: они уже
 * живут в двух местах, и третья копия здесь однажды разошлась бы с
 * обеими. Отказ приходит текстом, который можно показать как есть.
 *
 * reveal — запрос из «+» нижнего меню ({ kind }): подвести форму на
 * экран. «Вес» открывает форму с одним полем веса — встал на весы, вписал,
 * записал; остальные показатели — кнопкой под ним.
 */
function MeasureForm({ fields, series, clientRow, reveal = null, onSaved, onCancel }) {
  // Локальный день, а не UTC: в Москве после трёх ночи toISOString отдал
  // бы вчерашнее число, и замер лёг бы не в тот день.
  const today = (() => {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  })();

  const [date, setDate] = useState(today);

  // Лист выбирается только у сплит-пары: там серий две, а строка клиента
  // на двоих одна, и понять, кто сейчас на весах, может только человек.
  const named = series.filter((x) => x.sheetName);
  const [sheetName, setSheetName] = useState(named.length === 1 ? named[0].sheetName : '');

  const [values, setValues] = useState({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);

  const list = (fields && fields.length ? fields : ['Вес']);
  const filled = list.filter((f) => String(values[f] || '').trim());

  // Только вес — если форму открыли «Весом» из «+»; уже открытую с
  // набранным не сворачиваем
  const [allFields, setAllFields] = useState(() => !(reveal && reveal.kind === 'weight' && list.includes('Вес')));
  const shown = allFields ? list : ['Вес'];
  const box = useRef(null);
  const weightInput = useRef(null);
  useEffect(() => {
    if (!reveal) return undefined;
    if (reveal.kind === 'measure') setAllFields(true);
    if (reveal.kind === 'weight' && weightInput.current) {
      try { weightInput.current.focus({ preventScroll: true }); } catch (_) { /* старый браузер */ }
    }
    return revealSoon(() => box.current);
  }, [reveal]);

  const set = (name, value) => {
    setValues((prev) => ({ ...prev, [name]: value }));
    setFailure(null);
  };

  const submit = async () => {
    if (!filled.length) {
      setFailure(new Error('Введите хотя бы один показатель.'));
      return;
    }

    if (named.length > 1 && !sheetName) {
      setFailure(new Error('Выберите, чей это замер.'));
      return;
    }

    setBusy(true);
    setFailure(null);
    try {
      const payload = {};
      filled.forEach((f) => { payload[f] = String(values[f]).trim(); });

      const params = {
        ...(clientRow ? { clientRow } : {}),
        ...(sheetName ? { sheetName } : {}),
        date,
        values: payload,
      };
      let result;
      try {
        result = await apiMutate('measure.create', params);
      } catch (err) {
        // Нет связи (FT-566, этап 2) — замер на телефон, на сервер — сам,
        // когда связь появится. Отказ сервера — как раньше, показать
        if (!isOffline(err)) throw err;
        await queueWrite('measure', params);
        result = { date, local: true };
      }

      onSaved(result);
    } catch (err) {
      setFailure(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={box}>
    <Panel pad>
      <div className="survey">
        {named.length > 1 && (
          <div className="survey__group">
            <div className="survey__legend">Чей замер</div>
            <Segmented
              items={named.map((x) => ({ value: x.sheetName, label: x.label || x.sheetName }))}
              value={sheetName}
              onChange={setSheetName}
              label="Чей замер"
              disabled={busy}
            />
          </div>
        )}

        <div className="survey__group">
          <label className="field">
            <span className="field__label">Дата замера</span>
            <input
              className="field__input"
              type="date"
              value={date}
              max={today}
              onChange={(e) => setDate(e.target.value)}
              disabled={busy}
            />
            <span className="field__hint">
              {date === today
                ? 'Сегодня. Если взвешивались раньше — поставьте тот день.'
                : 'Замер за прошедший день. Запишется этой датой.'}
            </span>
          </label>
        </div>

        <div className="survey__group">
          {allFields && (
            <div className="survey__legend">
              Показатели
              <span className="survey__legend-note">
                достаточно одного — например, только веса. Пустые поля не записываются
                и прежние значения в этой строке не трогают
              </span>
            </div>
          )}
          <div className="field-row">
            {shown.map((f) => (
              <Field
                key={f}
                label={f + (f === 'Вес' ? ', кг' : ', см')}
                inputMode="decimal"
                value={values[f] || ''}
                onChange={(v) => set(f, v)}
                inputRef={f === 'Вес' ? weightInput : undefined}
                disabled={busy}
              />
            ))}
          </div>
          {!allFields && (
            <button type="button" className="button button--ghost" style={{ justifySelf: 'start' }} onClick={() => setAllFields(true)} disabled={busy}>
              Другие показатели
            </button>
          )}
        </div>
      </div>

      {failure && (
        <Note tone="critical" icon={IconAlert}>
          {failure.message || 'Не получилось записать замер'}
        </Note>
      )}

      <div className="survey__actions">
        {/* Кнопка не гаснет на незаполненной форме: погасшая кнопка не
            объясняет, чего от человека ждут, а отказ объясняет. */}
        <button className="button button--primary" onClick={submit} disabled={busy}>
          {busy ? 'Записываю…' : 'Записать'}
        </button>
        <button className="button button--ghost" onClick={onCancel} disabled={busy}>Отмена</button>
      </div>
    </Panel>
    </div>
  );
}

/**
 * Куда показателю полагается двигаться при выбранной цели.
 *
 * 1 — вверх, -1 — вниз, 0 — оценивать нечем. Ноль здесь не отговорка, а
 * честный ответ: выросшая рука у человека на похудении — не провал, а
 * подросшая талия на наборе массы — не то, за что стоит хвалить, и в обоих
 * случаях приложению лучше промолчать, чем назначить цвет наугад.
 *
 * «Поддержание формы» не оценивается вовсе: там любое движение в пределах
 * пары килограммов — колебание воды, а не результат.
 */
const MEASURE_AIM = {
  lose: { 'Вес': -1, 'Талия': -1 },
  gain: { 'Вес': 1, 'Грудь': 1, 'Рука': 1, 'Плечи': 1, 'Ягодицы': 1, 'Бедро': 1 },
};

function measureAim(field, goal) {
  const table = goal ? MEASURE_AIM[goal] : null;
  return (table && table[field]) || 0;
}

/**
 * Список показателей. Обычно приходит с сервера готовым — в нём и порядок,
 * и метрики, которых у клиента ещё нет. Если ответ с замерами не доехал,
 * собираем список из самих строк: ключи там в том же порядке.
 */
function measureFields(measurements, series) {
  if (measurements && measurements.fields && measurements.fields.length) return measurements.fields;

  const out = [];
  series.forEach((s) => s.rows.forEach((r) => {
    Object.keys(r).forEach((k) => {
      if (k !== 'date' && out.indexOf(k) === -1) out.push(k);
    });
  }));

  return out;
}

function MeasureTable({ rows, fields, onMove = null }) {
  if (!rows || rows.length === 0) return <Empty text="Нет записей" />;

  const used = fields.filter((f) => rows.some((r) => r[f] !== null && r[f] !== undefined));
  const recent = rows.slice().reverse();

  return (
    <div className="table-wrap">
      <table className="data">
        <thead>
          <tr>
            <th className="sticky">Дата</th>
            {used.map((f) => <th key={f} className="num">{f}</th>)}
          </tr>
        </thead>
        <tbody>
          {recent.map((r, i) => (
            <tr key={i}>
              <td className="sticky nowrap">
                {onMove
                  ? <button type="button" className="link-button" title="Изменить или удалить замер" onClick={() => onMove(r)}>{formatDate(r.date)}</button>
                  : formatDate(r.date)}
              </td>
              {used.map((f) => (
                <td key={f} className="num">
                  {r[f] === null || r[f] === undefined ? '—' : formatNumber(r[f])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* Карточка клиента у тренера пока разводит «Прогресс» и «Замеры» по
   разным пунктам. Псевдоним держит её сборку живой до тех пор, пока
   пункты там не сведены в один; после этого его надо убрать. */

/* ==================================================================
 * Питание
 * ================================================================== */


/**
 * Анкета питания и посчитанная по ней норма.
 *
 * Раздел до сих пор был витриной без данных, и дело не в вёрстке: норму
 * некому было посчитать. Тренер не станет считать её вручную восемнадцати
 * клиентам, а клиент не полезет в таблицу. Поэтому здесь клиент отвечает
 * на шесть вопросов о себе, а считает и записывает таблица.
 *
 * Два состояния, и оба полноценные:
 *
 * — анкеты нет: сначала короткое объяснение, зачем это, и сразу форма.
 *   Пустое состояние с одной кнопкой «заполнить» добавило бы лишнее
 *   нажатие ровно там, где человек уже готов отвечать;
 * — анкета есть: крупно норма (ради неё и приходят), под ней ответы, по
 *   которым она получена, и дата. Без ответов рядом число нечем
 *   проверить, а вес меняется каждый месяц.
 *
 * СЧИТАЕМ НЕ ЗДЕСЬ. Формула живёт в Apps Script (src/150_OpsApi.js) — там
 * же, где строка клиента. Вторая её копия во фронте однажды разошлась бы
 * с первой, причём молча. Отсюда же правило про справочники: уровни
 * активности и цели приезжают ответом сервера, а не лежат в этом файле,
 * потому что это часть той же шкалы, по которой идёт расчёт.
 *
 * Этот же экран тренер открывает в карточке клиента — тогда приезжает
 * clientRow, и анкету можно заполнить за того, кто приложением не
 * пользуется.
 */
// self — «Мои тренировки» тренера (21.10.2026): раздел как у клиента —
// свой дневник, вода, рацион; данные — своей карточки (clientRow), сервер
// пускает тренера в неё клиентом (selfAsClient)
export function Nutrition({ clientRow, clientView = false, self = false }) {
  const { loading, data, error, reload } = useData(
    'client.nutrition', clientRow ? { clientRow } : {}, [clientRow]
  );

  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(null);
  const [ration, setRation] = useState(false);
  const [diaryPlan, setDiaryPlan] = useState(null);
  const [diaryTab, setDiaryTab] = useState('diary');
  // Проба тренера: тот же раздел, но на своём устройстве (см. Ration trial)
  const [trial, setTrial] = useState(false);
  // Рацион — в «Плюсе» клиента и на платной ступени тренера (FT-545)
  const rights = useRights();

  // Рацион — экран поверх питания. Его «назад» (кнопка, жест, Back) живёт
  // в самом Ration: шаг за шагом, как кнопка в его шапке (FT-567)

  // Тренер переключается между клиентами в одной и той же карточке, и
  // экран при этом не размонтируется. Без сброса «норма записана» осталось
  // бы висеть над анкетой следующего клиента — сообщение о чужом действии
  // на чужих цифрах.
  useEffect(() => {
    setSaved(null);
    setEditing(false);
    setRation(false);
    setTrial(false);
    setDiaryTab('diary');
  }, [clientRow]);

  if (loading) return <Loading rows={3} />;
  if (error) return <ErrorState error={error} onRetry={reload} />;

  // clientRow выбирает данные, но не должен сам по себе менять интерфейс:
  // в предпросмотре тренер работает с выбранным клиентом именно как клиент.
  const byTrainer = !!clientRow && !clientView && !self;
  const configured = !!data.configured;
  const options = data.options;
  const survey = data.survey || null;
  const targets = data.targets || {};

  // Варианты нормы считает таблица и присылает готовыми. Пусто — значит
  // анкету заполнили до того, как появился выбор темпа: показываем норму
  // без переключателя, ровно как раньше, и ничего не выдумываем.
  const plans = Array.isArray(data.plans) ? data.plans : [];

  // Ответ без справочников — это либо очень старый кэш, либо развёртывание
  // Apps Script, отставшее от кода. Рисовать форму нечем: список уровней
  // активности придумывать здесь нельзя, он часть расчёта.
  if (!options || !options.activity || !options.goal) {
    return (
      <Empty
        icon={IconNutrition}
        title="Анкета недоступна"
        text="Не удалось загрузить анкету — потяните экран вниз, чтобы обновить. Не помогло — обновите приложение."
        action={<button className="button" onClick={reload}>Обновить</button>}
      />
    );
  }

  const showForm = editing || !configured;
  // Базовый дневник клиенту бесплатно (FT-767); тренеру дневник клиента —
  // на платной ступени. Рацион из холодильника — в «Плюсе»
  const diaryEnabled = clientRow ? isPro(rights) : can('diary', rights);

  // Экран рациона занимает всё место: это отдельная работа в три шага, и
  // норма над ней превратилась бы в шапку, которую человек прокручивает
  // мимо. Возврат — кнопкой «К норме» внутри самого экрана.
  //
  // В режиме просмотра он не открывается совсем (см. ниже про clientView):
  // открытый, он показал бы тренеру его собственный холодильник под именем
  // клиента.
  if (ration && (configured || diaryPlan?.targets?.kcal) && !clientView && !byTrainer) {
    return <Deferred fallback={waiting}><Ration targets={diaryPlan?.targets || targets} onClose={() => setRation(false)} diaryDay={diaryPlan?.day || new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10)} consumed={diaryPlan?.totals} /></Deferred>;
  }
  if (trial && configured) {
    return <Deferred fallback={waiting}><Ration targets={targets} trial onClose={() => setTrial(false)} /></Deferred>;
  }

  const onSaved = (result) => {
    setSaved(result);
    setEditing(false);
    // Перечитываем с сервера, а не правим показанное на месте: тренер
    // вправе поправить норму в таблице руками, и экран обязан показывать
    // её, а не то, что следует из формулы.
    reload();
  };

  // Анкета без нормы — не тянем всю форму под дневник: одна плашка с кнопкой,
  // сама анкета открывается во вкладке «Норма и анкета» (FT-644)
  // Норму уже назначил тренер — плашку «не посчитана» рядом с нормой дневник не показывает (Diary.jsx, notice)
  const surveyNotice = diaryEnabled && !configured && !editing ? (
    <Section>
      <Panel pad>
        <h3 style={{ margin: '0 0 6px', fontSize: 'var(--text-md)', fontWeight: 640 }}>Норма ещё не посчитана</h3>
        <p className="small muted" style={{ marginTop: 0, marginBottom: 12 }}>
          {byTrainer
            ? 'Клиент ещё не заполнил анкету. Её можно заполнить за него — норма посчитается и сохранится так же, как если бы он сделал это сам.'
            : 'Семь ответов о себе — и вы увидите суточную норму калорий и БЖУ. Дневник работает и без неё.'}
        </p>
        <button className="button button--primary" onClick={() => setDiaryTab('settings')}>Заполнить анкету</button>
      </Panel>
    </Section>
  ) : null;

  return (
    <>
      {!editing && diaryEnabled && <Deferred fallback={<Loading lead={false} rows={2} />}><NutritionDiary goalLabel={survey && survey.goalLabel} weightKg={(data.prefill && data.prefill.weight) || (survey && survey.weight) || null} activeTab={diaryTab} onTabChange={setDiaryTab} notice={surveyNotice} key={clientRow || 'self'} clientRow={clientRow} readOnly={!!clientRow && !self} self={self} preview={clientView} targets={targets} dayNote={(day) => <SpentKcal clientRow={clientRow} day={day} chip />} onPlan={(self || !clientRow) && can('ration', rights) ? (plan) => { setDiaryPlan(plan); captureScreen(); setRation(true); } : undefined} /></Deferred>}
      {(!diaryEnabled || diaryTab === 'settings' || editing) && <>
      {/* Норма — тарелкой (этап 5 макета nutrition-redesign-2026-11-20) */}
      {configured && !editing && (
        <Section>
          <Panel pad>
            <NormPlate targets={targets} goalLabel={survey && survey.goalLabel} />
          </Panel>
        </Section>
      )}

      {saved && !editing && (
        <Section>
          <Note tone="good">
            Норма посчитана и сохранена
            {saved.clientName ? ' — ' + saved.clientName : ''}.
            {byTrainer || self ? '' : ' Тренер получил уведомление.'}
          </Note>
        </Section>
      )}

      {/* Поправки расчёта приезжают только в ответе на запись: по ним видно,
          почему получилось не ровно то, что следует из цели. Промолчать о
          них значило бы оставить человека с необъяснимым числом. */}
      {saved && !editing && saved.notes && saved.notes.length > 0 && (
        <Section>
          <Note tone="info">
            {saved.notes.map((text, i) => <div key={i}>{text}</div>)}
          </Note>
        </Section>
      )}

      {/* Выбор темпа — сразу под нормой: именно он её и определяет.
          Одного варианта не показываем: у поддержания формы темпа нет, и
          одинокая карточка притворялась бы выбором. */}
      {configured && !editing && plans.length > 1 && (
        <PaceChooser
          plans={plans}
          pace={data.pace}
          goal={survey && survey.goal}
          clientRow={clientRow}
          onChanged={onSaved}
        />
      )}

      {/* Рацион открывает только сам клиент. Продукты и «нравится» лежат в
          хранилище УСТРОЙСТВА, а не в таблице: это черновик, который человек
          меняет каждый день.

          Отсюда два разных случая, и путать их нельзя.

          В карточке клиента у тренера (byTrainer) раздела нет вовсе: там
          тренер работает с чужими данными, и кнопка обещала бы то, чего
          сделать не может.

          В режиме просмотра (clientView) блок показывается — тренер должен
          видеть, что у клиента здесь есть раздел, в этом и смысл режима, —
          но не открывается. Открытый, он брал бы продукты и выбор блюд с
          устройства ТРЕНЕРА и показывал их как рацион клиента: экран из
          чужой еды, посчитанный под чужую норму. */}

      {!editing && byTrainer && isPro(rights) && <RationSummary clientRow={clientRow} plannerOnly />}

      {configured && !editing && (byTrainer || clientView) && (
        <Section title="Как это видит клиент">
          <Panel pad>
            <p className="small muted" style={{ marginTop: 0 }}>
              Пройти подбор рациона самому — с нормой этого клиента. Ваши
              отметки в пробе останутся только у вас.
            </p>
            <button className="button button--block" onClick={() => { captureScreen(); setTrial(true); }}>
              Попробовать — пробный режим
            </button>
          </Panel>
        </Section>
      )}

      {/* Рацион без «Плюса» на iPhone не показываем совсем — ни замка, ни
          кнопки пробного (FT-767/768): пробный включается сам */}
      {configured && !editing && !byTrainer && !diaryEnabled && (clientView || gate('ration', rights) !== 'hidden') && (
        <Section>
          <Panel pad>
            <h3 style={{ margin: '0 0 6px', fontSize: 'var(--text-md)', fontWeight: 640 }}>
              Что приготовить из того, что дома
            </h3>
            <p className="small muted" style={{ marginTop: 0, marginBottom: 12 }}>
              Отметьте продукты, которые есть, — приложение подберёт блюда,
              соберёт из них день под вашу норму и покажет, что докупить.
            </p>
            {!clientView && gate('ration', rights) === 'plus' ? (
              <button className="button button--block" onClick={() => openPlusOffer('ration')}>
                <PlusBadge /> Подбор рациона — в «Плюсе»
              </button>
            ) : clientView ? (
              <>
                <Note tone="info">
                  Отмеченное клиентом видно в его карточке, во вкладке «Питание».
                  Пройти раздел, как клиент, можно в пробе — с его нормой и своими
                  отметками.
                </Note>
                <button className="button button--block" onClick={() => { captureScreen(); setTrial(true); }}>
                  Попробовать — пробный режим
                </button>
              </>
            ) : (
              <button className="button button--block button--primary" onClick={() => { captureScreen(); setRation(true); }}>
                Собрать рацион
              </button>
            )}
          </Panel>
        </Section>
      )}

      {configured && !editing && survey && (
        <Section title="Анкета" note="по этим ответам посчитана норма">
          <Panel>
            <Rows>
              <Row label="Возраст">
                {survey.age} {plural(survey.age, 'год', 'года', 'лет')}
              </Row>
              <Row label="Вес">{formatNumber(survey.weight)} кг</Row>
              <Row label="Рост">{formatNumber(survey.height)} см</Row>
              <Row label="Пол">{survey.sex === 'm' ? 'мужской' : 'женский'}</Row>
              {survey.lifestyle
                ? <>
                  <Row label="Образ жизни">{((survey.lifestyleLabel || '').split(':')[0] || survey.lifestyle).toLowerCase()}</Row>
                  <Row label="Тренировки">{survey.trainings} в неделю</Row>
                </>
                : <Row label="Активность">{survey.activityLabel || survey.activity}</Row>}
              <Row label="Цель">{survey.goalLabel || survey.goal}</Row>
              {survey.paceLabel && <Row label="Темп">{survey.paceLabel}</Row>}
              {data.filledAt && (
                <Row label="Заполнено">
                  {formatDate(data.filledAt)} · {relativeDays(data.filledAt)}
                </Row>
              )}
            </Rows>
          </Panel>
        </Section>
      )}

      {configured && !editing && (
        <Section>
          <Panel pad>
            <p className="small muted" style={{ marginTop: 0, marginBottom: 12 }}>
              Изменился вес или цель — заполните анкету заново, норма пересчитается.
            </p>
            <button className="button button--block" onClick={() => setEditing(true)}>
              Заполнить заново
            </button>
          </Panel>
        </Section>
      )}

      {!configured && !editing && (
        <Section>
          <Note tone="info" icon={IconNutrition}>
            {byTrainer
              ? 'Клиент ещё не заполнил анкету. Её можно заполнить за него — норма посчитается и сохранится так же, как если бы он сделал это сам.'
              : 'Семь ответов о себе — и вы увидите суточную норму калорий и БЖУ.' + (self ? '' : ' Тренер получит результат сразу.')}
          </Note>
        </Section>
      )}

      {showForm && (
        <Section title={configured ? 'Заполнить заново' : 'Анкета'}>
          <NutritionForm
            options={options}
            survey={survey}
            prefill={data.prefill}
            clientRow={clientRow}
            onSaved={onSaved}
            onCancel={configured ? () => setEditing(false) : null}
          />
        </Section>
      )}
      </>}
    </>
  );
}

/**
 * Выбор темпа: три варианта нормы.
 *
 * До этого цель сразу означала край шкалы — «Похудение» выдавало минус
 * пятую часть расхода, самый жёсткий вариант из возможных. Человек видел
 * одно число и не догадывался, что у него есть выбор; не выдержав, он
 * бросал не темп, а питание целиком.
 *
 * Числа не считаем: они приезжают готовыми из таблицы, посчитанные тем же
 * кодом, что и сама норма. Здесь только показ и отправка выбора.
 *
 * Выбор уходит сразу по нажатию, без кнопки «Сохранить»: вариантов три,
 * выбор один, и подтверждать тут нечего. Пока запрос в пути, список
 * заблокирован целиком — иначе нетерпеливый палец отправит два выбора
 * подряд, и в таблицу ляжет тот, что ответил последним.
 */
function PaceChooser({ plans, pace, goal, clientRow, onChanged }) {
  const [busy, setBusy] = useState(null);
  const [failure, setFailure] = useState(null);

  const choose = async (id) => {
    if (busy || id === pace) return;

    setBusy(id);
    setFailure(null);
    haptic();

    try {
      const result = await apiMutate('nutrition.pace', {
        ...(clientRow ? { clientRow } : {}),
        pace: id,
      });
      onChanged(result);
    } catch (err) {
      setFailure(err);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Section title="Темп" note="насколько быстро идём к цели">
      <div className="nt-paces" role="radiogroup" aria-label="Темп">
        {plans.map((plan, i) => (
          <PaceCard key={plan.id} plan={plan} active={plan.id === pace} busy={busy === plan.id} goal={goal}
            index={i} count={plans.length} disabled={!!busy} onChoose={() => choose(plan.id)} />
        ))}
      </div>

      {failure && (
        <Note tone="critical" icon={IconAlert}>
          {failure.message || 'Не получилось сменить темп'}
        </Note>
      )}
    </Section>
  );
}

/** Прежний ответ, иначе подсказка, иначе пусто — всё строкой для поля */
function pick(saved, hint) {
  if (saved !== null && saved !== undefined && saved !== '') return String(saved);
  if (hint !== null && hint !== undefined && hint !== '') return String(hint);
  return '';
}

/**
 * Форма анкеты.
 *
 * Проверка здесь — вежливость, а не защита: сервер и Apps Script проверяют
 * то же самое у себя, и окончательный отказ всегда их. Смысл местной
 * проверки в том, чтобы про «рост 1,75» человек узнал сразу, а не через
 * несколько секунд ожидания Apps Script, и чтобы мусор не уезжал в таблицу
 * вовсе.
 *
 * Границы полей берём из ответа сервера (options.limits), а не пишем
 * числами здесь: разойдись они — форма начнёт обещать то, чего сервер не
 * примет. Границ в ответе нет — местная проверка их просто не делает, и
 * последнее слово остаётся за сервером.
 */
/** Запасной список, если сервер старый и не прислал его */
const LIFESTYLES = [
  { value: 'desk', label: 'Сидячий: работа за столом, на машине', factor: 1.2 },
  { value: 'feet', label: 'Подвижный: работа стоя, много хожу пешком', factor: 1.35 },
  { value: 'labor', label: 'Физический труд: стройка, склад, доставка', factor: 1.5 },
];

/**
 * Ключ прежней шкалы активности, ближайший по множителю. Нужен запасному
 * адресу: Apps Script проверяет анкету по старой шкале. Сервер считает
 * сам и этот ключ не использует.
 */
function legacyActivity(options, form) {
  const base = ((options.lifestyles || LIFESTYLES).find((l) => l.value === form.lifestyle) || LIFESTYLES[0]).factor;
  const factor = base + Number(form.trainings || 0) * (options.trainingStep || 0.05);
  const levels = options.activity || [];
  let best = levels[0];
  levels.forEach((l) => { if (Math.abs(l.factor - factor) < Math.abs(best.factor - factor)) best = l; });
  return best ? best.value : 'light';
}

function NutritionForm({ options, survey, prefill, clientRow, onSaved, onCancel }) {
  // Прежние ответы важнее подсказок: если анкету уже заполняли, форма
  // открывается ровно тем, что человек вписал сам. Подсказки — из
  // профиля и последнего замера — подставляются только в пустые поля,
  // чтобы не переспрашивать то, что приложение и так знает.
  const [form, setForm] = useState(() => ({
    age: pick(survey && survey.age, prefill && prefill.age),
    weight: pick(survey && survey.weight, prefill && prefill.weight),
    height: pick(survey && survey.height, prefill && prefill.height),
    sex: (survey && survey.sex) || (prefill && prefill.sex) || '',
    // Активность — двумя вопросами: чем занят день и сколько тренировок
    lifestyle: (survey && survey.lifestyle) || '',
    trainings: survey && survey.trainings !== undefined && survey.trainings !== null ? String(survey.trainings) : '',
    // Цель — та же, что в «Целях» (FT-787): её мог поставить тренер или
    // анкета подбора; здесь её можно поменять
    goal: (survey && survey.goal) || (prefill && prefill.goal) || '',
  }));

  // Чего нет ни там, ни там, остаётся пустым: выдумать возраст или вес
  // нельзя, а подставленное наугад человек не перепроверит.
  // Что подставлено из профиля и замера — при открытии, а не «что сейчас
  // заполнено»: иначе пол, выбранный самим человеком, тоже объявлялся
  // «заполненным за вас», а пустые поля рядом выглядели готовыми
  const [filled] = useState(() => ['age', 'weight', 'height', 'sex']
    .filter((field) => !(survey && survey[field]) && pick(null, prefill && prefill[field]) !== ''));

  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);

  const limits = options.limits || {};

  // Ответ на текущий вопрос проверяет сам шаг анкеты («Дальше»), поэтому
  // красным подчёркивается только то, что человек уже попробовал сдать
  const set = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setFailure(null);
  };

  const submit = async () => {
    const found = validateSurvey(form, limits);
    setFailure(null);

    // Все шаги уже проверены по одному; сюда попадёт только то, что
    // испортили, вернувшись назад, — называем словами, что не так
    const bad = Object.keys(found);
    if (bad.length) {
      setFailure({ message: found[bad[0]] });
      return;
    }

    setBusy(true);
    try {
      const result = await apiMutate('nutrition.save', {
        ...(clientRow ? { clientRow } : {}),
        age: form.age,
        weight: form.weight,
        height: form.height,
        sex: form.sex,
        lifestyle: form.lifestyle,
        trainings: Number(form.trainings),
        // Ключ прежней шкалы — для запасного адреса (Apps Script) и листа
        activity: legacyActivity(options, form),
        goal: form.goal,
      });
      onSaved(result);
    } catch (err) {
      setFailure(err);
    } finally {
      setBusy(false);
    }
  };

  // Анкета по одному вопросу (этап 5 макета): ошибка — только по текущему
  const check = (field, values) => validateSurvey(values, limits)[field] || null;
  const note = filled.length > 0
    ? (filled.includes('weight')
      ? 'Заполнили за вас: из профиля и последнего замера. Проверьте и поправьте, если что-то изменилось.'
      : 'Заполнили за вас из профиля. Проверьте и поправьте, если что-то изменилось.')
    : null;

  return (
    <Panel pad>
      <SurveyWizard
        options={options}
        lifestyles={options.lifestyles || LIFESTYLES}
        form={form}
        onSet={set}
        check={check}
        busy={busy}
        failure={failure}
        note={note}
        onSubmit={submit}
        onCancel={onCancel}
      />
    </Panel>
  );
}

/**
 * Проверка анкеты до отправки.
 *
 * Повторяет серверную (server/src/lib/nutrition.js) по существу, но не
 * дословно: под полем на телефоне помещается строка, а не предложение.
 * Совпадать обязано то, ЧТО отклоняется, а не какими словами.
 */
function validateSurvey(form, limits) {
  const found = {};

  const age = parseField(form.age);
  if (age === null) found.age = 'Укажите возраст';
  else if (Number.isNaN(age) || age <= 0) found.age = 'Нужно число';
  else if (outOfRange(age, limits.age)) found.age = range(limits.age, 'лет');

  const weight = parseField(form.weight);
  if (weight === null) found.weight = 'Укажите вес';
  else if (Number.isNaN(weight) || weight <= 0) found.weight = 'Нужно число';
  else if (outOfRange(weight, limits.weight)) found.weight = range(limits.weight, 'кг');

  const height = parseField(form.height);
  if (height === null) found.height = 'Укажите рост';
  else if (Number.isNaN(height) || height <= 0) found.height = 'Нужно число';
  // Самая частая опечатка формы: в телефоне привычнее «1,75». Молча
  // умножать на сто нельзя — подмена однажды угадает неправильно, а
  // перепроверять посчитанную норму никто не станет.
  else if (height > 1.2 && height < 2.3) found.height = 'В сантиметрах: 175, а не 1,75';
  else if (outOfRange(height, limits.height)) found.height = range(limits.height, 'см');

  if (!form.sex) found.sex = 'Выберите пол';
  if (!form.lifestyle) found.lifestyle = 'Выберите образ жизни';
  if (form.trainings === '') found.trainings = 'Выберите, сколько тренировок в неделю';
  if (!form.goal) found.goal = 'Выберите цель';

  return found;
}

/** null — пусто, NaN — не число, иначе само число. Запятая как у сервера */
function parseField(raw) {
  const s = String(raw === undefined || raw === null ? '' : raw).replace(',', '.').trim();
  if (!s) return null;
  return Number(s);
}

function outOfRange(value, limit) {
  if (!limit || limit.min === undefined || limit.max === undefined) return false;
  return value < limit.min || value > limit.max;
}

function range(limit, unit) {
  return 'От ' + limit.min + ' до ' + limit.max + ' ' + unit;
}
