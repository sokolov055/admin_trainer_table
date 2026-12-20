import React, { useEffect, useState } from 'react';
import { listChip } from '../pause/pause-model.js';
import { useData } from '../useData.js';
import { apiPublic, apiMutate } from '../api.js';
import { resetClientAccess } from '../client-access.js';
import { createClient } from '../access.js';
import { ClientInviteLink } from './InviteLink.jsx';
import LinkClient, { LinkExisting } from './LinkClient.jsx';
import {
  Section, Panel, Rows, Row, Loading, ErrorState, Empty, Tag, Chips, Search,
  SignOut, DataTable, Field, Note, BackButton, Confirm, Switch, formatMoney, formatDate, formatWhen, relativeDays, daysSince, plural,
} from '../ui.jsx';
import { haptic } from '../telegram.js';
import { usePendingDelete } from '../pendingDelete.jsx';
import { useBackGesture, usePullRefresh, captureScreen } from '../gestures.jsx';
import { IconUsers, IconUserPlus, IconSearch, IconDeparted, IconLog, IconSheet, IconRefresh, IconKey, IconAlert, IconCheck, IconChevron, IconSliders, IconExit, IconLink, IconPlus } from '../icons.jsx';
import PushSetting from '../PushSetting.jsx';
import PrivacyLink from '../PrivacyLink.jsx';
import RestSignalSetting from '../RestSignalSetting.jsx';
import { onlineDaysLeft, onlineLabel, addOnlineMonth } from '../online.js';
import { SOURCES } from './Metrics.jsx';
import { DayHead, TodoTiles, PaceCard, Avatar } from './TrainerHome.jsx';
import { todoTiles, inTile, todayByRow, todayOf, ringOf, packOf, timeOf } from './trainer-home-model.js';
import { ticketRow, topGroups } from '../client/home-model.js';
import { muscleTone, muscleClass } from '../data-tones.js';

/* ==================================================================
 * Клиенты
 * ================================================================== */

/** «Без программы на декабрь: 3» — кто идёт по неделям, а следующего листа нет */
function ProgramGaps({ gaps, onOpen }) {
  const n = gaps.clients.length;
  const gen = (label) => {
    const g = { Январь: 'январь', Февраль: 'февраль', Март: 'март', Апрель: 'апрель', Май: 'май', Июнь: 'июнь',
      Июль: 'июль', Август: 'август', Сентябрь: 'сентябрь', Октябрь: 'октябрь', Ноябрь: 'ноябрь', Декабрь: 'декабрь' };
    return g[String(label).split(' ')[0]] || label;
  };
  const starts = new Date(gaps.startsOn + 'T12:00:00');
  const started = starts <= new Date();
  return (
    <Note tone="warning" icon={IconAlert}>
      <strong>Без программы на {gen(gaps.month)}: {n} {plural(n, 'клиент', 'клиента', 'клиентов')}</strong>
      <br />
      {started ? 'Месяц уже начался' : 'Месяц начнётся'} в понедельник {formatDate(gaps.startsOn)}. Пока не назначите — у клиента продолжается прошлая программа по кругу.
      <br />
      {gaps.clients.map((c, i) => (
        <React.Fragment key={c.row}>
          {i > 0 ? ', ' : ''}
          <button type="button" className="note__link" onClick={() => onOpen(c.row)}>{c.name}</button>
        </React.Fragment>
      ))}
    </Note>
  );
}

