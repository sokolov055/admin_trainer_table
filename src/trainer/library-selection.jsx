import React from 'react';
import { IconCheck, IconUsers } from '../icons.jsx';
import { haptic } from '../telegram.js';
import LibraryShare from './LibraryShare.jsx';
import { IconClose } from '../icons.jsx';

export function ShareBadge({ item }) {
  const people = item.sharedWith || [];
  if (!people.length) return null;
  return <span className="library-access" title={'Доступ: ' + people.map((p) => p.name).join(', ')}>
    <IconUsers size={12} />{people[0].name}{people.length > 1 ? ` +${people.length - 1}` : ''}
  </span>;
}

export function SelectButton({ active, onClick }) {
  return <button type="button" className={'chip library-select' + (active ? ' chip--active' : '')} aria-pressed={active}
    onClick={() => { haptic(); onClick(); }}>
    <IconCheck size={15} />{active ? 'Готово' : 'Выбрать'}
  </button>;
}

export function SelectionEntry({ count, noun = 'записей', label, disabled = false, onSelect }) {
  return <div className="library-selection-entry">
    <span>{label || `${count} ${noun}`}</span>
    <button type="button" className="library-selection-entry__button" disabled={disabled}
      onClick={() => { haptic(); onSelect(); }}>
      <IconCheck size={15} />Выбрать
    </button>
  </div>;
}

export function SelectionModeBar({ count, onDone }) {
  return <div className="library-selection-mode" role="toolbar" aria-label="Выбор записей">
    <button type="button" className="library-selection-mode__close" aria-label="Отменить выбор" onClick={onDone}>
      <IconClose size={19} />
    </button>
    <strong>Выбрано: {count}</strong>
    <button type="button" className="button button--primary button--small" onClick={onDone}>Готово</button>
  </div>;
}

export function SelectBox({ selected, onToggle, label }) {
  return <button type="button" className={'library-selectbox' + (selected ? ' is-on' : '')}
    aria-label={label} aria-pressed={selected} onClick={() => { haptic(); onToggle(); }}>
    {selected && <IconCheck size={15} />}
  </button>;
}

export function ShareSelectionDock({ kind, ids, category, onCancel, onDone }) {
  if (!ids.length) return null;
  return <div className="library-selection-dock">
    <span>Выбрано: <b>{ids.length}</b></span>
    <button type="button" className="button button--ghost" onClick={onCancel}>Отмена</button>
    <LibraryShare kind={kind} ids={ids} category={category} variant="bulk" onChanged={onDone} />
  </div>;
}

