import React, { useEffect, useRef, useState } from 'react';
import { apiMutate } from '../api.js';
import { useData } from '../useData.js';
import { Field, Note, Sheet, Switch, Segmented } from '../ui.jsx';
import { IconSearch, IconUsers, IconUser, IconPlay, IconClock } from '../icons.jsx';
import { initials } from '../chat/chat-model.js';
import { addDays, dateValue, startOfDay } from './calendar-move.js';
import { BookingColor } from './BookingColor.jsx';
import { BookingDuration } from './BookingDuration.jsx';
import { bookingTime, bookingClients, bookingDuration, bookingOverlap, QUICK_DURATIONS } from './quick-booking.js';

// У общей записи один row. Для одиночного визита выбираем личную карточку.
export function bookingGroup(clients, row) {
  const selected = clients.find(c => Number(c.row) === Number(row));
  const pair = selected?.splitOf || (selected?.pairHidden && selected.row);
  if (!pair) return null;
  const members = clients.filter(c => !c.archived && Number(c.splitOf) === Number(pair));
  return members.length >= 2 ? { pair: Number(pair), members } : null;
}

export function BookingPeople({ clients, row, onChange, disabled, arrival = false, hideTitle = false }) {
  const group = bookingGroup(clients, row);
  if (!group) return null;
  const label = arrival ? 'Кто пришёл?' : 'Кто придёт';
  const items = [{ value: group.pair, label: arrival ? (group.members.length === 2 ? 'Оба' : 'Все') : 'Вместе' },
    ...group.members.map(c => ({ value: Number(c.row), label: c.name }))];
  const wrap = items.length > 3 || items.some(i => i.label.length > 9);
  return <div className="field cal-people">
    {!hideTitle && <span className="field__label">{label}</span>}
    <Segmented label={label} items={items.map((item, i) => i ? item : { ...item, label: <><IconUsers size={16} />{item.label}</> })} value={Number(row)} disabled={disabled} onChange={onChange}
      wrap={wrap} glide={!wrap} />
  </div>;
}

export function ArrivalInfo({ solo, booked = true }) {
  return <p className="split-info" aria-live="polite" key={solo?.row || 'pair'}>
    {solo ? <IconUser size={18} /> : <IconUsers size={18} />}
    <span>{solo ? solo.name : 'Вместе'}{booked && (solo ? (solo.splitPersonal ? ' · личная цена, свой счёт' : ' · личная цена, общий счёт') : ' · одна запись')}</span>
  </p>;
}

export function RepeatFields({ enabled, until, startsOn, disabled, onToggle, onUntil }) {
  return (
    <div className="cal-repeat">
      <Switch checked={enabled} disabled={disabled} onChange={onToggle}>Повторять каждую неделю</Switch>
      {enabled && <label className="field">
        <span className="field__label">До даты (пусто — пока не выключите)</span>
        <input className="field__input" type="date" min={startsOn} value={until} disabled={disabled} onChange={(e) => onUntil(e.target.value)} />
      </label>}
    </div>
  );
}

export function weeklyPayload(until) {
  return { until: until || null, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone };
}

