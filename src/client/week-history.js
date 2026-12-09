import { dateKey } from '../program-timeline.js';

/** Фактические занятия недели независимы от заменяемого состава программы.
 * Уже показанные через строки программы повторно не добавляем. */
export function weekHistory(week, sessions = []) {
  const represented = new Set(week.rows.flatMap((r) => (r.sessions || []).map((s) => s.id)));
  const unique = new Map();
  for (const s of sessions) {
    if (!s.id || s.status !== 'completed') continue;
    const at = new Date(s.startedAt || s.updatedAt);
    if (Number.isNaN(at.getTime())) continue;
    const date = dateKey(at);
    if (date >= week.start && date <= week.end) unique.set(s.id, { session: s, date });
  }
  const completed = [...unique.values()];
  return { count: completed.length, items: completed.filter(({ session }) => !represented.has(session.id)).map(({ session, date }) => ({
    idx: 'history:' + session.id, id: '', session, title: session.title || session.sourceBlock || 'Тренировка',
    day: Math.round((Date.parse(date + 'T12:00:00Z') - Date.parse(week.start + 'T12:00:00Z')) / 864e5) + 1,
    rows: [], done: true,
  })) };
}
