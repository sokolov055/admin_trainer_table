import React, { useState } from 'react';
import { apiMutate } from '../api.js';
import { useData } from '../useData.js';
import { haptic } from '../telegram.js';
import { Deferred, lazyPage } from '../lazy.js';
import { IconAlert, IconCalendar, IconCheck, IconChevron, IconLog, IconUsers } from '../icons.jsx';
import { ErrorState, Loading, Note, Panel, Section, Sheet, formatMoney, formatWhen, plural } from '../ui.jsx';
import { SplitSessions, visitDay } from '../SplitHistory.jsx';
import { PaymentAvatar } from './PackageControls.jsx';
import { shortName } from './SplitRates.jsx';

const SplitBookingForm = lazyPage(() => import('./Schedule.jsx'), 'SplitBookingForm');
const lessons = (n) => n + ' ' + plural(n, 'занятие', 'занятия', 'занятий');

function Ring({ total, together }) {
  const part = total ? together / total * 100 : 0;
  return <div className="split-end__ring">
    <svg width="76" height="76" viewBox="0 0 76 76" aria-hidden="true">
      <circle cx="38" cy="38" r="32" />
      {total > together && <circle className="is-solo" cx="38" cy="38" r="32" pathLength="100"
        strokeDasharray={(100 - part) + ' 100'} transform={'rotate(' + (part * 3.6 - 90) + ' 38 38)'} />}
      {together > 0 && <circle className="is-together" cx="38" cy="38" r="32" pathLength="100"
        strokeDasharray={part + ' 100'} transform="rotate(-90 38 38)" />}
      <text x="38" y="47">{total}</text>
    </svg>
    <div className="split-end__legend">
      <strong>{lessons(total)}</strong>
      <span><i />{together} вдвоём</span>
      <span><i className="is-solo" />{total - together} по одному</span>
    </div>
  </div>;
}

function Accounts({ items, members }) {
  const shared = items.some((a) => a.shared);
  return <>
    <Panel pad>{items.map((a) => {
      const left = a.price > 0 && a.balance > 0 ? Math.floor(a.balance / a.price) : 0;
      const more = [left > 0 && lessons(left), a.gifts > 0 && a.gifts + ' ' + plural(a.gifts, 'подарок', 'подарка', 'подарков')].filter(Boolean);
      return <div className="split-end__person" key={a.name + a.shared}>
        {a.shared ? <span className="pkg-avatar split-end__shared" aria-hidden="true"><IconUsers size={18} /></span> : <PaymentAvatar name={a.name} />}
        <div><span>{a.shared ? 'Общий счёт' : a.name}</span>
          <strong className={a.balance < 0 ? 'split-end__debt' : ''}>{a.balance < 0 ? 'Долг ' + formatMoney(-a.balance) : formatMoney(a.balance)}</strong>
          {more.length > 0 && <span className="small muted">{more.join(' · ')}</span>}
        </div>
      </div>;
    })}</Panel>
    {shared && items.some((a) => a.shared && (a.balance || a.gifts)) && <p className="small muted">Общий счёт сохранится в архиве. На личные счета он сам не переводится.</p>}
    {!shared && items.some((a) => !members.some((m) => m.name === a.name)) && <p className="small muted">Баланс и пакет останутся у плательщика.</p>}
  </>;
}

/** Архив и история действующей пары — один экран; закрытая отличается датой */
function Archive({ data, onOpen }) {
  const pair = data.members;
  const who = (s) => {
    const names = [...new Set(s.exercises.map((e) => e.who).filter(Boolean))];
    if (names.length !== 1) return 'Вдвоём';
    const member = pair.find((m) => m.name === names[0]);
    return 'Только ' + (member ? shortName(member, pair) : names[0]);
  };
  return <div className="split-end">
    {data.closedAt && <Note tone="good">Сплит завершён {visitDay(data.closedAt)}</Note>}
    <Ring {...data} />
    {data.closedAt && <>
      <h3>Личные карточки</h3>
      <Panel>{pair.map((m) => {
        const open = onOpen(m.row);
        return open
          ? <button type="button" className="split-link" key={m.row} onClick={open}>
            <PaymentAvatar name={m.name} /><span>{m.name}</span><IconChevron size={18} /></button>
          : <div className="split-link" key={m.row}><PaymentAvatar name={m.name} /><span>{m.name}</span></div>;
      })}</Panel>
      <h3>Счета на день завершения</h3>
      <Accounts items={data.accounts} members={pair} />
    </>}
    <h3>История пары</h3>
    <SplitSessions sessions={data.sessions} caption={who} />
  </div>;
}

function LoadedArchive({ pair, onOpen }) {
  const { data, loading, error, reload } = useData('trainer.split.archive', { pair }, [pair]);
  if (loading) return <Loading rows={4} />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  return <Archive data={data} onOpen={onOpen} />;
}

