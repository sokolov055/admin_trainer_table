import React, { useMemo, useState } from 'react';
import { Sheet, Loading, Note, formatNumber } from '../ui.jsx';
import { useDiaryResource, ErrorNote, n } from './diary-ui.jsx';
import { planVariants } from './match.js';
import { menuShopping } from './menu-model.js';
import { CATALOG, setCatalog } from './catalog.js';
import { shiftDay, dayLabel } from './diary-model.js';
import { MENU_HOME_PREFIX } from './menu-storage.js';
import './menu.css';
import { ShopCart } from './ShopCart.jsx';

function useCatalog() {
  const resource = useDiaryResource('dishes.list', {});
  const catalog = useMemo(() => {
    if (resource.data) setCatalog(resource.data);
    return CATALOG.RECIPES;
  }, [resource.data]);
  return { ...resource, catalog };
}

export function MenuShopping({ products, dishes, storageScope, onClose }) {
  const resource = useCatalog();
  const storageKey = MENU_HOME_PREFIX + storageScope;
  const [have, setHave] = useState(() => {
    try { const v = JSON.parse(localStorage.getItem(storageKey) || '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string') : []; } catch { return []; }
  });
  const [storageError, setStorageError] = useState('');
  const [shopOpen, setShopOpen] = useState(false);
  const selected = dishes || products.map(p => ({ recipe: resource.catalog.find(r => r.id === p.id), servings: 1 }));
  const list = menuShopping(selected, have);
  const toggle = food => {
    const next = have.includes(food) ? have.filter(f => f !== food) : [...have, food];
    setHave(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); setStorageError(''); }
    catch (e) { console.error('Не удалось сохранить отметки покупок', e); setStorageError('Отметки не сохранились на устройстве. Не закрывайте список или отметьте их заново позже.'); }
  };
  return <Sheet title="Список покупок" className="nt-shopping-sheet" onClose={onClose}><div className="nt-shopping-content">
    <p className="small muted">На приготовление выбранных блюд целиком. Крупы — сухими, мясо и рыба — сырыми. Отметьте «дома есть» и проверьте, что хватит.</p>
    <ErrorNote error={resource.error} />
    {storageError && <Note tone="warning">{storageError}</Note>}
    {resource.loading ? <Loading lead={false} rows={3} /> : <>
      <p className="small muted">Купить: {list.buy.length} · Дома есть: {list.athome.length}</p>
      {!list.buy.length && list.athome.length > 0 && <Note tone="good">Всё уже дома — покупать нечего.</Note>}
      {!list.buy.length && !list.athome.length && <p>Для этих блюд пока нет состава.</p>}
      <div className="nt-menu-shopping">{list.buy.concat(list.athome).map(row => <label className={'nt-menu-shopping__row' + (have.includes(row.food) ? ' is-home' : '')} key={row.food}>
        <input type="checkbox" checked={have.includes(row.food)} onChange={() => toggle(row.food)} aria-label={'Дома есть: ' + row.food} />
        <span>{row.food}<small>{have.includes(row.food) ? 'Дома есть' : 'Купить'}</small></span><b>{n(row.grams)} г</b>
      </label>)}</div>
    </>}
    </div>{list.buy.length > 0 && <div className="nt-cart-footer"><button type="button" className="button button--primary button--block" onClick={() => setShopOpen(true)}>Собрать корзину во ВкусВилле</button></div>}
      {shopOpen && <ShopCart rows={list.buy} homeCount={list.athome.length} onClose={() => setShopOpen(false)} />}
  </Sheet>;
}

export function MenuPlan({ targets, day, readOnly, storageScope, onAdd, allowedIds }) {
  const resource = useCatalog();
  const [variant, setVariant] = useState(0), [shopping, setShopping] = useState(false);
  // Родитель собирает rows/targets заново: поиск зависит от содержимого,
  // а переключение варианта и покупки только выбирают уже рассчитанное.
  const allowedKey = JSON.stringify(allowedIds);
  const { kcal, protein, fat, carbs } = targets || {};
  const variants = useMemo(() => {
    const allowed = new Set(JSON.parse(allowedKey));
    return planVariants(resource.catalog.filter(r => allowed.has(r.id)).map(r => r.id), { kcal, protein, fat, carbs }, { limit: 7 });
  }, [resource.catalog, allowedKey, kcal, protein, fat, carbs]);
  const days = Array.from({ length: 7 }, (_, i) => ({ day: shiftDay(day, i), plan: variants.length ? variants[(variant + i) % variants.length] : null }));
  const all = days.flatMap(d => d.plan?.dishes || []);
  return <div className="nt-menu-week">
    <p className="small muted">Семь дней с {dayLabel(day)} · под норму {n(targets?.kcal)} ккал в день. Это план: еда попадёт в дневник только после записи.</p>
    <ErrorNote error={resource.error} />
    {resource.loading ? <Loading lead={false} rows={3} /> : !all.length ? <p>Для меню нужны заданная норма и блюда на завтрак, обед и ужин.</p> : <>
      <div className="diary-inline-actions"><button type="button" className="button" onClick={() => setVariant(v => v + 1)}>Другой вариант</button><button type="button" className="button" onClick={() => setShopping(true)}>🛒 Список покупок</button></div>
      {days.map(d => <section className="nt-menu-week__day" key={d.day}><h3>{dayLabel(d.day)} · {n(d.plan.totals.kcal)} ккал</h3>{d.plan.dishes.map((item, i) => <div className="nt-menu-week__dish" key={i}><span><strong>{item.recipe.name}</strong><small>{item.recipe.meal} · {formatNumber(item.servings)} порц.</small></span>{!readOnly && <button type="button" className="icon-button" aria-label={'Записать: ' + item.recipe.name + ', ' + d.day} onClick={() => onAdd({ ...item.recipe.per, id: item.recipe.id, kind: 'dish', unit: 'portion', name: item.recipe.name, meal: item.recipe.meal }, null, { day: d.day, amount: item.servings })}>+</button>}</div>)}</section>)}
      {shopping && <MenuShopping dishes={all} storageScope={storageScope} onClose={() => setShopping(false)} />}
    </>}
  </div>;
}
