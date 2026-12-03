import React, { useEffect, useRef, useState } from 'react';
import { apiMutate } from '../api.js';
import { Sheet } from '../ui.jsx';
import { ErrorNote } from './diary-ui.jsx';

export function DescribeFood({ onClose, onResult }) {
  const [description, setDescription] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const submit = async event => {
    event.preventDefault();
    if (!description.trim() || busy) return;
    setBusy(true); setError(null);
    try {
      const data = await apiMutate('diary.describe', { description: description.trim() });
      if (alive.current) onResult({ image: '', data });
    } catch (e) { if (alive.current) setError(e); }
    finally { if (alive.current) setBusy(false); }
  };
  return <Sheet title="Описать еду" dirty={!!description} locked={busy} onClose={onClose}>
    <form className="diary-form" onSubmit={submit}>
      <label className="field"><span className="field__label">Еда и порции</span><textarea className="field__input" rows={5} maxLength={1500} required value={description} onChange={e => setDescription(e.target.value)} placeholder="Гречка 200 г, куриная грудка 150 г и салат с ложкой масла" /></label>
      <p className="small muted">Можно надиктовать системной клавиатурой. Пишите только о еде и порциях, без имён и сведений о здоровье.</p>
      <ErrorNote error={error} />
      <button type="submit" className="button button--primary button--block" disabled={busy || !description.trim()}>{busy ? 'Разбираю описание…' : 'Разобрать с AI'}</button>
    </form>
  </Sheet>;
}
