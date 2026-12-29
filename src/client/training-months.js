const MONTH_NAMES = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь',
  'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];

/** «Октябрь 2026» — текущий месяц, как называются листы программы */
export function currentMonthLabel(now = new Date()) {
  const name = MONTH_NAMES[now.getMonth()];
  return name[0].toUpperCase() + name.slice(1) + ' ' + now.getFullYear();
}

/** Дата занятия в месяце «Сентябрь 2026»; непонятное название — да (не терять) */
export function inMonthLabel(iso, label) {
  const m = /^(\S+)\s+(\d{4})$/.exec(String(label || '').trim());
  const d = new Date(iso);
  if (!m || isNaN(d.getTime())) return !label;
  const idx = MONTH_NAMES.indexOf(m[1].toLowerCase());
  return idx === d.getMonth() && Number(m[2]) === d.getFullYear();
}

function key(label) {
  const match = /^(\S+)\s+(\d{4})$/.exec(label);
  const index = match ? MONTH_NAMES.indexOf(match[1].toLowerCase()) : -1;
  return index < 0 ? 0 : Number(match[2]) * 12 + index;
}

export function trainingMonths(programs, today, sessions) {
  const labels = new Set([today, ...programs]);
  for (const session of sessions) {
    if (session.status !== 'completed') continue;
    const when = session.startedAt || session.updatedAt;
    const date = new Date(when);
    if (when && Number.isFinite(date.getTime())) labels.add(currentMonthLabel(date));
  }
  return [...labels].sort((a, b) => key(b) - key(a));
}
