import React, { useState } from 'react';
import { apiPublic } from '../api.js';
import { Sheet } from '../ui.jsx';
import { Field, ErrorNote } from './diary-ui.jsx';
import { ShopProductCard } from './ShopProductCard.jsx';

export function ShopProducts({ query, initialProduct, confirm = false, onClose, onPick, onShopPick, meal, day, withAmount = true }) {
  const [products, setProducts] = useState(initialProduct ? [initialProduct] : []);
  const [selected, setSelected] = useState(confirm ? initialProduct : null);
  const [q, setQ] = useState(query || ''), [error, setError] = useState(null);
  const [busy, setBusy] = useState(false), [searched, setSearched] = useState(!!initialProduct);
  const find = async e => {
    e?.preventDefault(); setBusy(true); setError(null); setSearched(false);
    try { const r = await apiPublic('shop.search', { q: q.trim() }); setProducts(r.products || []); setSearched(true); }
    catch (e) { console.error('Ошибка поиска ВкусВилла', e); setError(e); }
    finally { setBusy(false); }
  };
  if (selected) return <ShopProductCard day={day} withAmount={withAmount} product={selected} meal={meal} onClose={onClose} onPick={onShopPick || onPick} />;
  return <Sheet title="Продукты ВкусВилла" onClose={onClose} locked={busy}><div className="nt-shop">
    <p className="small muted">Во ВкусВилл отправится текст поиска. Не вводите имя, телефон и сведения о здоровье.</p>
    <form className="nt-shop" onSubmit={find}><Field label="Найти товар" value={q} onChange={setQ} maxLength={120} /><button className="button" type="submit" disabled={busy || q.trim().length < 2}>Найти</button></form>
    <ErrorNote error={error} />{error && <button className="button" type="button" disabled={busy} onClick={() => find()}>Повторить</button>}
    {busy && <p role="status">Обращаемся к магазину…</p>}
    {!busy && searched && !products.length && <p>Ничего не найдено. Попробуйте другое название.</p>}
    {products.map(p => <div className="diary-catalog-row" key={p.id}><button className="diary-food-main" type="button" onClick={() => setSelected(p)}><strong>{p.name} · ВкусВилл</strong><small>{p.price != null ? `${p.price} ₽ · ` : ''}{p.unit}</small></button></div>)}
  </div></Sheet>;
}
