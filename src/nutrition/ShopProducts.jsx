import React, { useState } from 'react';
import { apiPublic, apiMutate } from '../api.js';
import { Sheet, Note } from '../ui.jsx';
import { Field, ErrorNote } from './diary-ui.jsx';
import { parseLabel } from './label-model.js';

// confirm: товар уже выбран в поиске — сразу форма подтверждения цифр
export function ShopProducts({ query, initialProduct, confirm = false, onClose, onPick }) {
  const [products, setProducts] = useState(initialProduct ? [initialProduct] : []), [selected, setSelected] = useState(confirm ? initialProduct : null);
  const [q, setQ] = useState(query || ''), [fields, setFields] = useState(() => { if (!confirm || !initialProduct) return {}; const parsed = parseLabel(`${initialProduct.nutritionLabel}\n${initialProduct.nutrition}`); return { ...parsed.fields, unit: parsed.unit || 'g', piece: '' }; }), [error, setError] = useState(null), [busy, setBusy] = useState(false), [searched, setSearched] = useState(!!initialProduct), [existing, setExisting] = useState(null);
  const find = async e => { e.preventDefault(); setBusy(true); setError(null); setSelected(null); setSearched(false); try { const r = await apiPublic('shop.search', { q: q.trim() }); setProducts(r.products || []); setSearched(true); } catch (e) { setError(e); } finally { setBusy(false); } };
  const select = p => { const parsed = parseLabel(`${p.nutritionLabel}\n${p.nutrition}`); setSelected(p); setFields({ ...parsed.fields, unit: parsed.unit || 'g', piece: '' }); setExisting(null); setError(null); };
  const save = async e => { e.preventDefault(); setBusy(true); setError(null); try { const r = await apiMutate('shop.import', { id: selected.id, ...fields }); const p = { ...r.food, kind: 'food' }; if (r.existed) setExisting(p); else onPick(p); } catch (e) { setError(e); } finally { setBusy(false); } };
  return <Sheet title="Продукты ВкусВилла" onClose={onClose} locked={busy}><div className="nt-shop">
    <p className="small muted">Во ВкусВилл отправится текст поиска. Не вводите имя, телефон и сведения о здоровье.</p>
    <form className="nt-shop" onSubmit={find}><Field label="Найти товар" value={q} onChange={setQ} maxLength={120} /><button className="button" type="submit" disabled={busy || q.trim().length < 2}>Найти</button></form>
    <ErrorNote error={error} />
    {busy && <p role="status">Обращаемся к магазину…</p>}
    {!selected && searched && !products.length && <p>Ничего не найдено. Попробуйте другое название.</p>}
    {!selected && products.map(p => <div className="diary-catalog-row" key={p.id}><button className="diary-food-main" type="button" onClick={() => select(p)}><strong>{p.name} · ВкусВилл</strong><small>{p.price != null ? `${p.price} ₽ · ` : ''}{p.unit}</small></button></div>)}
    {selected && <form className="diary-form" onSubmit={save}><h3>{selected.name}</h3><p className="small muted">{selected.nutritionLabel}</p><p className="small">{selected.nutrition || 'Магазин не указал пищевую ценность.'}</p><Note tone="info">У разных производителей значения могут отличаться. Сверьте все цифры с упаковкой перед записью.</Note>
      <label className="field"><span className="field__label">Значения на</span><select className="field__input" value={fields.unit} onChange={e => setFields(f => ({ ...f, unit: e.target.value }))}><option value="g">100 г</option><option value="ml">100 мл</option></select></label>
      <div className="diary-goal-grid">{[['kcal','Ккал'],['protein','Белки, г'],['fat','Жиры, г'],['carbs','Углеводы, г']].map(([key,label]) => <Field key={key} label={label} inputMode="decimal" value={String(fields[key] ?? '')} onChange={value => setFields(f => ({ ...f, [key]: value }))} required />)}</div>
      <Field label="Вес одной упаковки, г или мл (необязательно)" inputMode="decimal" value={String(fields.piece || '')} onChange={value => setFields(f => ({ ...f, piece: value }))} />
      {existing && <Note tone="info">Такой продукт уже есть: {existing.name}, {existing.kcal} ккал. Проверьте значения перед выбором.</Note>}
      <button type="submit" className="button button--primary" disabled={busy}>Использовать продукт</button>{existing && <button type="button" className="button" onClick={() => onPick(existing)}>Использовать найденный</button>}<button type="button" className="button button--ghost" onClick={() => { setSelected(null); setExisting(null); }}>Назад к товарам</button>
    </form>}
  </div></Sheet>;
}