function Closing({ clientRow, pair, onCancelBooking, onClosed }) {
  const { data, loading, error, reload } = useData('trainer.split.preview', { clientRow, pair }, [clientRow, pair], { live: 10000 });
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  if (loading) return <Loading rows={4} />;
  if (error) return <ErrorState error={error} onRetry={reload} />;

  const { booking, members } = data;
  const close = async () => {
    if (busy) return;
    setBusy(true); setFailure('');
    try {
      const archive = await apiMutate('trainer.split.close', { clientRow, pair });
      haptic('success');
      onClosed(archive);
    } catch (err) {
      setFailure(err.message || 'Сплит не завершён. Проверьте связь и повторите.');
      setBusy(false);
      reload();
    }
  };

  if (data.active) return <div className="split-end__wait" role="status">
    <IconUsers size={34} />
    <strong>{data.activeName ? data.activeName + ' тренируется' : 'Идёт тренировка пары'}</strong>
    <span className="muted">Сплит можно завершить после тренировки. Экран обновится сам.</span>
  </div>;

  if (booking) return <div className="split-end">
    <div className="split-end__wait">
      <IconCalendar size={34} />
      <strong>{booking.clientName}<br />{formatWhen(booking.startsAt)}</strong>
      <span className="muted">{booking.charged
        ? 'Занятие отменено со списанием. Сплит можно завершить, когда пройдёт его время.'
        : 'Проведите занятие или отмените запись.'}</span>
    </div>
    {!booking.charged && <div className="split-end__actions">
      <button type="button" className="button button--primary" onClick={() => onCancelBooking(data)}>К отмене записи</button>
    </div>}
  </div>;

  if (data.series) return <Note tone="warning">У пары включён повтор записей. Остановите его в расписании.</Note>;

  return <div className="split-end">
    <Accounts items={data.accounts} members={members} />
    <ul className="split-end__keeps">
      <li><IconCheck size={20} />У каждого останутся вход, счёт и свои результаты</li>
      <li><IconLog size={20} />Общая история сохранится в архиве сплитов</li>
      <li className="is-warn"><IconAlert size={20} />Общая программа закроется. Если она нужна, сначала сохраните её шаблоном</li>
    </ul>
    {failure && <Note tone="critical">{failure}</Note>}
    <div className="split-end__actions">
      <button type="button" className="button button--critical" disabled={busy} onClick={close}>
        {busy ? 'Завершаем…' : 'Завершить сплит'}
      </button>
    </div>
  </div>;
}

function SplitCard({ client, onSheet }) {
  const { data } = useData('trainer.split.preview', { clientRow: client.row, pair: client.splitOf }, [client.row, client.splitOf]);
  return <Section title="Сплит">
    <Panel pad className="split-end">
      <strong>{client.splitName}</strong>
      {data && <Ring {...data} />}
      <div className="split-end__actions">
        <button type="button" className="button" onClick={() => onSheet('history')}>История пары</button>
        <button type="button" className="button button--critical" onClick={() => onSheet('close')}>Завершить сплит</button>
      </div>
    </Panel>
  </Section>;
}

/**
 * Живёт в карточке всегда: после закрытия у клиента пропадает splitOf, а
 * открытый лист с архивом должен остаться на экране.
 */
export function SplitSection({ client, clients = [], onPartner }) {
  const [sheet, setSheet] = useState(null);
  const close = () => setSheet(null);
  const openCard = (row) => {
    if (row === client.row) return close;
    const card = clients.find((c) => c.row === row);
    return card && onPartner ? () => { close(); onPartner(card); } : null;
  };
  const show = (kind) => { haptic(); setSheet({ kind, pair: client.splitOf, name: client.splitName }); };
  const { kind, pair, name, archive, info } = sheet || {};
  return <>
    {client.splitOf && <SplitCard client={client} onSheet={show} />}
    {kind === 'cancel' && <Deferred fallback={<Loading rows={3} />}>
      <SplitBookingForm split={{ pairRow: pair, pairName: name, members: info.members }} booking={info.booking} mode="cancel"
        onClose={() => setSheet({ kind: 'close', pair, name })} onDone={() => setSheet({ kind: 'close', pair, name })} />
    </Deferred>}
    {sheet && kind !== 'cancel' && <Sheet title={kind === 'close' ? 'Завершить сплит?' : name} onClose={close}>
      {kind === 'close' && <Closing clientRow={client.row} pair={pair}
        onCancelBooking={(data) => setSheet({ kind: 'cancel', pair, name, info: data })}
        onClosed={(data) => setSheet({ kind: 'closed', pair, name, archive: data })} />}
      {kind === 'closed' && <Archive data={archive} onOpen={openCard} />}
      {kind === 'history' && <LoadedArchive pair={pair} onOpen={openCard} />}
    </Sheet>}
  </>;
}

/** «Клиенты» → «Сплиты»: завершённые пары. Виден и когда действующих нет */
export function SplitArchives({ clients, onOpenClient }) {
  const { data } = useData('trainer.split.archive', {}, []);
  const [open, setOpen] = useState(false);
  const [pair, setPair] = useState(null);
  const items = (data && data.items) || [];
  if (!items.length) return null;
  const close = () => { setOpen(false); setPair(null); };
  const title = (a) => a.members.map((m) => m.name).join(' + ');
  const chosen = items.find((a) => a.pair === pair);
  const openCard = (row) => {
    const card = clients.find((c) => c.row === row);
    return card ? () => { close(); onOpenClient(card); } : null;
  };
  return <>
    <Panel><button type="button" className="split-link" onClick={() => { haptic(); setOpen(true); }}>
      <IconLog size={20} /><span>Архив сплитов · {items.length}</span><IconChevron size={18} />
    </button></Panel>
    {open && <Sheet title={chosen ? title(chosen) : 'Архив сплитов'} onClose={close}
      action={chosen && items.length > 1 ? <button type="button" className="button button--ghost button--small" onClick={() => setPair(null)}>Все</button> : null}>
      {chosen ? <LoadedArchive pair={pair} onOpen={openCard} />
        : <Panel>{items.map((a) => <button type="button" className="split-link" key={a.pair} onClick={() => setPair(a.pair)}>
          <span>{title(a)}<small>{visitDay(a.closedAt)} · {lessons(a.total)}</small></span><IconChevron size={18} />
        </button>)}</Panel>}
    </Sheet>}
  </>;
}