// adding — что открыто из «Добавить» рядом с поиском: 'add' — новый клиент,
// 'link' — привязать по ID или ссылке; onAdding(null) — закрыть
export function Clients({ onOpenClient, onRefresh, refreshRevision, adding = null, onAdding = () => {}, onGo = () => {} }) {
  const { loading, data, error, reload } = useData('trainer.clients', {}, [refreshRevision]);
  // Сначала — ближайшие: заходят сюда чаще всего за тем, кто сегодня
  const [filter, setFilter] = useState('next');
  // Плитка «Сделать» (этап 3, 19.11.2026) — тоже фильтр списка; касание
  // плитки снимает чипс, касание чипса — плитку
  const [todo, setTodo] = useState(null);
  const [query, setQuery] = useState('');
  const [pendingRow, setPendingRow] = useState(0);
  const [addMenu, setAddMenu] = useState(false);

  // Потянуть вниз на списке — ещё и перечитать календарь. Индикатор его не
  // ждёт: пересчёт идёт до минуты, а ход его и так виден строкой над списком.
  usePullRefresh(() => { onRefresh(); });

  // Заведённая карточка открывается сама, но только после того, как
  // список перечитан: карточке нужны цифры из зеркала, а не одно имя из
  // формы. Секунда ожидания честнее, чем полупустой экран.
  useEffect(() => {
    if (!pendingRow) return;
    const created = (data && data.clients ? data.clients : []).find((c) => c.row === pendingRow);
    if (!created) return;
    setPendingRow(0);
    onOpenClient(created);
  }, [pendingRow, data]);

  if (loading) return <Loading rows={5} />;
  if (error) return <ErrorState error={error} onRetry={reload} />;

  const s = data.summary;

  // Тестовые (флажок в карточке) из списка уходят: видны только фильтром
  // «Тестовые», в остальные фильтры, счётчики и «день тренера» не идут.
  // Пара, разделённая на карточки участников (pairHidden), в списке не
  // видна — вместо неё участники в скобке «сплит»
  const clients = data.clients.filter((c) => !c.test && !c.pairHidden);
  const tests = data.clients.filter((c) => c.test && !c.pairHidden);

  // Пауза (заморозка, src/pause/): «На паузе» — фильтром; «просят паузу» —
  // плиткой «Сделать»
  const frozen = clients.filter((c) => c.pause && c.pause.state !== 'requested');

  // Плитки «Сделать»: сигналы — те же, что в «Сводке» (сервер считает их
  // одним кодом, lib/metrics.js), плюс «не приглашены» и «просят паузу».
  // Заменили строку фактов и фильтры «Требуют внимания», «Долг», «Без замера»
  const tiles = todoTiles(clients, data.signals);
  const tile = todo ? tiles.find((t) => t.id === todo) : null;
  // Строка списка (этап 4): время сегодня, тема, обводка «нет программы»
  const todays = todayByRow(s.today && s.today.items);
  const noPlanTile = tiles.find((t) => t.id === 'noPlan');
  const item = (c) => (
    <ClientItem key={c.row} c={c} s={s} onOpen={onOpenClient} today={todayOf(todays, c)} noPlan={inTile(noPlanTile, c)} />
  );

  // «Сегодня» — только те, у кого занятие сегодня (решение владельца
  // 30.09.2026): заходят сюда за сегодняшним днём, а не за неделей вперёд.
  // Прошедшие не попадают: сервер отдаёт дату, пока занятие не кончилось.
  // С лентой дня (этап 4) — и те, у кого сегодняшнее занятие ещё не
  // проведено по календарю: «Ещё сегодня» совпадает с кружками впереди
  const todayAt = (c) => { const t = todayOf(todays, c); return t ? t.at : c.nextTrainingDate; };
  const upcoming = clients.filter((c) => todayOf(todays, c) || (c.nextTrainingDate && isTodayLocal(c.nextTrainingDate)));

  // Сплиты — пары, которые тренируются вместе по одной программе: участники
  // отдельными карточками (splitOf) и пары, ещё не разделённые на карточки
  const splits = clients.filter((c) => c.splitOf || (c.members && c.members.length > 1));
  // Онлайн-ведение (FT-530): фильтром, а не отдельной вкладкой (решение владельца)
  const online = clients.filter((c) => c.online);

  const filters = [
    // Было «Ближайшие» — обещало больше, чем показывает (FT-567)
    // «Ещё сегодня» — клиенты, чьё занятие сегодня ещё впереди; крупное
    // «N занятий» над списком — весь день по календарю, с проведёнными
    { value: 'next', label: `Ещё сегодня · ${upcoming.length}` },
    { value: 'all', label: `Все · ${clients.length}` },
    { value: 'splits', label: `Сплиты · ${splits.length}` },
    { value: 'online', label: `Онлайн · ${online.length}` },
    ...(frozen.length ? [{ value: 'frozen', label: `❄️ На паузе · ${frozen.length}` }] : []),
    ...(tests.length ? [{ value: 'tests', label: `Тестовые · ${tests.length}` }] : []),
  ];

  const filtered = (filter === 'tests' && !tile ? tests : clients).filter((c) => {
    if (query && c.name.toLowerCase().indexOf(query.toLowerCase()) === -1) return false;

    if (tile) return inTile(tile, c);
    if (filter === 'next') return upcoming.indexOf(c) !== -1;
    if (filter === 'splits') return splits.indexOf(c) !== -1;
    if (filter === 'online') return !!c.online;
    if (filter === 'frozen') return frozen.indexOf(c) !== -1;
    return true;
  });

  // «Сегодня» — единственный фильтр, который ещё и сортирует: список
  // отвечает на вопрос «кто следующий», а на него нельзя ответить порядком
  // строк в таблице. Даты в ISO сравниваются как строки — этого достаточно,
  // они одного формата и одного пояса.
  const shown = filter === 'next' && !tile
    ? [...filtered].sort((a, b) => String(todayAt(a)).localeCompare(String(todayAt(b))))
    : filtered;

  return (
    <>
      {/* День тренера: кто сегодня по времени, кто следующий (этап 3,
          19.11.2026) — касание кружка открывает карточку */}
      <DayHead
        today={s.today}
        onOpen={(row) => { const c = data.clients.find((x) => x.row === row); if (c) onOpenClient(c); }}
      />

      {/* Программа по неделям, стык месяцев (28.10.2026): с четверга перед
          понедельником, с которого начинается месяц, — у кого листа на него
          нет. Без него у клиента крутится прошлая программа */}
      {data.programGaps && <ProgramGaps gaps={data.programGaps} onOpen={(row) => { const c = data.clients.find((x) => x.row === row); if (c) onOpenClient(c); }} />}

      {/* До кого не дошли руки — плитками; касание фильтрует список ниже */}
      <TodoTiles tiles={tiles} value={todo} onPick={setTodo} />

      {/* Темп месяца из «Сводки» — одной строкой, касание открывает её */}
      <PaceCard onGo={onGo} />

      {/* Календарь пересчитывается сам — при входе и когда страницу тянут
          вниз, — и строка с кнопкой «Обновить» больше не нужна: список
          сразу открывается из зеркала, свежие числа тихо заменяют его. */}
      <Section>
        {/* Новая карточка и привязка живут рядом с поиском: действия относятся
            к списку клиентов, а не к глобальной шапке приложения. */}
        {adding === 'add' && (
          <AddClient
            onClose={() => onAdding(null)}
            onCreated={(client) => {
              onAdding(null);
              setPendingRow(client.row);
              reload();
            }}
          />
        )}
        {/* Клиент, зарегистрировавшийся сам: по его ID или своей ссылкой */}
        {adding === 'link' && <LinkClient onClose={() => onAdding(null)} />}

        <div className="client-search-row">
          <Search value={query} onChange={setQuery} placeholder="Поиск по имени" />
          <div className="header-add">
            <button
              type="button"
              className="button button--primary client-add-button"
              aria-label="Добавить клиента"
              aria-haspopup="menu"
              aria-expanded={addMenu}
              onClick={() => { setAddMenu((open) => !open); haptic(); }}
            >
              <IconPlus size={18} />Добавить
            </button>
            {addMenu && (
              <>
                <div className="header-add__scrim" onClick={() => setAddMenu(false)} aria-hidden="true" />
                <div className="header-add__menu" role="menu" aria-label="Добавить клиента">
                  <button type="button" role="menuitem" className="header-add__item"
                    onClick={() => { setAddMenu(false); onAdding('add'); haptic(); }}>
                    <IconUserPlus size={18} />Добавить клиента
                  </button>
                  <button type="button" role="menuitem" className="header-add__item"
                    onClick={() => { setAddMenu(false); onAdding('link'); haptic(); }}>
                    <IconLink size={18} />Привязать по ID или ссылке
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
        <Chips items={filters} value={tile ? '' : filter} onChange={(v) => { setTodo(null); setFilter(v); }} />

        {filter === 'splits' && !tile && (
          <AddSplit clients={clients} onCreated={(client) => { setPendingRow(client.row); reload(); }} />
        )}

        {/* Пустой список — под свой случай, с действием (аудит 24.10.2026):
            одно «Никого не нашлось» встречало и в пустой день, и нового
            тренера без клиентов */}
        {shown.length === 0 && (
          !clients.length && filter !== 'tests' ? (
            <Empty
              icon={IconUserPlus}
              title="Добавьте первого клиента"
              text="В карточке — программа, оплаты и приглашение в приложение."
              action={<button type="button" className="button button--primary" onClick={() => onAdding('add')}>Добавить клиента</button>}
            />
          ) : query ? (
            <Empty
              icon={IconSearch}
              title="Ничего не нашлось"
              text={'По запросу «' + query + '»' + (filter === 'all' ? '' : ' в этом фильтре') + ' никого нет.'}
              action={<button type="button" className="button" onClick={() => setQuery('')}>Сбросить</button>}
            />
          ) : tile ? (
            <Empty
              icon={IconCheck}
              title="Здесь никого"
              action={<button type="button" className="button" onClick={() => setTodo(null)}>Ко всем</button>}
            />
          ) : filter === 'next' ? (
            <Empty
              icon={IconUsers}
              title="Сегодня занятий нет"
              action={<button type="button" className="button" onClick={() => setFilter('all')}>Все клиенты</button>}
            />
          ) : (
            <Empty
              icon={IconUsers}
              title="В этом фильтре никого"
              action={<button type="button" className="button" onClick={() => setFilter('all')}>Все клиенты</button>}
            />
          )
        )}

        {groupSplits(shown).map((g) => (g.split ? (
          <div className="split-group" key={'split-' + g.split}>
            <div className="split-group__items">
              {g.items.map(item)}
            </div>
            <div className="split-group__bracket" aria-label={'Сплит: ' + g.items.map((c) => c.name).join(' и ')}>
              <span className="split-group__line" />
              <span className="split-group__label">сплит</span>
            </div>
          </div>
        ) : item(g.items[0])))}
      </Section>
    </>
  );
}

/**
 * Участники одного сплита — подряд, одной группой, на месте первого из
 * них в списке (порядок фильтра сохраняется). Одиночка — группа из одного
 */
function groupSplits(list) {
  const groups = [];
  const bySplit = new Map();
  list.forEach((c) => {
    if (!c.splitOf) { groups.push({ split: null, items: [c] }); return; }
    if (!bySplit.has(c.splitOf)) {
      const g = { split: c.splitOf, items: [] };
      bySplit.set(c.splitOf, g);
      groups.push(g);
    }
    bySplit.get(c.splitOf).items.push(c);
  });
  return groups;
}

/** Дата приходится на сегодня — по часам телефона */
function isTodayLocal(iso) {
  const d = new Date(iso);
  const n = new Date();
  return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
}

/**
 * Строка списка клиентов (главная тренера, этап 4, макет
 * home-redesign-2026-11-19): аватар с обводкой состояния, время сегодня
 * синей пилюлей, тема тренировки цветом мышц, пакет билетиками. Вместо
 * «N тренировок за месяц · N дней назад» — только когда был.
 *
 * today — сегодняшнее ещё не проведённое занятие (summary.today.items, у
 * сплита — пары), noPlan — сигнал «нет программы» («Сводка»).
 */
function ClientItem({ c, s, onOpen: onOpenClient, today = null, noPlan = false }) {
  // «Нет данных» и «давно не приходил» — разные вещи, и лечатся
  // по-разному: первое чинит пересчёт календаря, второе — звонок
  // клиенту. Раньше оба показывались одним словом «пропал», которое
  // вдобавок путалось с листом «Пропащие» — а туда клиент попадает
  // только вручную и означает это совсем другое.
  const days = daysSince(c.lastTrainingDate);
  // Онлайн (FT-530): занятий с тренером нет — ни «нет данных»,
  // ни «не был N дней»; вместо них срок ведения
  const noData = days === null && !c.online;
  const paused = !!c.pause && c.pause.state === 'active';
  const isStale = !noData && !c.online && !paused && days > s.staleDays;
  const pauseChip = listChip(c.pause);
  const onlineLeft = c.online ? onlineDaysLeft(c.onlineUntil) : null;
  // Сплит: деньги пары — у плательщика; у остальных — кто платит
  const money = c.splitOf ? c.splitBalance : c.balance;
  // Время сегодня: занятие из ленты дня; старый сервер — ближайшая дата
  const todayAt = today ? today.at : (c.nextTrainingDate && isTodayLocal(c.nextTrainingDate) ? c.nextTrainingDate : null);
  const group = today && today.topic ? topGroups(today.topic.exercises, muscleTone, 1)[0] : null;
  const ring = ringOf(c, { money, noPlan: noPlan && !paused, today: !!todayAt });
  const pack = packOf(c, ticketRow);

  return (
    <button className="item cl-item" onClick={() => onOpenClient(c)}>
      <Avatar name={c.name} ring={ring} />
      <span className="cl-item__body">
        <span className="item__top">
          <span className="item__name">{c.name}</span>
          {c.splitOf && !c.splitPayer ? (
            <span className="item__amount small muted">платит {c.splitPayerName}</span>
          ) : (
            <span
              className="item__amount"
              style={{
                color: money < 0
                  ? 'var(--critical-text)'
                  : money > 0 ? 'var(--text)' : 'var(--text-muted)',
              }}
            >
              {formatMoney(money)}
            </span>
          )}
        </span>
        <span className="item__meta cl-item__meta">
          {todayAt && <span className="cl-time">{timeOf(todayAt)}</span>}
          {group && <span className={'cl-topic ' + muscleClass(group.tone)} title={today.topic.title}>{group.label.toLowerCase()}</span>}
          {pauseChip && <span className={'pause-tag pause-tag--' + pauseChip.tone}>{pauseChip.text}</span>}
          {money < 0 && <Tag tone="bad">долг</Tag>}
          {noPlan && !paused && <span className="cl-noplan">нет программы</span>}
          {c.program && c.program.attention && !paused && !noPlan && <Tag tone="warn">{c.program.text}</Tag>}
          {c.online ? (
            onlineLeft !== null && onlineLeft < 0
              ? <Tag tone="warn">онлайн · {onlineLabel(c.onlineUntil)}</Tag>
              : <span>онлайн · {onlineLabel(c.onlineUntil)}</span>
          ) : isStale ? (
            <Tag tone="warn">не был {days} {plural(days, 'день', 'дня', 'дней')}</Tag>
          ) : !noData && (
            <span>{relativeDays(c.lastTrainingDate)}</span>
          )}
          {/* Когда следующая — не сегодня: сегодняшняя уже пилюлей */}
          {c.nextTrainingDate && !todayAt && <span>дальше {formatWhen(c.nextTrainingDate)}</span>}
          {noData && <Tag>нет данных</Tag>}
          {/* Не приглашён — это задача тренера, а не свойство
              клиента: ни ссылки, ни Telegram у человека нет, и в
              кабинет он войти не может. */}
          {!c.chatId && !c.invited && !c.joined && <Tag tone="warn">не приглашён</Tag>}
        </span>
        {pack && (
          <span className="cl-pack" aria-label={'Оплачено вперёд: ' + pack.left + ' из ' + pack.total}>
            {Array.from({ length: pack.total }, (_, i) => (
              <i key={i} className={i < pack.used ? 'is-used' : pack.left === 1 ? 'is-last' : ''} />
            ))}
          </span>
        )}
      </span>
    </button>
  );
}

/**
 * Заведение клиента.
 *
 * Спрашиваем только ФИО. Цена, пакет и расписание появятся в карточке
 * своим чередом, а сейчас нужно другое: чтобы у человека как можно
 * быстрее был кабинет и ссылка в него. Всё остальное — потом.
 *
 * Открывается из «Добавить» рядом с поиском, закрывается «Отменой» —
 * onClose.
 */
function AddClient({ onCreated, onClose }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const submit = async (event) => {
    event.preventDefault();
    const value = name.trim();
    if (!value || busy) return;

    setBusy(true);
    setError(null);
    try {
      const created = await createClient(value);
      haptic('success');
      setName('');
      onCreated(created);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel pad className="add-client">
      <form onSubmit={submit}>
        <label className="field">
          <span className="field__label">ФИО клиента</span>
          <input
            className="field__input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Иван Иванов"
            autoComplete="off"
            autoFocus
            maxLength={120}
            required
          />
        </label>

        {error && <Note tone="critical">Не получилось завести клиента: {error.message || 'нет связи'}</Note>}

        <div className="add-client__actions">
          <button className="button button--primary" disabled={busy || !name.trim()}>
            {busy ? <IconRefresh size={16} /> : <IconUserPlus size={16} />}
            {busy ? 'Создаём…' : 'Создать карточку'}
          </button>
          <button
            className="button button--ghost"
            type="button"
            onClick={() => { setError(null); onClose(); }}
            disabled={busy}
          >
            Отмена
          </button>
        </div>

        <p className="add-client__hint">
          Карточка откроется сама: внизу «Обзора» — «Пригласить в приложение»,
          она даст ссылку, по которой клиент войдёт в свой кабинет.
        </p>
      </form>
    </Panel>
  );
}

/* ==================================================================
 * Сплиты: двое по одной программе, один баланс
 * ================================================================== */

// Номер существующей карточки и имя нового клиента — разные варианты.
function AddSplit({ clients, onCreated }) {
  const [open, setOpen] = useState(false);
  const [members, setMembers] = useState([{ name: '' }, { name: '' }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const available = clients.filter(c => !c.splitOf && !c.members?.length && !c.online && !c.payer)
    .sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  const change = (index, value) => {
    setMembers(prev => prev.map((item, i) => i === index ? value : item));
    setError(null);
  };
  const ready = members.every(m => m.row || m.name.trim().length >= 2);
  const submit = async (event) => {
    event.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      const created = await apiMutate('trainer.split.create', { members });
      haptic('success');
      setMembers([{ name: '' }, { name: '' }]);
      setOpen(false);
      onCreated(created);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <button className="button button--block" style={{ marginBottom: 12 }} onClick={() => setOpen(true)}>
        <IconUserPlus size={16} />
        Новый сплит
      </button>
    );
  }

  return (
    <Panel pad>
      <form className="split-form" onSubmit={submit}>
        <h2 className="section__title">Новый сплит</h2>
        {members.map((m, i) => (
          <div className="split-person" key={i}>
            <label className="field">
              <span className="field__label">Участник {i + 1}</span>
              <select className="field__input" disabled={busy} value={m.row || ''}
                onChange={e => change(i, e.target.value ? { row: Number(e.target.value) } : { name: '' })}>
                <option value="">Новый клиент</option>
                {available.map(c => <option key={c.row} value={c.row}
                  disabled={members.some(other => other.row === c.row && other !== m)}>{c.name}</option>)}
              </select>
            </label>
            {!m.row && <Field label="Имя" value={m.name} disabled={busy}
              placeholder={i === 0 ? 'Соня' : 'Юля'} onChange={name => change(i, { name })} />}
            {i > 1 && <button type="button" disabled={busy} className="button button--ghost"
              onClick={() => setMembers(prev => prev.filter((_, index) => index !== i))}>Убрать участника</button>}
          </div>
        ))}
        {members.length < 4 && (
          <button type="button" disabled={busy} className="button button--ghost"
            onClick={() => setMembers(prev => [...prev, { name: '' }])}>Добавить участника</button>
        )}
        <p className="small muted" style={{ margin: 0 }}>
          У каждого свой вход. Программа и журнал сплита начнутся с нуля. Участники увидят имена и результаты друг друга в общей тренировке.
          Личные деньги остаются на своих счетах. Оставшиеся бесплатные занятия станут общими. Сначала за всех платит первый участник.
        </p>
        {error && <div className="access-reset__error" role="alert">{error.message || 'Не получилось'}</div>}
        <div className="library__actions">
          <button className="button button--primary" disabled={busy || !ready}>
            {busy ? 'Заводим…' : 'Создать сплит'}
          </button>
          <button type="button" className="button button--ghost" disabled={busy} onClick={() => { setOpen(false); setError(null); }}>Отмена</button>
        </div>
      </form>
    </Panel>
  );
}

/**
 * Состав пары в карточке. У обычного клиента — «Сделать сплитом»:
 * пару, записанную одним человеком, можно разделить на участников.
 */
function ClientSplit({ client }) {
  const initial = client.members && client.members.length > 1 ? client.members : [];
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial.length ? initial : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const save = async (members) => {
    setBusy(true);
    setError(null);
    try {
      const result = await apiMutate('trainer.split.save', { clientRow: client.row, members });
      setSaved(result.members);
      setDraft(result.members.length ? result.members : null);
      haptic('success');
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  if (!draft) {
    return (
      <button className="button button--ghost access-reset__trigger" onClick={() => setDraft(['', ''])}>
        <IconUsers size={16} />
        Сделать сплитом
      </button>
    );
  }

  const clean = draft.map((n) => n.trim()).filter(Boolean);
  const changed = clean.join('|') !== saved.join('|');

  return (
    <div className="client-split">
      <strong className="small">Сплит</strong>
      <p className="small muted" style={{ margin: '2px 0 8px' }}>
        Имена — как у серий замеров. Переименование переносит веса и замеры участника.
      </p>
      {draft.map((n, i) => (
        <input
          key={i}
          className="field__input"
          aria-label={'Участник ' + (i + 1)}
          value={n}
          maxLength={60}
          disabled={busy}
          onChange={(e) => setDraft((prev) => prev.map((x, k) => (k === i ? e.target.value : x)))}
        />
      ))}
      <div className="library__actions">
        {changed && (
          <button className="button button--primary" disabled={busy || clean.length < 2} onClick={() => save(clean)}>
            {busy ? 'Сохраняем…' : 'Сохранить состав'}
          </button>
        )}
        {/* «Отмена» — сразу за главной: у новой пары закрывает форму, у
            сохранённой возвращает прежний состав. «Не сплит» стояла на её
            месте, а делала другое — разбирала пару; теперь это отдельное
            действие «Убрать сплит» (аудит 24.10.2026) */}
        {(saved.length === 0 || changed) && (
          <button className="button button--ghost" disabled={busy} onClick={() => setDraft(saved.length ? saved : null)}>Отмена</button>
        )}
        {draft.length < 4 && <button className="button button--ghost" disabled={busy} onClick={() => setDraft((p) => [...p, ''])}>Ещё участник</button>}
        {saved.length > 0 && <button className="button button--ghost danger" disabled={busy} onClick={() => save([])}>Убрать сплит</button>}
      </div>
      {saved.length > 1 && !changed && <SeparateSplit client={client} members={saved} />}
      {error && <div className="access-reset__error" role="alert">{error.message || 'Не получилось'}</div>}
    </div>
  );
}

/**
 * «Разделить на карточки» (30.09.2026): у каждого участника своя карточка
 * — обзор, прогресс, питание, вход; программа, журнал и деньги остаются
 * общими у пары. Необратимо, поэтому второе нажатие — подтверждение.
 */
function SeparateSplit({ client, members }) {
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      await apiMutate('trainer.split.separate', { clientRow: client.row });
      setDone(true);
      haptic('success');
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
      setAsk(false);
    }
  };

  if (done) return <Note tone="good" icon={IconCheck}>Разделено: в списке клиентов теперь {members.join(' и ')} — в скобке «сплит».</Note>;

  return (
    <div style={{ marginTop: 10 }}>
      <p className="small muted" style={{ margin: '0 0 6px' }}>
        Отдельные карточки: у каждого свои обзор, прогресс, питание и вход. Программа, журнал и деньги — общие у пары.
      </p>
      {ask ? (
        <Confirm
          text="Собрать пару обратно будет нельзя."
          action="Разделить"
          busy={busy}
          busyText="Разделяем…"
          onConfirm={run}
          onCancel={() => setAsk(false)}
        />
      ) : (
        <button className="button button--ghost" onClick={() => setAsk(true)}>Разделить на карточки</button>
      )}
      {error && <div className="access-reset__error" role="alert">{error.message || 'Не получилось'}</div>}
    </div>
  );
}

/**
 * Карточка участника сплита (30.09.2026): с кем в паре и кто платит.
 * Плательщик — тот, в чьей карточке вносят оплату; деньги при этом общие,
 * у пары, и смена плательщика ничего не пересчитывает.
 */
function SplitMember({ client }) {
  const { data } = useData('trainer.clients', {}, []);
  const [payerRow, setPayerRow] = useState(client.splitPayerRow || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(false);

  const all = (data && data.clients) || [];
  // Сначала участники этой пары, затем остальные клиенты — кто платит за
  // пару как в семье (например, родитель за двоих детей)
  const members = all.filter((c) => c.splitOf === client.splitOf);
  const others = all.filter((c) => c.splitOf !== client.splitOf && !c.pairHidden && !c.test)
    .sort((a, b) => a.name.localeCompare(b.name, 'ru'));

  const choose = async (value) => {
    const row = Number(value);
    if (!row || row === Number(payerRow)) return;
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await apiMutate('trainer.split.payer', { clientRow: client.row, payerRow: row });
      setPayerRow(row);
      setSaved(true);
      haptic('success');
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="client-split">
      <strong className="small">Сплит</strong>
      <p className="small muted" style={{ margin: '2px 0 8px' }}>
        Программа и деньги общие у пары ({client.splitName}); замеры, шаги и питание — свои.
      </p>
      <label className="field">
        <span className="field__label">Кто платит за пару</span>
        <select className="field__input" value={payerRow} disabled={busy || !all.length} onChange={(e) => choose(e.target.value)}>
          {!payerRow && <option value="">—</option>}
          <optgroup label="Участники пары">
            {members.map((c) => <option key={c.row} value={c.row}>{c.name}</option>)}
          </optgroup>
          <optgroup label="Другой клиент (семья)">
            {others.map((c) => <option key={c.row} value={c.row}>{c.name}</option>)}
          </optgroup>
        </select>
      </label>
      <p className="small muted" style={{ margin: '4px 0 0' }}>
        Участник пары — деньги у пары, оплату вносите в его карточке. Другой клиент — занятия пары и
        одиночные списываются с его баланса, и участники попадают в его семью.
      </p>
      {saved && <Note tone="good" icon={IconCheck}>Сохранено — следующие занятия спишутся с нового плательщика.</Note>}
      {error && <div className="access-reset__error" role="alert">{error.message || 'Не получилось'}</div>}
    </div>
  );
}

/* ==================================================================
 * Семья: плательщик и те, за кого он платит
 * ================================================================== */

/**
 * Участие в семье — галочка на каждого человека. Общий кошелёк ещё не
 * согласие показывать свои замеры, поэтому по умолчанию выключено, и
 * видят друг друга только те, кому тренер включил.
 */
function ClientFamily({ client }) {
  const [family, setFamily] = useState(client.family);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const toggle = async (enabled) => {
    setBusy(true);
    setError(null);
    try {
      const result = await apiMutate('trainer.client.family', { clientRow: client.row, enabled });
      setFamily(result.family);
      haptic('success');
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const others = family.members.map((m) => m.name + (m.archived ? ' (в архиве)' : '') + (m.enabled ? '' : ' (не включён)')).join(', ');

  return (
    <div className="client-family">
      {/* Действует сразу — переключатель, а не галочка (аудит 24.10.2026) */}
      <Switch checked={family.enabled} disabled={busy} onChange={toggle}>Семья</Switch>
      <div className="small muted">
        {family.enabled
          ? 'Включено: тренировки и показатели видны всем включённым в семье. Деньги и питание скрыты.'
          : 'Включите, чтобы семья видела тренировки и показатели друг друга. Деньги и питание не показываются.'}
        {' '}В семье: {others}.
      </div>
      {error && <div className="access-reset__error" role="alert">Не получилось: {error.message || 'сервер не ответил'}</div>}
    </div>
  );
}

/* ==================================================================
 * Управление карточкой клиента (FT-613)
 * ================================================================== */

/**
 * Всё, что тренер делает с карточкой, а не с занятиями, — в конце
 * «Обзора», двумя пунктами: «Доступ в приложение» и «Изменить карточку».
 *
 * До 18.10.2026 это была панель над вкладками, одинаковая во всех
 * разделах: баланс, цена, ключ, флажки, приглашение, сброс доступа —
 * двенадцать вещей вперемешку, и над «Оплатами» и «Тренировками» она
 * съедала первый экран. Баланс и цена теперь в «Оплатах» (и главной
 * цифрой «Обзора»), «Глазами клиента» — значок в шапке, остальное
 * разложено по смыслу: кто и как входит — отдельно от того, что за
 * клиент.
 *
 * Раскрывается на месте, а не окном (impeccable: модальное окно — не
 * первая мысль): пункт за раз, второй закрывает первый. Не приглашённому
 * клиенту «Доступ» открыт сразу — у новой карточки это первое дело.
 */
export function ClientManage({ client }) {
  // joined — уже входил по ссылке или почте (сервер, trainerClients)
  const invited = !!(client.chatId || client.invited || client.joined);
  const [open, setOpen] = useState(invited ? '' : 'access');
  const toggle = (id) => { setOpen((cur) => (cur === id ? '' : id)); haptic(); };
  const split = client.members && client.members.length > 1;

  return (
    <Section title="Связь и настройки">
      <Panel className="manage">
        <ClientContacts clientRow={client.row} />

        <ManageGroup
          id={'manage-access-' + client.row}
          Icon={IconKey}
          title="Доступ в приложение"
          status={invited ? 'ссылка, привязка, выход со всех устройств' : <Tag tone="warn">не приглашён</Tag>}
          open={open === 'access'}
          onToggle={() => toggle('access')}
        >
          {/* У сплита ссылка у каждого: свой кабинет, свои веса и замеры */}
          {split
            ? client.members.map((m, i) => <ClientInviteLink key={m} client={client} member={i} memberName={m} quiet={i > 0} />)
            : <ClientInviteLink client={client} />}

          {/* Скачал приложение и зарегистрировался сам — связать с этой карточкой */}
          {!split && <LinkExisting client={client} />}

          <CloseAccess client={client} />
        </ManageGroup>

        <ManageGroup
          id={'manage-edit-' + client.row}
          Icon={IconSliders}
          title="Изменить карточку"
          status={cardSummary(client)}
          open={open === 'edit'}
          onToggle={() => toggle('edit')}
        >
          <ClientEdit client={client} />

          <div className="manage__part">
            <OnlineFlag client={client} />
            <TestFlag client={client} />
            {client.family && <ClientFamily client={client} />}
            {client.splitOf ? <SplitMember client={client} /> : <ClientSplit client={client} />}
          </div>

          <div className="manage__part">
            <ArchiveButton client={client} />
            {/* Номер и ключ карточки нужны только при обращении в поддержку —
                так и подписано, без «строки» из времён таблицы (аудит 24.10.2026) */}
            <p className="manage__tech">
              Для поддержки: карточка № {client.row}
              {client.clientKey && <> · ключ <code>{client.clientKey}</code></>}
            </p>
          </div>
        </ManageGroup>
      </Panel>
    </Section>
  );
}

/** Что у карточки особенного — строкой под «Изменить карточку» */
function cardSummary(client) {
  const marks = [
    client.online && 'онлайн-ведение',
    (client.splitOf || (client.members && client.members.length > 1)) && 'вдвоём (сплит)',
    client.payer && 'платит ' + client.payer,
    client.test && 'тестовый',
  ].filter(Boolean);
  return marks.length ? marks.join(' · ') : 'имя, цена, пакет, откуда пришёл, онлайн-ведение, занятия вдвоём, архив';
}

/**
 * Пункт с раскрытием. Кнопка — вся строка: попасть пальцем легко, а
 * стрелка показывает, раскрыт ли пункт, без слов «Подробнее»/«Свернуть».
 */
function ManageGroup({ id, Icon, title, status, open, onToggle, children }) {
  return (
    <div className={'manage__group' + (open ? ' manage__group--open' : '')}>
      <button type="button" className="manage__row" aria-expanded={open} aria-controls={id} onClick={onToggle}>
        <span className="manage__icon"><Icon size={20} /></span>
        <span className="manage__text">
          <span className="manage__title">{title}</span>
          {status && <span className="manage__status">{status}</span>}
        </span>
        <IconChevron size={18} className="manage__chevron" />
      </button>
      {open && <div className="manage__body" id={id}>{children}</div>}
    </div>
  );
}

/**
 * «Закрыть все входы» — было «Сбросить доступ», и из названия не было
 * понятно, что случится. Теперь сказано до нажатия: когда это нужно и что
 * останется. Подтверждение — на месте, а не окном: окно подтверждают не
 * читая, а здесь перед глазами, что именно закроется.
 */
function CloseAccess({ client }) {
  const [access, setAccess] = useState({
    confirming: false,
    unlinkTelegram: false,
    busy: false,
    error: null,
    done: null,
    linked: !!client.chatId,
  });

  const run = async () => {
    if (access.busy) return;
    setAccess((s) => ({ ...s, busy: true, error: null, done: null }));

    try {
      const result = await resetClientAccess(client.row, access.unlinkTelegram);
      setAccess((s) => ({
        ...s,
        busy: false,
        confirming: false,
        error: null,
        done: result,
        linked: s.unlinkTelegram ? false : s.linked,
        unlinkTelegram: false,
      }));
      haptic('success');
    } catch (error) {
      setAccess((s) => ({ ...s, busy: false, error, done: null }));
    }
  };

  return (
    <div className="manage__part">
      <strong className="manage__label">Выход со всех устройств</strong>
      <p className="manage__hint">
        Если телефон потерян или ссылку переслали не тому: ссылка входа перестанет работать,
        все телефоны и браузеры выйдут из кабинета. Тренировки, замеры и оплаты останутся —
        потом выдайте клиенту новую ссылку.
      </p>

      {access.done && (
        <div className="access-reset__result" role="status">
          Все входы закрыты: устройства выйдут при следующем открытии.
          {access.done.revokedLinks > 0 && ' Ссылка отозвана — выдайте новую, когда понадобится.'}
          {access.done.unlinked && ' Telegram отвязан.'}
        </div>
      )}

      {access.error && (
        <div className="access-reset__error" role="alert">
          Не получилось закрыть входы: {access.error.message || 'сервер не ответил'}
        </div>
      )}

      {/* Кнопка доступна всегда: закрыть надо уметь любой вход — и ссылку,
          и уже открытые кабинеты */}
      {!access.confirming && (
        <button
          className="button button--ghost access-reset__trigger"
          onClick={() => setAccess((s) => ({ ...s, confirming: true, error: null, done: null }))}
          disabled={access.busy}
        >
          <IconExit size={16} />
          Закрыть все входы
        </button>
      )}

      {access.confirming && (
        <div className="access-reset">
          <div className="small">
            Клиент выйдет на всех устройствах, ссылка входа перестанет работать.
            Данные останутся без изменений.
          </div>

          {/* Отвязка нужна только тем, у кого Telegram вообще привязан */}
          {access.linked && (
            <label className={'access-reset__option' + (!client.clientKey ? ' access-reset__option--disabled' : '')}>
              <input
                type="checkbox"
                checked={access.unlinkTelegram}
                disabled={access.busy || !client.clientKey}
                onChange={(event) => setAccess((s) => ({ ...s, unlinkTelegram: event.target.checked }))}
              />
              <span>
                <strong>Отвязать Telegram</strong>
                <span>
                  Старый вход через бота перестанет работать. Дальше клиент
                  заходит по ссылке, как все новые.
                  {!client.clientKey && ' У этой карточки нет ключа приглашения — отвязать пока нельзя.'}
                </span>
              </span>
            </label>
          )}

          <div className="access-reset__actions">
            <button className="button button--critical" onClick={run} disabled={access.busy}>
              {access.busy ? 'Закрываем…' : 'Да, закрыть входы'}
            </button>
            <button
              className="button button--ghost"
              onClick={() => setAccess((s) => ({ ...s, confirming: false, unlinkTelegram: false, error: null }))}
              disabled={access.busy}
            >
              Отмена
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ==================================================================
 * Финансы
 * ================================================================== */

/**
 * Правка карточки: имя, цена, размер пакета, плательщик, архив.
 *
 * Последнее, ради чего тренер открывал таблицу с телефона. Свёрнут весь
 * пункт «Изменить карточку» (FT-613), поэтому сама форма внутри открыта
 * сразу — второй кнопки «Изменить» за первой не нужно.
 *
 * Отправляем только изменённое. Это не экономия запроса: на той стороне
 * отсутствующее поле значит «не трогай», и форма, где поправили одну
 * цену, не должна обнулить остальное.
 */
function ClientEdit({ client }) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const [saved, setSaved] = useState(false);

  const initial = {
    name: client.name || '',
    price: client.price === null || client.price === undefined ? '' : String(client.price),
    packageCount: client.packageCount === null || client.packageCount === undefined ? '' : String(client.packageCount),
    payer: client.payer || '',
    // Откуда пришёл (FT-653) — категория для сводки, сторона «Маркетинг»
    source: client.source || '',
  };

  const [form, setForm] = useState(initial);

  const set = (field, value) => {
    setForm((f) => ({ ...f, [field]: value }));
    setFailure(null);
    setSaved(false);
  };

  const save = async () => {
    const changes = {};
    Object.keys(initial).forEach((field) => {
      if (String(form[field]).trim() !== String(initial[field]).trim()) changes[field] = form[field];
    });

    if (!Object.keys(changes).length) {
      setFailure(new Error('Ничего не изменилось.'));
      return;
    }

    setBusy(true);
    setFailure(null);
    try {
      await apiMutate('trainer.client.update', { clientRow: client.row, ...changes });
      setSaved(true);
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(false);
    }
  };

  const dirty = Object.keys(initial).some((field) => String(form[field]).trim() !== String(initial[field]).trim());

  return (
    <div className="client-edit">
      <Field label="ФИО" inputMode="text" value={form.name} onChange={(v) => set('name', v)} disabled={busy} />

      <div className="field-row">
        <Field label="Цена за тренировку" inputMode="numeric" value={form.price} onChange={(v) => set('price', v)} disabled={busy} />
        <Field label="Размер пакета" inputMode="numeric" value={form.packageCount} onChange={(v) => set('packageCount', v)} disabled={busy} />
      </div>

      {/* Плательщик — из списка клиентов: так клиента добавляют в семью
          (семья — это плательщик и те, за кого он платит). У участника
          сплита плательщик выбирается в блоке «Сплит» — за пару */}
      {!client.splitOf && (
        <PayerSelect client={client} value={form.payer} onChange={(v) => set('payer', v)} disabled={busy} />
      )}

      {/* Откуда узнал о тренере — для сводки («Откуда приходят новые»).
          Список, а не свободное поле: это категория, а не заметка */}
      <label className="field">
        <span className="field__label">Откуда пришёл</span>
        <select className="field__input" value={form.source} disabled={busy} onChange={(e) => set('source', e.target.value)}>
          <option value="">Не отмечено</option>
          {SOURCES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      </label>

      {failure && <Note tone="critical" icon={IconAlert}>{failure.message || 'Не получилось сохранить'}</Note>}
      {saved && !failure && <Note tone="good" icon={IconCheck}>Сохранено. Изменения появятся в карточке через несколько секунд.</Note>}

      <div className="client-edit__actions">
        <button className="button button--primary" onClick={save} disabled={busy || !dirty}>
          {busy ? 'Сохраняем…' : 'Сохранить'}
        </button>
        {dirty && (
          <button className="button" onClick={() => { setForm(initial); setFailure(null); }} disabled={busy}>
            Вернуть как было
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Онлайн-ведение (FT-530, 15.10.2026). Клиент сам строит график, занятий
 * с тренером нет — оплачен месяц ведения. Перевести можно туда и обратно;
 * «+ месяц» продлевает от конца срока (или от сегодня, если он прошёл).
 * Сохраняется сразу, как «Тестовый клиент».
 */
function OnlineFlag({ client }) {
  const [on, setOn] = useState(!!client.online);
  const [until, setUntil] = useState(client.onlineUntil || '');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');

  const save = async (patch, undo) => {
    setBusy(true);
    setFailure('');
    try {
      await apiMutate('trainer.client.update', { clientRow: client.row, ...patch });
    } catch (error) {
      undo();
      setFailure(error.message || 'Не получилось сохранить');
    } finally {
      setBusy(false);
    }
  };

  const toggle = (value) => {
    const was = on;
    setOn(value);
    save({ online: value }, () => setOn(was));
  };

  const setDay = (value) => {
    const was = until;
    setUntil(value);
    save({ onlineUntil: value }, () => setUntil(was));
  };

  const left = onlineDaysLeft(until);

  return (
    <div className="client-online">
      {/* Сохраняется сразу — переключатель iOS, а не галочка формы (аудит 24.10.2026) */}
      <Switch checked={on} disabled={busy} onChange={toggle}>Онлайн-ведение</Switch>
      <div className="small muted">
        Сам строит график, оплачен месяц ведения. В списке — фильтр «Онлайн».
      </div>
      {on && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', marginTop: 8 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <Field label="Оплачено по" type="date" value={until} onChange={setDay} disabled={busy} />
          </div>
          <button type="button" className="button" disabled={busy} onClick={() => { haptic(); setDay(addOnlineMonth(until)); }}>
            + месяц
          </button>
        </div>
      )}
      {on && left !== null && left < 0 && (
        <Note tone="warn" icon={IconAlert}>Срок ведения истёк — {onlineLabel(until).replace('срок истёк ', '')}.</Note>
      )}
      {failure && <Note tone="critical" icon={IconAlert}>{failure}</Note>}
    </div>
  );
}

/**
 * Флажок «Тестовый клиент» (30.09.2026): такие клиенты в списке —
 * отдельным разделом внизу. Сохраняется сразу, без формы.
 */
function TestFlag({ client }) {
  const [on, setOn] = useState(!!client.test);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');

  const toggle = async (value) => {
    setBusy(true);
    setFailure('');
    setOn(value);
    try {
      await apiMutate('trainer.client.update', { clientRow: client.row, test: value });
    } catch (error) {
      setOn(!value);
      setFailure(error.message || 'Не получилось сохранить');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="client-test">
      <Switch checked={on} disabled={busy} onChange={toggle}>Тестовый клиент</Switch>
      <div className="small muted">Уходит из списка и статистики; найти — фильтр «Тестовые».</div>
      {failure && <Note tone="critical" icon={IconAlert}>{failure}</Note>}
    </div>
  );
}

/**
 * «В архив» — клиент уходит из списка, история занятий и оплат остаётся
 * (выручка прошлых месяцев не меняется). Удаление карточки это бы сломало,
 * поэтому кнопки «удалить» нет.
 *
 * Архив обратим, поэтому без вопроса: уходит сразу, внизу «Клиент в
 * архиве · Вернуть», на сервер — через несколько секунд, если не вернули
 * (pendingDelete.jsx; правило DESIGN-APP.md §6, аудит 24.10.2026). Раньше
 * спрашивало «Да, в архив» синей кнопкой, как у обычного действия.
 */
function ArchiveButton({ client }) {
  const [done, setDone] = useState(false);
  const [failure, setFailure] = useState('');
  const del = usePendingDelete(() => apiMutate('trainer.client.update', { clientRow: client.row, archived: true }), {
    onDone: () => { setDone(true); haptic('success'); },
    onError: (error) => setFailure(error.message || 'Не получилось'),
  });

  if (done) return <Note tone="good" icon={IconCheck}>В архиве — из списка клиентов уберётся после обновления.</Note>;

  const leaving = del.hidden(client.row);
  return (
    <div className="client-archive">
      <strong className="manage__label">Архив</strong>
      <p className="manage__hint">
        Клиент уйдёт из списка, история занятий и оплат останется. Вернуть — «Клиенты» → «Ушедшие».
      </p>
      {!leaving && (
        <button className="button button--ghost access-reset__trigger" onClick={() => { setFailure(''); del.remove(client.row, client, 'Клиент в архиве'); }}>
          <IconDeparted size={16} />
          В архив
        </button>
      )}
      {failure && <Note tone="critical" icon={IconAlert}>{failure}</Note>}
      {del.bar}
    </div>
  );
}

/**
 * Плательщик из списка клиентов (30.09.2026): выбрал «Евгений Беляков» —
 * клиент в его семье, занятия списываются с его баланса. Сервер хранит
 * плательщика по ФИО, поэтому значение — имя. Прежнее имя, которого в
 * списке нет (опечатка, ушедший клиент), остаётся выбранным, чтобы форма
 * его не стёрла.
 */
function PayerSelect({ client, value, onChange, disabled }) {
  const { data } = useData('trainer.clients', {}, []);
  const others = ((data && data.clients) || [])
    .filter((c) => c.row !== client.row && !c.pairHidden && !c.splitOf && !c.test)
    .sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  const known = !value || others.some((c) => c.name === value);

  return (
    <label className="field">
      <span className="field__label">Плательщик (семья)</span>
      <select className="field__input" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        <option value="">Платит сам</option>
        {!known && <option value={value}>{value}</option>}
        {others.map((c) => <option key={c.row} value={c.name}>{c.name}</option>)}
      </select>
      <span className="field__hint">Если за клиента платит другой клиент — выберите его: клиент попадёт в его семью</span>
    </label>
  );
}

/**
 * Контакты клиента из его профиля.
 *
 * Профиль заполняет сам клиент, и заполняет он его ради этой минуты:
 * тренеру нужно позвонить или написать. Поэтому здесь не форма, а
 * готовые ссылки — нажал и попал в разговор.
 *
 * Пусто — так и говорим: тренер должен понимать, что это не поломка, а
 * «клиент ещё не заполнил».
 */
function ClientContacts({ clientRow }) {
  const [state, setState] = useState({ loading: true, profile: null, age: null });

  useEffect(() => {
    let alive = true;

    apiPublic('profile.get', { clientRow })
      .then((r) => { if (alive) setState({ loading: false, profile: r.profile, age: r.age }); })
      .catch(() => { if (alive) setState({ loading: false, profile: null, age: null }); });

    return () => { alive = false; };
  }, [clientRow]);

  // Пока контакты едут — заглушка их высоты: раньше блок появлялся позже
  // и сдвигал «Доступ» и «Изменить карточку» под пальцем (аудит 24.10.2026)
  if (state.loading) {
    return (
      <div className="client-contacts" aria-busy="true" aria-label="Контакты загружаются">
        <div className="skeleton skeleton--line" />
      </div>
    );
  }

  const p = state.profile || {};

  return (
    <div className="client-contacts">
      {(p.phone || p.telegramUrl || p.email) ? (
        <>
          {p.phone && <a className="button button--ghost" href={'tel:' + p.phone}>{p.phone}</a>}
          {p.telegramUrl && (
            <a className="button button--ghost" href={p.telegramUrl} target="_blank" rel="noreferrer">Telegram</a>
          )}
          {p.email && <a className="button button--ghost" href={'mailto:' + p.email}>{p.email}</a>}
          {state.age ? <span className="small muted">{state.age} лет</span> : null}
        </>
      ) : (
        <span className="small muted">Контактов нет — клиент заполняет их у себя, в «Моих данных».</span>
      )}
    </div>
  );
}

/* ==================================================================
 * Ушедшие
 * ================================================================== */

/** «Вернуть» — клиент из архива снова в списке клиентов */
function RestoreClient({ row, onDone }) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const run = async () => {
    setBusy(true);
    setFailure('');
    try {
      await apiMutate('trainer.client.update', { clientRow: row, archived: false });
      haptic('success');
      onDone();
    } catch (error) {
      setFailure(error.message || 'Не получилось');
      setBusy(false);
    }
  };
  return (
    <div style={{ marginTop: 8 }}>
      <button className="button button--ghost" disabled={busy} onClick={run}>{busy ? 'Возвращаем…' : 'Вернуть в клиенты'}</button>
      {failure && <span className="small" role="alert"> {failure}</span>}
    </div>
  );
}

export function Lost() {
  const { loading, data, error, reload } = useData('trainer.lost', {}, []);

  if (loading) return <Loading lead={false} rows={3} />;
  if (error) return <ErrorState error={error} onRetry={reload} />;

  if (!data.clients || data.clients.length === 0) {
    return <Empty icon={IconDeparted} title="Список пуст" text="Никто не ушёл — это хорошая новость." />;
  }

  const unsettled = data.clients.filter((c) => c.balance !== 0);

  // Заголовок не повторяет название подраздела, оно уже в шапке —
  // здесь полезно другое: сколько их и сколько долгов осталось.
  return (
    <Section
      title={`${data.clients.length} ${plural(data.clients.length, 'человек', 'человека', 'человек')}`}
      note={unsettled.length ? `${unsettled.length} с незакрытым балансом` : 'все балансы закрыты'}
    >
      {data.clients.map((c, i) => (
        <div className="item item--static" key={c.row || 'sheet-' + i}>
          <div className="item__top">
            <span className="item__name">{c.name}</span>
            <span className="muted small nowrap">{formatDate(c.moveDate)}</span>
          </div>
          <div className="item__meta">
            <span>
              {c.trainings} {plural(c.trainings, 'тренировка', 'тренировки', 'тренировок')}
            </span>
            {c.auto && <Tag>больше 35 дней без занятий</Tag>}
            {/* Оплачено вперёд — сколько занятий: клиент вернётся, и их надо
                отработать; долг — суммой (решение владельца 01.10.2026) */}
            {/* За него платит тот, кто по-прежнему ходит: деньги у плательщика */}
            {c.payer && <Tag>платит {c.payer}</Tag>}
            {!c.payer && c.balance > 0 && (
              <Tag tone="warn">
                {c.price > 0
                  ? 'оплачено ' + Math.floor(c.balance / c.price) + ' ' + plural(Math.floor(c.balance / c.price), 'занятие', 'занятия', 'занятий') + ' · ' + formatMoney(c.balance)
                  : 'оплачено ' + formatMoney(c.balance)}
              </Tag>
            )}
            {!c.payer && c.balance < 0 && <Tag tone="bad">долг {formatMoney(-c.balance)}</Tag>}
          </div>
          {c.restorable && <RestoreClient row={c.row} onDone={reload} />}
        </div>
      ))}
    </Section>
  );
}

/* ==================================================================
 * Логи
 * ================================================================== */

export function Logs() {
  const { loading, data, error, reload } = useData('trainer.logs', { limit: 150 }, []);

  if (loading) return <Loading lead={false} rows={5} />;
  if (error) return <ErrorState error={error} onRetry={reload} />;

  if (!data.entries || data.entries.length === 0) {
    return <Empty icon={IconLog} title="Лог пуст" text="Здесь появятся записи о платежах, пересчётах и переносах." />;
  }

  return (
    <Section
      title="Последние события"
      note={`${data.entries.length} из ${data.total}`}
      action={
        <button className="button button--ghost" onClick={reload}>
          <IconRefresh size={15} />
          Обновить
        </button>
      }
    >
      {data.entries.map((e, i) => {
        const result = String(e.result || '');
        const kind = result.indexOf('❌') === 0 ? 'bad'
          : result.indexOf('⚠️') === 0 ? 'warn'
          : result.indexOf('✅') === 0 ? 'good' : undefined;

        // Плашка не переносится, и длинный текст ошибки раздвигал экран
        // вбок. В плашке — короткий статус, подробности — строкой ниже.
        const text = result.replace(/^[✅❌⚠️]+\s*/, '');
        const long = text.length > 24;
        const label = !text
          ? (kind === 'bad' ? 'Ошибка' : kind === 'warn' ? 'Внимание' : kind === 'good' ? 'Готово' : 'без статуса')
          : !long ? text
          : kind === 'bad' ? 'Ошибка' : kind === 'warn' ? 'Внимание' : kind === 'good' ? 'Готово' : 'Подробнее ниже';

        return (
          <div className="item item--static" key={i}>
            <div className="item__top">
              <span className="item__name">{e.action}</span>
              <Tag tone={kind}>{label}</Tag>
            </div>
            <div className="item__meta">
              <span>{e.at}</span>
              {e.client && <span>{e.client}</span>}
            </div>
            {long && (
              <div className={'small log__result' + (kind === 'bad' ? ' log__result--bad' : '')}>{text}</div>
            )}
            {e.details && (
              <div className="small muted" style={{ marginTop: 5 }}>{e.details}</div>
            )}
          </div>
        );
      })}
    </Section>
  );
}

/* ==================================================================
 * Листы таблицы
 * ================================================================== */

export function Sheets() {
  const list = useData('trainer.sheets', {}, []);
  const [selected, setSelected] = useState(null);

  useBackGesture(() => setSelected(null), !!selected);

  if (list.loading) return <Loading lead={false} rows={5} />;
  if (list.error) return <ErrorState error={list.error} onRetry={list.reload} />;

  if (selected) return <SheetView name={selected} onBack={() => setSelected(null)} />;

  return (
    <Section title={list.data.spreadsheetName} note="любой лист таблицы, как есть">
      {list.data.sheets.map((sh) => (
        <button className="item" key={sh.name} onClick={() => { captureScreen(); setSelected(sh.name); }}>
          <div className="item__top">
            <span className="item__name">{sh.name}</span>
            <span className="muted small nowrap">
              {sh.rows} {plural(sh.rows, 'строка', 'строки', 'строк')}
            </span>
          </div>
        </button>
      ))}
    </Section>
  );
}

function SheetView({ name, onBack }) {
  const { loading, data, error, reload } = useData('trainer.sheet', { name, limit: 300 }, [name]);

  return (
    <>
      <BackButton label="К списку листов" onClick={onBack} />

      {loading && <Loading lead={false} rows={4} />}
      {error && <ErrorState error={error} onRetry={reload} />}

      {data && (
        <Section
          title={data.name}
          note={
            data.truncated
              ? `первые ${data.rows.length} из ${data.total} строк`
              : `${data.total} ${plural(data.total, 'строка', 'строки', 'строк')}`
          }
        >
          <Panel pad>
            <DataTable headers={data.headers} rows={data.rows} />
          </Panel>
        </Section>
      )}
    </>
  );
}

/* ==================================================================
 * Настройки
 * ================================================================== */

/**
 * Настройки приложения.
 *
 * Уведомления и выход; тема с 21.10.2026 — в «Оформлении» (Appearance.jsx)
 * вместе с персональными цветами. Раньше уведомления висели отдельным блоком прямо в
 * боковом меню, над списком разделов, — и это было не место: меню отвечает
 * на вопрос «куда пойти», а не «как оно себя ведёт». Настройка, которую
 * трогают один раз, стояла там, где каждый день ищут переход.
 */
export function Settings({ owner = false }) {
  return (
    <>
      {owner && <OnboardingSetting />}

      {/* Уведомления тренеру нужны не меньше, чем клиенту: отдых во время
          занятия он ведёт сам, и пуш о его конце приходит тому, кто это
          занятие открыл. */}
      <Section title="Уведомления">
        <PushSetting />
        <RestSignalSetting />
      </Section>

      {/* Выход стоит последним и сам прячется внутри Telegram: там выходить
          не из чего, см. SignOut */}
      <SignOut />
      <PrivacyLink />
    </>
  );
}
import OnboardingSetting from './OnboardingSetting.jsx';
