import React, { useState } from 'react';
import { apiMutate } from '../api.js';
import { haptic } from '../telegram.js';
import { Empty, Loading, Note, Sheet } from '../ui.jsx';
import { IconCheck, IconChevron, IconUsers } from '../icons.jsx';
import './library-share.css';

/**
 * Выборочная видимость одной записи библиотеки. Разрешение даётся только
 * автором; у получателя появляется запись в «Общих», но оригинал остаётся
 * доступен только владельцу для правки.
 */
export default function LibraryShare({ kind, id, variant = 'button', label = 'Выбранным тренерам', onChanged }) {
  const [open, setOpen] = useState(false);
  const [trainers, setTrainers] = useState(null);
  const [selected, setSelected] = useState(() => new Set());
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);

  const show = async () => {
    haptic();
    setOpen(true);
    setLoading(true);
    setProblem(null);
    try {
      const result = await apiMutate('library.share.get', { kind, id }, { quiet: true });
      const list = result.trainers || [];
      setTrainers(list);
      setSelected(new Set(list.filter((t) => t.selected).map((t) => t.id)));
    } catch (err) {
      setProblem(err);
    } finally {
      setLoading(false);
    }
  };

  const toggle = (trainerId) => {
    setSelected((before) => {
      const next = new Set(before);
      if (next.has(trainerId)) next.delete(trainerId);
      else next.add(trainerId);
      return next;
    });
  };

  const save = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await apiMutate('library.share.save', { kind, id, trainerIds: [...selected] });
      haptic('success');
      setOpen(false);
      if (onChanged) onChanged();
    } catch (err) {
      setProblem(err);
    } finally {
      setBusy(false);
    }
  };

  const opener = variant === 'menu' ? (
    <button type="button" className="plib-menu__item" onClick={show}>
      <span className="plib-menu__icon"><IconUsers size={20} /></span>
      <span><b>{label}</b><small>Они смогут сделать свою копию</small></span>
      <IconChevron size={18} className="plib-go" />
    </button>
  ) : (
    <button type="button" className={variant === 'button' ? 'button button--ghost library-share__button' : 'library-share__opener'} onClick={show}>
      <IconUsers size={18} />
      <span><b>{label}</b>{variant === 'inline' && <small>Открыть доступ к этой записи</small>}</span>
      <IconChevron size={17} />
    </button>
  );

  return <>
    {opener}
    {open && (
      <Sheet title="Кому открыть" onClose={() => setOpen(false)} locked={busy}>
        <div className="library-share">
          <p className="small muted">Запись появится у выбранных тренеров в «Общих». Оригинал правите только вы.</p>
          {loading && <Loading lead={false} rows={3} />}
          {problem && <Note tone="critical">{problem.message || 'Нет связи. Попробуйте ещё раз.'}</Note>}
          {!loading && !problem && trainers && trainers.length === 0 && (
            <Empty icon={IconUsers} title="Других тренеров пока нет" text="После одобрения они появятся здесь." />
          )}
          {!loading && trainers && trainers.length > 0 && (
            <div className="library-share__list" role="group" aria-label="Тренеры с доступом">
              {trainers.map((trainer) => {
                const on = selected.has(trainer.id);
                return (
                  <label className={'library-share__row' + (on ? ' is-on' : '')} key={trainer.id}>
                    <span className="library-share__avatar" aria-hidden="true">{trainer.name.trim().charAt(0).toUpperCase()}</span>
                    <span className="library-share__name">{trainer.name}</span>
                    <input type="checkbox" checked={on} disabled={busy} onChange={() => toggle(trainer.id)} />
                    <span className="library-share__check" aria-hidden="true">{on && <IconCheck size={15} />}</span>
                  </label>
                );
              })}
            </div>
          )}
          {!loading && trainers && trainers.length > 0 && (
            <button type="button" className="button button--primary button--block library-share__save" disabled={busy} onClick={save}>
              {busy ? 'Сохраняем…' : 'Сохранить доступ'}
            </button>
          )}
          {!loading && problem && (
            <button type="button" className="button button--block" disabled={busy} onClick={show}>Попробовать ещё раз</button>
          )}
        </div>
      </Sheet>
    )}
  </>;
}
