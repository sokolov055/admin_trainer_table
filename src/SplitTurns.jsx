import React, { useEffect, useState } from 'react';
import { Sheet } from './ui.jsx';
import { apiPublic } from './api.js';
import { clock } from './workout-model.js';
import { haptic } from './telegram.js';
import './split-workout.css';

// Пока открыт выбор или идёт совместное занятие, узнаём только статус
// партнёра. Его подходы и таймер в наш журнал не загружаются.
function usePartner() {
  const [info, setInfo] = useState({ loading:true });
  useEffect(() => {
    let closed = false, timer;
    async function refresh() {
      try {
        if (!document.hidden) {
          const { invitation, partner } = await apiPublic('workout.list', { splitStatus: true });
          if (!closed) setInfo({ invitation, partner });
        }
      } catch (err) {
        if (!closed) setInfo({ error: 'Нет связи. Проверим подключение снова.' });
        console.warn('Статус сплита', err);
      }
      if (!closed) timer = setTimeout(refresh, 5000);
    }
    refresh();
    return () => { closed = true; clearTimeout(timer); };
  }, []);
  return info;
}

export function SplitStart({ launch, plan, onClose, onStart }) {
  const { invitation, error } = usePartner();
  const invited = invitation && [...plan.blocks, ...(plan.programBlocks || [])].find(b =>
    b.id === invitation.blockId && (b.month || plan.month) === invitation.month);
  const canDo = b => b.exercises.some(e => !e.performers?.length || e.performers.includes(plan.me));
  const together = invited || launch.block;
  const start = shared => {
    haptic();
    onStart({ ...launch, members:[plan.me], together:shared, ...(shared && invited
      ? { block:invited, month:invitation.month, deload:invited.load === 'light' } : {}) });
  };
  return <Sheet title="Самостоятельная тренировка" onClose={onClose}>
    <div className="split-start">
      <strong>{launch.block.title}</strong>
      <span className="small muted">Без тренера · без списания</span>
      {invited && <div className="split-status">{invitation.name} приглашает · {invited.title}</div>}
      {error && <p role="status">{error}</p>}
      {!canDo(launch.block) && <p>В этой тренировке нет ваших упражнений. Выберите другую.</p>}
      <button className="button button--primary" disabled={!canDo(together)} onClick={() => start(true)}>{invited ? 'Присоединиться' : 'Начать вместе'}</button>
      <button className="button" disabled={!canDo(launch.block)} onClick={() => start(false)}>Тренироваться отдельно</button>
    </div>
  </Sheet>;
}

export function PartnerStatus() {
  const { partner, error, loading } = usePartner();
  return <div className="split-status" role="status">{error || (loading ? 'Проверяем подключение…' : !partner ? 'Ждём подключения' :
    partner.name + (partner.status === 'active' ? ' тренируется' : partner.status === 'paused' ? ' · пауза' : ' · занятие окончено, вы можете продолжить'))}</div>;
}

export function SplitTurns({ ex, rests, now, renderSet }) {
  const [choice, choose] = useState(null);
  const people = [...new Set(ex.sets.map(x => x.who))];
  const done = ex.sets.filter(x => x.state === 'done').length;
  const pending = ex.sets.find(x => x.state === 'pending');
  const selected = choice?.done === done && people.includes(choice.who) ? choice.who : pending?.who || people[0];
  const own = ex.sets.map((x,i) => ({ ...x, i })).filter(x => x.who === selected);
  const current = own.find(x => x.state === 'pending') || own.at(-1);
  const shown = (choice?.done === done && own.find(x => x.i === choice.index)) || current;
  return <div className="split-turns">
    <div className="split-turns__people" role="group" aria-label="Чей подход">
      {people.map(who => {
        const count = ex.sets.filter(x => x.who === who && x.state === 'done').length;
        const left = (rests?.[who] || 0) - now;
        return <button key={who} type="button" aria-pressed={selected === who} onClick={() => { haptic('light'); choose({ who, done }); }}>
          <strong>{who} · {count}</strong>
          <span>{left > 0 ? 'Отдых ' + clock(Math.ceil(left/1000)*1000) : ex.sets.some(x => x.who === who && x.state === 'pending') ? 'К подходу' : 'Готово'}</span>
        </button>;
      })}
    </div>
    <div className="wk-strip" role="group" aria-label={'Подходы · ' + selected}>
      {own.map((x,n) => <button type="button" key={x.i} aria-label={'Подход ' + (n + 1) + (x.state === 'done' ? ', выполнен' : x.state === 'skipped' ? ', пропущен' : '')} aria-pressed={shown === x}
        className={'wk-bar' + (x.state === 'done' ? ' is-done is-' + x.effort : '') + (shown === x ? ' is-shown' : '')}
        onClick={() => choose({ who:selected, done, index:x.i })}><span>{n+1}</span></button>)}
    </div>
    <div className="wk-set is-shown" key={shown.i}>{renderSet(shown.i, own.indexOf(shown)+1)}</div>
  </div>;
}
