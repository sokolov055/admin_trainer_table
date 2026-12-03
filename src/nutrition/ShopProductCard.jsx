import React, { useState, useRef } from 'react';
import { Sheet } from '../ui.jsx';
import { IconAlert, IconStar } from '../icons.jsx';
import { apiMutate } from '../api.js';
import { loadApiConfig } from '../apiConfig.js';
import { shopProductMeasure } from './shop-product-model.js';
import { parseLabelVariants } from './label-model.js';
import { requestId, today, DIARY_MEALS } from './diary-model.js';
import { foodEmoji } from './today-model.js';
import { Field, ErrorNote } from './diary-ui.jsx';
import './shop-product.css';

export function ShopProductCard({ product, meal, day, initialFood, initialAmount, withAmount = true, loadError, onReload, onClose, onPick }) {
  const variants = parseLabelVariants(product.nutrition);
  const [editing, setEditing] = useState(!variants.length);
  const initial = variants[0];
  const [fields, setFields] = useState({ kcal: initialFood?.kcal ?? initial?.kcal ?? '', protein: initialFood?.protein ?? initial?.p ?? '', fat: initialFood?.fat ?? initial?.f ?? '', carbs: initialFood?.carbs ?? initial?.c ?? '' });
  const { unit, pack: knownPack } = shopProductMeasure(product);
  const pack = withAmount ? knownPack : null;
  const volume = unit === 'ml';
  const [mode, setMode] = useState(initialAmount ? 'g' : pack ? 'pack' : 'g'), [amount, setAmount] = useState(initialAmount || pack || 100);
  const [selectedMeal, setMeal] = useState(meal), [selectedDay, setDay] = useState(day || today());
  const [photoIndex, setPhotoIndex] = useState(0);
  const [photo, setPhoto] = useState(''), [loaded, setLoaded] = useState(false), [failed, setFailed] = useState(false);
  const [error, setError] = useState(null), [busy, setBusy] = useState(false);
  const choice = variants.findIndex(v => ['kcal', 'p', 'f', 'c'].every((k, i) => Number(v[k]) === Number(fields[['kcal', 'protein', 'fat', 'carbs'][i]])));
  const saved = useRef(initialFood && (initialFood.unit || 'g') === unit ? { signature: JSON.stringify(fields), food: { ...initialFood, kind: 'food' } } : null), operation = useRef(null);
  React.useEffect(() => {
    let alive = true;
    setPhoto(''); setLoaded(false); setFailed(false);
    if (product.images?.[photoIndex]) Promise.resolve().then(() => loadApiConfig()).then(cfg => {
      const url = new URL('/shop/img?u=' + encodeURIComponent(product.images[photoIndex]), cfg.apiUrl).href;
      if (alive) setPhoto(url);
    }).catch(e => { console.error('Не удалось подготовить фотографию ВкусВилла', e); if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [product, photoIndex]);
  const totals = [fields.protein, fields.fat, fields.carbs].map(x => Number(String(x).replace(',', '.')) * amount / 100);
  const energy = totals.map((x, i) => x * (i === 1 ? 9 : 4)), sum = energy.reduce((a, b) => a + b, 0);
  const kcal = Math.round(Number(String(fields.kcal).replace(',', '.')) * amount / 100) || 0;
  const change = index => { const v = variants[index]; setFields({ kcal: v.kcal, protein: v.p, fat: v.f, carbs: v.c }); saved.current = null; };
  const save = async () => {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      const signature = JSON.stringify(fields);
      if (saved.current?.signature !== signature) {
        const r = await apiMutate('shop.import', { id: product.id, ...fields, unit: volume ? 'ml' : 'g', piece: knownPack && knownPack <= 2000 ? knownPack : '' });
        saved.current = { signature, food: { ...r.food, kind: 'food', sourceType: r.food.sourceType || 'vkusvill', sourceRef: r.food.sourceRef || 'https://vkusvill.ru/goods/' + product.id + '/' } };
      }
      const entrySignature = JSON.stringify([fields, amount, selectedDay, selectedMeal]);
      if (operation.current?.signature !== entrySignature) operation.current = { signature: entrySignature, id: requestId() };
      await onPick(saved.current.food, amount, operation.current.id, { day: selectedDay, meal: selectedMeal });
    } catch (e) { console.error('Не удалось добавить товар ВкусВилла', e); setError(e); }
    finally { setBusy(false); }
  };
  const mealName = { breakfast: 'завтрак', lunch: 'обед', dinner: 'ужин', snack: 'перекус' }[selectedMeal];
  let offset = 0;
  return <Sheet title="Товар" onClose={onClose} locked={busy} className={'nt-product-sheet' + (meal ? ' nt-product-diary' : '')}><div className="nt-product-card">
    <div className="nt-product-hero"><button type="button" disabled={(product.images?.length || 0) < 2} aria-label="Следующее фото товара" onClick={() => setPhotoIndex(i => (i + 1) % product.images.length)} className={'nt-product-photo' + (!loaded && !failed && photo ? ' is-loading' : '')}>{(!photo || failed) && foodEmoji(product.name)}{photo && !failed && <img src={photo} alt="" onLoad={() => setLoaded(true)} onError={() => setFailed(true)} style={{ opacity: loaded ? 1 : 0 }} />}{product.images?.length > 1 && <small className="nt-product-photo-index">{photoIndex + 1} / {product.images.length}</small>}</button><div><h3>{product.name}</h3><div className="nt-product-meta">{product.price != null && <span>{product.price} ₽</span>}{product.rating && <span aria-label={`Рейтинг ${product.rating.average}, оценок ${product.rating.count}`}><IconStar size={14} />{product.rating.average}</span>}</div></div></div>
    {variants.length > 1 && <div className="nt-product-makers">{variants.map((v, i) => <button type="button" key={i} aria-pressed={choice === i} onClick={() => change(i)}>{v.maker} · {v.kcal}</button>)}</div>}
    <div className="nt-product-facts" key={choice}><div className="nt-product-ring"><svg viewBox="0 0 118 118" aria-hidden="true"><circle className="nt-product-track" cx="59" cy="59" r="50" />{energy.map((e, i) => { const fraction = sum ? e / sum : 0; const start = offset; offset += fraction * 314.159; return <circle key={i} cx="59" cy="59" r="50" style={{ '--arc': `${fraction * 314.159} 314.159`, stroke: `var(--macro-${['protein', 'fat', 'carbs'][i]})` }} strokeDasharray={`${fraction * 314.159} 314.159`} strokeDashoffset={-start} />; })}</svg><div><b>{kcal}</b><small>ккал · {amount} {volume ? 'мл' : 'г'}</small></div></div><div className="nt-product-bars">{totals.map((v, i) => <div key={i}><span><b>{Number.isFinite(v) ? Math.round(v * 10) / 10 : '—'}</b> г {['белки', 'жиры', 'углеводы'][i]}</span><div><i style={{ background: `var(--macro-${['protein', 'fat', 'carbs'][i]})`, transform: `scaleX(${sum ? energy[i] / sum : 0})` }} /></div></div>)}</div></div>
    <p className="nt-product-hint"><IconAlert size={14} />Сверьте с упаковкой</p>
    {withAmount && <><div className="nt-product-units">{[['pack', 'Упаковка'], ['g', volume ? 'Миллилитры' : 'Граммы']].map(([id, label]) => <button type="button" key={id} disabled={id === 'pack' && !pack} aria-pressed={mode === id} onClick={() => { setMode(id); if (id === 'pack') setAmount(pack); }}>{label}</button>)}</div>
    <div className="nt-product-quantity"><button type="button" aria-label="Уменьшить количество" disabled={amount <= (mode === 'pack' ? pack : 10)} onClick={() => setAmount(x => Math.max(mode === 'pack' ? pack : 10, x - (mode === 'pack' ? pack : 10)))}>−</button><div><b>{mode === 'pack' ? `${Math.round(amount / pack * 100) / 100} уп.` : `${amount} ${volume ? 'мл' : 'г'}`}</b>{mode === 'pack' && <small>{amount} {volume ? 'мл' : 'г'}</small>}</div><button type="button" aria-label="Увеличить количество" disabled={amount + (mode === 'pack' ? pack : 10) > 5000} onClick={() => setAmount(x => x + (mode === 'pack' ? pack : 10))}>+</button></div></>}
    <button type="button" className="button button--ghost" aria-expanded={editing} onClick={() => setEditing(x => !x)}>Поправить цифры</button>
    {editing && <div className="diary-goal-grid">{[['kcal', 'Ккал'], ['protein', 'Белки, г'], ['fat', 'Жиры, г'], ['carbs', 'Углеводы, г']].map(([key, label]) => <Field key={key} label={label} inputMode="decimal" value={String(fields[key])} onChange={value => setFields(f => ({ ...f, [key]: value }))} />)}</div>}
    {meal && <><div className="nt-product-meals" role="group" aria-label="Приём пищи">{DIARY_MEALS.map(m => <button type="button" key={m.id} aria-pressed={selectedMeal === m.id} onClick={() => setMeal(m.id)}>{m.label}</button>)}</div><Field label="Дата записи" type="date" required value={selectedDay} onChange={setDay} /></>}
    {loadError && <><ErrorNote error={loadError} /><button type="button" className="button" onClick={onReload}>Повторить загрузку</button></>}
    <ErrorNote error={error} />
    <div className="nt-product-footer"><button type="button" className="button button--primary" disabled={busy || (!!meal && !selectedDay) || Object.values(fields).some(x => x === '' || !Number.isFinite(Number(String(x).replace(',', '.'))))} onClick={save}>{error ? 'Повторить' : mealName ? `Добавить в ${mealName} · ${kcal} ккал` : withAmount ? `Использовать продукт · ${amount} ${volume ? 'мл' : 'г'}` : 'Использовать продукт'}</button></div>
  </div></Sheet>;
}