export default function QuickBooking({ draft, clients, events, grid, onDuration, onChange, onChooseSlot, onClose, onMore, onDone, requestIdFor }) {
  const [search, setSearch] = useState('');
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState(null);
  const [historyEnd] = useState(() => startOfDay(addDays(new Date(), 1)));
  const history = useData('trainer.schedule', {
    from: addDays(historyEnd, -56).toISOString(), to: historyEnd.toISOString(), bookingHints: true,
  }, []);
  const entries = history.data?.events || [];
  const { at, personal, title, row, manualMinutes, repeat, until, color } = draft;
  const minutes = manualMinutes ?? (personal ? 60 : bookingDuration(row, entries, history.data?.lastDurations));
  useEffect(() => { onDuration(minutes); }, [minutes, onDuration]);
  const end = new Date(at.getTime() + minutes * 60000);
  const available = bookingClients(clients, entries, at, search);
  const selected = clients.find((c) => Number(c.row) === Number(row) && !c.archived);
  const split = !personal && bookingGroup(clients, row);
  const visible = all ? available : available.slice(0, 4);
  const conflictDay = dateValue(at);
  const conflicts = useData('trainer.schedule', {
    from: startOfDay(at).toISOString(), to: startOfDay(addDays(at, 15)).toISOString(), includeOverlaps: true,
  }, [conflictDay]);
  const overlapping = bookingOverlap(conflicts.data && !conflicts.stale ? conflicts.data.events : events, at.getTime(), end.getTime());
  const repeatInvalid = repeat && (at <= new Date() || (until && until < dateValue(at)));
  const change = (patch) => { setError(null); onChange(patch); };

  const save = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const payload = {
        personal, ...(personal ? { title: title.trim() } : { clientRow: Number(row) }),
        startsAt: at.toISOString(), minutes, color, ...(repeat ? { repeat: weeklyPayload(until) } : {}),
      };
      const result = await apiMutate('trainer.schedule.save', { ...payload, ...(repeat ? { requestId: requestIdFor(payload) } : {}) });
      onDone(result);
    } catch (failure) {
      setError(failure.message || 'Не удалось сохранить. Попробуйте ещё раз.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <Sheet title={personal ? 'Личное событие' : 'Новое занятие'} className="cal-quick" onClose={onClose} locked={busy}
      dirty={!!(row || title || repeat || manualMinutes || color)}>
      <div className={'cal-quick__body' + (split ? ' split-form' : '')}>
        <div className="cal-quick__when">
          <span>{at.toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'short' })} · {bookingTime(at, end)}</span>
          <button type="button" className="option cal-quick__personal" aria-pressed={personal}
            disabled={busy} onClick={() => change({ personal: !personal })}>Личное</button>
        </div>
        {grid && <button type="button" className="button button--ghost cal-quick__move" disabled={busy}
          onClick={onChooseSlot}>Передвинуть в сетке</button>}
        {personal ? (
          <label className="field">
            <span className="field__label">Название события</span>
            <input className="field__input" value={title} maxLength={120} disabled={busy} onChange={(e) => change({ title: e.target.value })} />
          </label>
        ) : (
          <div className="cal-quick__people">
            <div className="field__label">{!all && visible.some((c) => c.usual) ? 'Обычно в это время' : 'Клиенты'}</div>
            {all && <Field label="Поиск клиента" value={search} onChange={setSearch} />}
            <div className={'cal-quick__clients' + (all ? ' cal-quick__clients--expanded' : '')}>
              {visible.map((c, index) => (
                <button type="button" key={c.row} data-avatar-tone={index % 4} aria-label={c.name} aria-pressed={Number(row) === Number(c.row)} disabled={busy}
                  onClick={() => change({ row: c.row })}>
                  <span aria-hidden="true">{initials(c.name)}</span>
                  <b aria-hidden="true">{all ? c.name : c.name.split(' ')[0]}</b>
                  {c.usual && <small>Обычно</small>}
                </button>
              ))}
              <button type="button" disabled={busy} aria-expanded={all} aria-label={all ? 'Свернуть поиск' : 'Все · Поиск'}
                onClick={() => { setAll(!all); setSearch(''); }}>
                <span aria-hidden="true"><IconSearch size={19} /></span><b>{all ? 'Свернуть' : 'Все'}</b>
              </button>
            </div>
            {!visible.length && <p className="small muted">{search ? 'Клиенты не найдены' : 'Нет активных клиентов'}</p>}
          </div>
        )}
        {!personal && <BookingPeople clients={clients} row={row} disabled={busy} onChange={row => change({ row })} />}
        <BookingDuration value={minutes} onChange={(value) => change({ manualMinutes: value })}
          presets={split ? [45, 60, 75, 90, 120] : QUICK_DURATIONS} disabled={busy} />
        <BookingColor value={color} onChange={(value) => change({ color: value })} disabled={busy}
          preview={!grid && (personal ? title.trim() : selected?.name || 'Занятие')} />
        {history.data?.weeklyRepeat && <RepeatFields enabled={repeat} until={until} startsOn={dateValue(at)} disabled={busy}
          onToggle={(value) => change({ repeat: value })} onUntil={(value) => change({ until: value })} />}
        {repeatInvalid && <Note tone="warning">Выберите будущее время и дату окончания не раньше начала.</Note>}
        {overlapping && <Note tone="warning">Пересечение: {overlapping.clientName || overlapping.title} · {bookingTime(new Date(overlapping.startsAt), new Date(overlapping.endsAt))}</Note>}
        {error && <Note tone="critical">{error}</Note>}
        <div className="cal-quick__actions">
          <button type="button" className="button" disabled={busy} onClick={() => onMore(minutes, !!history.data?.weeklyRepeat)}>Ещё…</button>
          <button type="button" className="button button--primary" disabled={busy || repeatInvalid || (personal ? !title.trim() : !selected)} onClick={save}>
            {busy ? 'Сохраняем…' : personal ? 'Добавить событие' : selected ? 'Записать · ' + selected.name : 'Записать'}
          </button>
        </div>
      </div>
    </Sheet>
  );
}

