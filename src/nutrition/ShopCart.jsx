import React, { useEffect, useRef, useState } from 'react';
import { apiPublic } from '../api.js';
import { Sheet, Note } from '../ui.jsx';
import { ErrorNote } from './diary-ui.jsx';

const MAX_ROWS = 30;
const packGrams = p => !p?.weight ? 0 : p.weight.unit === 'кг' || p.weight.unit === 'л' ? p.weight.value * 1000 : p.weight.unit === 'г' || p.weight.unit === 'мл' ? p.weight.value : 0;
// Сколько упаковок нужно на граммы из списка; без веса упаковки — одна
const packsFor = (grams, p) => { const g = packGrams(p); return g > 0 ? Math.min(40, Math.max(1, Math.ceil(grams / g))) : 1; };
const money = value => Math.round(value).toLocaleString('ru-RU') + ' ₽';

// Товары подбираются сами; клиент видит цену и количество и может заменить или убрать любой.
export function ShopCart({ rows, onClose }) {
  const list = rows.slice(0, MAX_ROWS);
  const [items, setItems] = useState(() => list.map(() => ({ status: 'loading', product: null, quantity: 1, options: null }))), [error, setError] = useState(null);
  const [busy, setBusy] = useState(false), [link, setLink] = useState('');
  const patch = (i, change) => { setItems(old => old.map((x, k) => k === i ? { ...x, ...change } : x)); setLink(''); };
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    (async () => {
      for (let i = 0; i < list.length && alive.current; i++) {
        try {
          const r = await apiPublic('shop.search', { q: list[i].food });
          const product = (r.products || []).find(p => p.price != null) || null;
          if (alive.current) patch(i, product ? { status: 'ok', product, quantity: packsFor(list[i].grams, product) } : { status: 'none' });
        } catch (e) { if (alive.current) patch(i, { status: 'error' }); }
      }
    })();
    return () => { alive.current = false; };
  }, []);
  const alternatives = async i => {
    patch(i, { options: [], optionsBusy: true });
    try { const r = await apiPublic('shop.analogs', { id: items[i].product.id }); patch(i, { options: r.products || [], optionsBusy: false }); }
    catch (e) { patch(i, { optionsBusy: false }); setError(e); }
  };
  const choose = (i, product) => patch(i, { status: 'ok', product, quantity: packsFor(list[i].grams, product), options: null });
  const picked = items.map((x, i) => ({ ...x, row: list[i] })).filter(x => x.status === 'ok' && x.product);
  const total = picked.reduce((sum, x) => sum + (x.product.price || 0) * (Number(x.quantity) || 0), 0);
  const searching = items.some(x => x.status === 'loading');
  const create = async () => {
    setBusy(true); setError(null); setLink('');
    try { const r = await apiPublic('shop.cart', { products: picked.map(x => ({ id: x.product.id, q: Number(x.quantity) })) }); setLink(r.link); }
    catch (e) { setError(e); } finally { setBusy(false); }
  };
  return <Sheet title="Корзина ВкусВилла" onClose={onClose}><div className="nt-menu-shopping nt-shop">
    <p className="small muted">Подобрали товары к списку покупок. В магазин передаются названия продуктов для поиска и выбранные товары; оплата и доставка — во ВкусВилле.</p>
    <ErrorNote error={error} />
    {searching && <p className="small muted" role="status">Подбираем товары… {items.filter(x => x.status !== 'loading').length} из {items.length}</p>}
    {list.map((row, i) => { const x = items[i]; return <div key={row.food}>
      <div className="nt-menu-shopping__row">
        <span><strong>{x.product ? x.product.name : row.food}</strong>
          <small>{x.status === 'loading' ? 'Ищем…' : x.status === 'none' ? 'Во ВкусВилле не нашли' : x.status === 'error' ? 'Не удалось найти' : `${x.product.price} ₽ · ${row.food}, нужно ${Math.round(row.grams)} г`}</small></span>
        {x.status === 'ok' && <label className="nt-shop__qty"><input className="field__input" aria-label={"Количество: " + x.product.name} type="number" inputMode="decimal" min="1" max="40" step="1" value={x.quantity} onChange={e => patch(i, { quantity: e.target.value })} /></label>}
      </div>
      {x.status === 'ok' && <div className="diary-inline-actions"><button type="button" className="button button--ghost" disabled={x.optionsBusy} onClick={() => alternatives(i)} aria-label={'Заменить: ' + x.product.name}>Заменить</button><button type="button" className="button button--ghost" onClick={() => patch(i, { status: 'none', product: null, options: null })} aria-label={'Убрать: ' + x.product.name}>Убрать</button></div>}
      {x.optionsBusy && <p className="small muted" role="status">Ищем аналоги…</p>}
      {x.options && !x.optionsBusy && (x.options.length ? x.options.map(p => <div className="nt-menu-shopping__row" key={p.id}><span><strong>{p.name}</strong><small>{p.price != null ? p.price + ' ₽' : ''}</small></span><button type="button" className="button" aria-label={'Выбрать: ' + p.name} onClick={() => choose(i, p)}>Выбрать</button></div>) : <p className="small muted">Аналогов нет.</p>)}
    </div>; })}
    {rows.length > MAX_ROWS && <Note tone="info">В корзину вошли первые {MAX_ROWS} продуктов списка.</Note>}
    {picked.length > 0 && <p><strong>Итого ≈ {money(total)}</strong> · {picked.length} из {list.length} продуктов</p>}
    <button type="button" className="button button--primary button--block" disabled={busy || searching || !picked.length} onClick={create}>Создать ссылку на корзину</button>
    {link && <p><a className="button button--primary button--block" href={link} target="_blank" rel="noopener noreferrer">Открыть корзину во ВкусВилле</a></p>}
  </div></Sheet>;
}
