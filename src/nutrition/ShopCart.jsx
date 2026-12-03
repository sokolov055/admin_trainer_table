import React, { useState } from 'react';
import { apiPublic } from '../api.js';
import { Sheet, Note } from '../ui.jsx';
import { ErrorNote } from './diary-ui.jsx';

// Клиент проверяет каждый подобранный товар и количество до перехода в магазин.
export function ShopCart({ rows, onClose }) {
  const [index, setIndex] = useState(0), [choices, setChoices] = useState({}), [results, setResults] = useState([]);
  const [busy, setBusy] = useState(false), [error, setError] = useState(null), [link, setLink] = useState('');
  const current = rows[index];
  async function find(action, params) {
    setBusy(true); setError(null); setResults([]);
    try { const result = await apiPublic(action, params); setResults(result.products || []); }
    catch (e) { setError(e); }
    finally { setBusy(false); }
  }
  const choose = product => { setChoices(old => ({ ...old, [index]: { ...product, quantity: 1 } })); setResults([]); setLink(''); };
  const create = async () => {
    setBusy(true); setError(null); setLink('');
    try {
      const products = Object.values(choices).map(p => ({ id: p.id, q: Number(p.quantity) }));
      const result = await apiPublic('shop.cart', { products });
      setLink(result.link);
    } catch (e) { setError(e); } finally { setBusy(false); }
  };
  return <Sheet title="Корзина ВкусВилла" onClose={onClose}><div className="nt-menu-shopping nt-shop">
    <p className="small muted">Выберите товары для списка покупок и проверьте количество. В магазин передаются названия для поиска и выбранные товары; оплата и доставка — во ВкусВилле.</p>
    <ErrorNote error={error} />
    {rows.map((row, i) => <div className="nt-menu-shopping__row" key={row.food}>
      <span><strong>{row.food}</strong><small>Нужно {Math.round(row.grams)} г{choices[i] ? ' · ' + choices[i].name : ' · товар не выбран'}</small></span>
      <button type="button" className="button" disabled={busy} aria-label={(choices[i] ? 'Заменить товар: ' : 'Выбрать товар: ') + row.food} onClick={() => { setIndex(i); setResults([]); setError(null); }}> {choices[i] ? 'Заменить' : 'Выбрать'} </button>
    </div>)}
    {current && <section className="nt-shop"><p><strong>{current.food}</strong> · нужно {Math.round(current.grams)} г</p>
      <button className="button" type="button" disabled={busy} onClick={() => find('shop.search', { q: current.food })}>Найти во ВкусВилле</button>
      {choices[index] && <><p>{choices[index].name} {choices[index].price != null && `· ${choices[index].price} ₽`}</p><label className="field"><span className="field__label">Количество в магазине</span><input className="field__input" type="number" min="0.01" max="40" step="0.01" value={choices[index].quantity} onChange={e => { const quantity = e.target.value; setChoices(old => ({ ...old, [index]: { ...old[index], quantity } })); setLink(''); }} /></label><button type="button" className="button" disabled={busy} onClick={() => find('shop.analogs', { id: choices[index].id })}>Показать аналоги</button></>}
      {busy && <p role="status">Обращаемся к магазину…</p>}
      {results.map(p => <div className="nt-menu-shopping__row" key={p.id}><span><strong>{p.name}</strong><small>{p.price != null ? `${p.price} ₽ · ` : ''}{p.unit}</small></span><button type="button" className="button" aria-label={'Выбрать: ' + p.name} onClick={() => choose(p)}>Выбрать</button></div>)}
    </section>}
    {Object.keys(choices).length < rows.length && <Note tone="info">Для остальных продуктов товар ещё не выбран. В корзину попадут только выбранные позиции.</Note>}
    <button type="button" className="button button--primary button--block" disabled={busy || !Object.keys(choices).length} onClick={create}>Создать ссылку на корзину</button>
    {link && <p><a className="button button--primary button--block" href={link} target="_blank" rel="noopener noreferrer">Открыть корзину во ВкусВилле</a></p>}
  </div></Sheet>;
}
