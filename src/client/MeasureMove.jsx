import React, { useRef, useState } from 'react';
import { apiMutate } from '../api.js';
import { Sheet, Field, Confirm, formatDate, formatNumber } from '../ui.jsx';
import './measure-move.css';

/**
 * Перенос замера на другую дату — касание по дате в таблице замеров.
 *
 * Раньше это был window.prompt «ДД.ММ.ГГГГ» и window.alert при ошибке
 * (аудит 24.10.2026): системное окно поверх приложения, ввод даты руками
 * и ошибка, после которой всё набирать заново. Теперь — лист с родным
 * выбором даты; ошибка — под полем, введённое остаётся.
 *
 * from — дата замера (ISO), sheetName — серия замеров (лист «Показатели»).
 */

// Сегодня по часам телефона, а не по UTC: вечером в Москве UTC — ещё вчера
function todayIso() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

export default function MeasureMove({ from, values, sheetName, clientRow, onClose, onChanged }) {
  const was = String(from || '').slice(0, 10);
  const [date, setDate] = useState(was);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const closeRef = useRef(null);
  const measures = Object.entries(values || {}).filter(([field, value]) => (
    field !== 'date' && value !== null && value !== undefined
  ));

  const check = (value) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'Выберите дату.';
    if (value === was) return 'Это та же дата — выберите другую.';
    if (value > todayIso()) return 'Дата ещё не наступила.';
    return '';
  };

  const move = async () => {
    const problem = check(date);
    if (problem) { setError(problem); return; }
    setBusy(true);
    setError('');
    try {
      await apiMutate('measure.move', { ...(clientRow ? { clientRow } : {}), sheetName, from: was, to: date });
      setBusy(false);
      onChanged && onChanged();
      if (closeRef.current) closeRef.current(); else onClose();
    } catch (failure) {
      setBusy(false);
      setError(failure.message || 'Не получилось перенести.');
    }
  };

  const remove = async () => {
    setBusy(true);
    setError('');
    try {
      await apiMutate('measure.delete', { ...(clientRow ? { clientRow } : {}), sheetName, date: was });
      setBusy(false);
      onChanged && onChanged();
      if (closeRef.current) closeRef.current(); else onClose();
    } catch (failure) {
      setBusy(false);
      setError(failure.message || 'Не получилось удалить замер.');
    }
  };

  return (
    <Sheet title={`Замер за ${formatDate(was)}`} onClose={onClose} locked={busy} dirty={date !== was} closeRef={closeRef}>
      {measures.length > 0 && (
        <div className="measure-move__values" aria-label="Показатели замера">
          {measures.map(([field, value]) => (
            <span className="measure-move__value" key={field}>
              <span>{field}</span>
              <strong>{formatNumber(value)}</strong>
            </span>
          ))}
        </div>
      )}
      <p className="small muted measure-move__lead">
        Ошиблись датой? Выберите правильную, и замер целиком переедет туда.
      </p>
      <Field
        label="Правильная дата"
        type="date"
        value={date}
        onChange={(v) => { setDate(v); setError(''); }}
        error={deleting ? '' : error}
        disabled={busy}
      />
      <button type="button" className="button button--primary button--block sheet__done" onClick={move} disabled={busy}>
        {busy && !deleting ? 'Переношу…' : 'Перенести'}
      </button>
      {deleting
        ? (
          <Confirm
            text={`Замер за ${formatDate(was)} пропадёт из таблицы, графиков и «Изменений по замерам». Вернуть его будет нельзя.`}
            action="Удалить"
            busy={busy}
            busyText="Удаляю…"
            onConfirm={remove}
            onCancel={() => { setDeleting(false); setError(''); }}
          />
        )
        : <button type="button" className="button danger button--block measure-move__delete" onClick={() => { setDate(was); setDeleting(true); }} disabled={busy}>
          Удалить замер
        </button>}
      {deleting && error && <p className="field__error" role="alert">{error}</p>}
    </Sheet>
  );
}