// «Провести» из программы. Завтрашнюю запись старт сегодняшней
// тренировки не меняет. Вне расписания по-прежнему пишется только журнал.
export function SplitArrival({ clientRow, block, onStart, onClose }) {
  const { data, loading, stale, error, reload } = useData('client.overview', { clientRow }, [clientRow]);
  const [choice, setChoice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const split = data?.split;
  const next = data?.splitBooking;
  const booking = next && (new Date(next.startsAt) <= new Date() || dateValue(new Date(next.startsAt)) === dateValue(new Date())) ? next : null;
  const row = choice ?? booking?.clientRow ?? Number(clientRow);
  const members = split?.members || [];
  const solo = members.find(m => m.row === row);
  const start = async () => {
    setBusy(true);
    try {
      if (booking && booking.clientRow !== row) {
        await apiMutate('trainer.schedule.save', { id: booking.id, arrivalFrom: booking.clientRow,
          clientRow: row, startsAt: booking.startsAt, minutes: Math.round((Date.parse(booking.endsAt) - Date.parse(booking.startsAt)) / 60000) });
      }
      onStart(solo?.name, booking?.id);
    } catch (err) {
      setFailure(err.message || 'Не удалось отметить явку. Обновите расписание.');
      setBusy(false);
    }
  };
  return <Sheet title="Кто пришёл?" className="split-arrival" onClose={onClose} locked={busy}>
    {error || (!loading && stale) ? <button className="button" onClick={reload}>Обновить расписание</button>
      : loading ? <p>Проверяем расписание…</p> : <>
        <h3 className="split-block">{block.title}</h3>
        {split && <>
          <p className="split-info"><IconClock size={18} />{booking ? bookingTime(new Date(booking.startsAt), new Date(booking.endsAt)) : 'Без записи · только журнал'}</p>
          <BookingPeople clients={[{ row: split.pairRow, pairHidden: true }, ...members.map(m => ({ ...m, splitOf: split.pairRow }))]}
            row={row} onChange={setChoice} arrival hideTitle disabled={busy} />
          <ArrivalInfo solo={solo && {...solo, splitPersonal:data?.splitPersonal}} booked={!!booking} />
        </>}
        {failure && <Note tone="critical">{failure}</Note>}
        <button className="button button--primary button--block" disabled={busy} onClick={start}><IconPlay size={18} />Начать тренировку</button>
      </>}
  </Sheet>;
}
