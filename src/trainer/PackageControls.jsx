import React from 'react';
import { IconMinus, IconPlus, IconWallet } from '../icons.jsx';
import { formatMoney } from '../ui.jsx';
import { avatarTone, initials } from './program-list-model.js';
import './package-controls.css';

export function PaymentAvatar({ name }) {
  return <span className="pkg-avatar" style={{ background: 'var(--ava-' + avatarTone(name) + ')' }}
    title={name} aria-hidden="true">{initials(name)}</span>;
}

export function PackageBalance({ client, balance, free, shared }) {
  const payer = client.splitPersonal ? client.name : client.splitPayerName || client.payer || client.name;
  const left = client.splitRates ? Math.floor(balance / client.splitUnitPrice) : client.splitOf ? (client.splitPayerExternal ? null : client.splitTrainingsLeft)
    : client.price > 0 ? Math.floor(balance / client.price) : null;
  return (
    <div className={'lead pkg-balance' + (balance < 0 ? ' lead--critical' : balance > 0 ? ' lead--good' : '')}>
      <div className="pkg-line lead__label">
        <span><IconWallet size={18} />Баланс</span><b>{shared ? 'Общий' : 'Личный'}</b>
      </div>
      <div className="lead__value">{formatMoney(balance)}</div>
      <div className="pkg-owner"><PaymentAvatar name={payer} /><strong>{(!client.splitOf && client.payer || client.splitPayerExternal) && 'Платит · '}{payer}</strong></div>
      {!client.splitRates && client.splitPayerExternal && <div className="lead__hint">Баланс плательщика · {formatMoney(client.splitBalance)}</div>}
      {(left > 0 || free > 0) && <div className="pkg-line lead__hint">
        {left > 0 && <span>Осталось занятий · {left}</span>}
        {free > 0 && <span>Бесплатно · {free}</span>}
      </div>}
    </div>
  );
}

export function PackageCounter({ value, onChange, free, disabled }) {
  const n = Number(value);
  const max = free ? 200 : Number.MAX_SAFE_INTEGER;
  const valid = Number.isSafeInteger(n) && n > 0 && n <= max;
  return (
    <>
      <div className="pkg-counter">
        <button type="button" disabled={disabled || n <= 1} aria-label="Убрать занятие"
          onClick={() => onChange(String(n - 1))}><IconMinus /></button>
        <input aria-label={free ? 'Тренировок бесплатно' : 'Тренировок'} inputMode="numeric"
          value={value} disabled={disabled} aria-invalid={!valid}
          onChange={e => { if (/^\d*$/.test(e.target.value)) onChange(e.target.value); }} />
        <button type="button" disabled={disabled || n >= max} aria-label="Добавить занятие"
          onClick={() => onChange(String(n + 1))}><IconPlus /></button>
      </div>
      {valid && n <= 24 && <div className="pkg-tickets" aria-hidden="true"
        style={{ '--columns': n <= 12 ? n : Math.ceil(n / 2) }}>
        {Array.from({ length: n }, (_, i) => <i key={i} />)}
      </div>}
      {value && !valid && <div className="small" role="alert">{free ? 'Введите от 1 до 200 занятий' : 'Проверьте количество занятий'}</div>}
    </>
  );
}
