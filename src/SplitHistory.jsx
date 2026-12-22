import React, { useState } from 'react';
import { useData } from './useData.js';
import { setsLine, trackOf } from './exercise-track.js';
import { IconChevron, IconUsers } from './icons.jsx';
import { Empty, ErrorState, Loading, Panel, Section, Sheet, plural } from './ui.jsx';
import './split-history.css';

const PAGE = 20;

export function visitDay(iso) {
  const d = new Date(iso);
  const year = d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' };
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', ...year });
}

/** Подходы одного упражнения идут подряд: у кого что вышло — строкой ниже */
export function visitExercises(session) {
  const groups = [];
  session.exercises.forEach((e) => {
    const last = groups[groups.length - 1];
    const line = { who: e.who || '', text: setsLine(e.sets, trackOf(e)) };
    if (last && last.name === e.name && !last.lines.some((l) => l.who === line.who)) last.lines.push(line);
    else groups.push({ name: e.name, lines: [line] });
  });
  return groups;
}

export function SplitSessions({ sessions, caption = null }) {
  const [shown, setShown] = useState(PAGE);
  if (!sessions.length) return <p className="small muted">Записанных подходов нет.</p>;
  return <div>
    {sessions.slice(0, shown).map((s, i) => {
      const groups = visitExercises(s);
      return <details className="split-visit" key={s.at + '-' + i}>
        <summary>
          <span><b>{visitDay(s.at)}</b>
            <small>{caption ? caption(s) : s.title || groups.length + ' ' + plural(groups.length, 'упражнение', 'упражнения', 'упражнений')}</small></span>
          <IconChevron size={18} />
        </summary>
        <div className="split-visit__sets">{groups.map((g, k) => <div key={k}>
          <strong>{g.name}</strong>
          {g.lines.map((l) => <p key={l.who}>{l.who && <><b>{l.who}</b>{' '}</>}{l.text}</p>)}
        </div>)}</div>
      </details>;
    })}
    {sessions.length > shown && <button type="button" className="button button--ghost button--block"
      onClick={() => setShown(shown + PAGE)}>Показать ещё</button>}
  </div>;
}

function Results({ clientRow }) {
  const { data, loading, error, reload } = useData('split.results', clientRow ? { clientRow } : {}, [clientRow]);
  if (loading) return <Loading rows={3} />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data.sessions.length) return <Empty icon={IconUsers} title="Записанных подходов нет" />;
  return <div className="split-end"><SplitSessions sessions={data.sessions} /></div>;
}

/** Свои подходы бывшего участника: партнёра и общих заметок здесь нет */
export function SplitResults({ clientRow }) {
  const [open, setOpen] = useState(false);
  return <Section>
    <Panel><button type="button" className="split-link" onClick={() => setOpen(true)}>
      <IconUsers size={20} /><span>Результаты в сплите</span><IconChevron size={18} />
    </button></Panel>
    {open && <Sheet title="Результаты в сплите" onClose={() => setOpen(false)}><Results clientRow={clientRow} /></Sheet>}
  </Section>;
}
