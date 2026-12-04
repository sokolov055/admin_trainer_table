import React, { useState, useEffect, useRef } from 'react';
import { Section, Panel, Loading, Sheet, plural } from '../ui.jsx';
import { haptic } from '../telegram.js';
import { foodTitle, foodPer } from './FoodFields.jsx';
import { DIARY_MEALS, productKey, mealFromRecipe, mealNow } from './diary-model.js';
import { foodEmoji } from './today-model.js';
import { IconCart, IconPlus } from '../icons.jsx';
import { menuShopping } from './menu-model.js';
import { Chips } from '../ui.jsx';
import { MenuPlan, MenuShopping, useCatalog } from './MenuPlan.jsx';
import { ErrorNote, n } from './diary-ui.jsx';
import { CARB_LEVELS, carbLevel, carbTag, preferredLevel, carbDayLine } from './carbs.js';
import './carbs.css';
import { ProductSwaps } from './DiaryExtras.jsx';

/**
 * Вкладка «Рецепты» под остаток нормы (план трёх разборов, п. 11): фильтр
 * recipeFilter — чистая функция, её проверяет scripts/test-diary.mjs.
 * Вынесено из Diary.jsx 21.10.2026.
 */
// «Рецепты» под остаток нормы (план трёх разборов, п. 11, из ONLYFITS): приём и
// калорийность порции чипами; по умолчанию — то, что влезает в остаток дня
export const RECIPE_TAGS = [['быстро', 'Быстро'], ['вегетарианское', 'Вегетарианское'], ['без молочного', 'Без молочного'], ['высокобелковое', 'Много белка']];
// carbs — уровень углеводов блюда (FT-709): 'high' | 'mid' | 'low', пусто — любые
export function recipeFilter(rows, { meal, band, tags, remaining, carbs = null }) {
  return rows.filter(p => {
    // Свои рецепты считаются на 100 г, а не на порцию — их не фильтруем, они ниже блюд
    if (p.kind !== 'dish') return true;
    if (meal && mealFromRecipe(p.meal) !== meal) return false;
    const kcal = Number(p.kcal || 0);
    if (band === 'rest' && !(remaining > 0 && kcal <= remaining)) return false;
    if (band === 'low' && kcal > 300) return false;
    if (band === 'mid' && (kcal <= 300 || kcal > 600)) return false;
    if (carbs && carbLevel(p) !== carbs) return false;
    return tags.every(t => (p.tags || []).includes(t));
  }).sort((a, b) => (a.kind === 'dish' ? 0 : 1) - (b.kind === 'dish' ? 0 : 1));
}
// FT-841: три подраздела меню; все условия подбора находятся в одном листе.
export function Recipes({ rows, loading, error, remaining, readOnly, canAsk = false, onAdd, onEdit, onCreate, onSnacks, carbDay, targets, day, storageScope, settingsOpen, onSettingsClose }) {
  // Состав с заменами (FT-709) — по кнопке «Состав», одна строка за раз
  const [tab, setTab] = useState('now'), [shopping, setShopping] = useState(false);
  const [open, setOpen] = useState('');
  const [meal, setMeal] = useState(null), [band, setBand] = useState(remaining > 0 ? 'rest' : 'any'), [tags, setTags] = useState([]);
  // День тренировки — сначала блюда с углеводами, день отдыха — без (FT-709).
  // День приходит после загрузки: выбор по умолчанию следует за ним, пока
  // человек не выбрал сам
  const prefer = preferredLevel(carbDay), [carbs, setCarbs] = useState(prefer), carbsTouched = useRef(false);
  useEffect(() => { if (!carbsTouched.current) setCarbs(prefer); }, [prefer]);
  const carbHint = carbDayLine(carbDay, { today: carbDay?.today !== false });
  // Остаток приходит после загрузки дня и уходит после записи: чип «под остаток» живёт вместе с ним
  const hadRest = useRef(remaining > 0);
  useEffect(() => { if (remaining > 0 && !hadRest.current) setBand('rest'); if (!(remaining > 0) && band === 'rest') setBand('any'); hadRest.current = remaining > 0; }, [remaining > 0]);
  // Подсказка дня не должна оставлять пустой список: под остаток может не
  // найтись ни одного блюда нужного уровня — тогда показываем все
  const filtered = recipeFilter(rows, { meal, band, tags, remaining, carbs });
  const fallback = carbs && !carbsTouched.current && !filtered.some(p => p.kind === 'dish');
  const shownCarbs = fallback ? null : carbs, list = fallback ? recipeFilter(rows, { meal, band, tags, remaining }) : filtered;
  // Калорийность, углеводы и особенности — подписью под рядом, что сейчас отсеивает список
  const bands = [...(remaining > 0 ? [['rest', 'До ' + n(remaining) + ' · под остаток']] : []), ['low', 'До 300'], ['mid', '300–600'], ['any', 'Любая']];
  const now = [band === 'rest' && remaining > 0 ? 'Под остаток ' + n(remaining) + ' ккал' : band === 'low' ? 'До 300 ккал' : band === 'mid' ? '300–600 ккал' : '', shownCarbs ? 'У' + carbTag(shownCarbs).slice(1) : '', ...RECIPE_TAGS.filter(([id]) => tags.includes(id)).map(([, text]) => text)].filter(Boolean);
  const dishes = list.filter(p => p.kind === 'dish').length;
  const reset = () => { carbsTouched.current = true; setBand('any'); setCarbs(null); setTags([]); };
  const chip = (on, text, click, key) => <button key={key || text} type="button" className={'chip' + (on ? ' chip--active' : '')} aria-pressed={on} onClick={() => { haptic(); click(); }}>{text}</button>;
  // Приём по часам — первым в списке, остальные следом.
  const nowMeal = mealNow(), dishRows = list.filter(p => p.kind === 'dish').sort((a, b) => (mealFromRecipe(b.meal) === nowMeal) - (mealFromRecipe(a.meal) === nowMeal)), own = rows.filter(p => p.kind === 'recipe');
  const suggestions = dishRows.slice(0, 5);
  const ownRow = p => { const key = productKey(p); return <React.Fragment key={key}><div className="diary-catalog-row"><button type="button" className="diary-food-main" aria-expanded={open === key} onClick={() => { haptic(); setOpen(open === key ? '' : key); }}><strong>{foodTitle(p)}</strong><small>{n(p.kcal)} ккал / {foodPer(p)} · Б {n(p.protein)} · Ж {n(p.fat)} · У {n(p.carbs)}</small><small className="swap-toggle">{open === key ? 'Скрыть состав' : 'Состав и замены'}</small></button><div className="diary-inline-actions">{!readOnly && <button className="button button--ghost" aria-label={'Изменить рецепт: ' + p.name} onClick={() => onEdit(p)}>Изменить</button>}{!readOnly && <button className="button" onClick={() => onAdd(p, meal)}>Добавить</button>}</div></div>{open === key && <ProductSwaps product={p} canAsk={canAsk} />}</React.Fragment>; };
  const tabs = [{ value: 'now', label: 'Сейчас' }, { value: 'week', label: 'Неделя' }, { value: 'own', label: 'Мои блюда' }];
  const shoppingCatalog = useCatalog();
  const toolbar = (count, onShopping) => <div className="nt-menu-toolbar">
    <Chips variant="nav" label="Раздел меню" items={tabs} value={tab} onChange={setTab} />
    <button type="button" className="icon-button nt-menu-cart" aria-label={'Список покупок · ' + count} onClick={onShopping}>
      <IconCart /><span>{count}</span>
    </button>
  </div>;
  return <div className="nt-menu">
    {tab !== 'week' && toolbar(menuShopping(suggestions.map(p => ({ recipe: shoppingCatalog.catalog.find(r => r.id === p.id), servings: 1 })), []).buy.length, () => setShopping(true))}
    {tab === 'now' && <>
      <p className="small muted">{remaining > 0 ? 'Влезает в остаток ' + n(remaining) + ' ккал' : 'Блюда тренера'}</p>
      <ErrorNote error={error} />
      {loading ? <Loading lead={false} rows={3} /> : suggestions.length ? <div className="nt-menu-list">{suggestions.map(p => <div className="nt-menu-dish" key={p.id}>
        <span className="nt-menu-dish__emoji" aria-hidden="true">{foodEmoji(p.name)}</span>
        <button type="button" className="nt-menu-dish__body" aria-expanded={open === productKey(p)} onClick={() => setOpen(open === productKey(p) ? '' : productKey(p))}><strong>{foodTitle(p)}</strong><small>{n(p.kcal)} ккал · {n(p.protein)} г белка{p.minutes ? ' · ' + p.minutes + ' мин' : ''} · от тренера</small><small>Состав и замены</small></button>
        {!readOnly && <button type="button" className="icon-button" aria-label={'Записать: ' + p.name} onClick={() => onAdd(p, meal)}><IconPlus size={20} /></button>}
        {open === productKey(p) && <div className="nt-menu-dish__details"><ProductSwaps product={p} canAsk={canAsk} /></div>}
      </div>)}</div> : <div className="recipe-empty"><p>Под эти условия блюд нет.</p><button type="button" className="button" onClick={() => { reset(); setMeal(null); }}>Сбросить фильтры</button></div>}
    </>}
    {shopping && <MenuShopping products={suggestions} storageScope={storageScope} onClose={() => setShopping(false)} />}
    {tab === 'week' && <MenuPlan renderControls={toolbar} targets={targets} day={day} readOnly={readOnly} storageScope={storageScope} onAdd={onAdd} allowedIds={rows.filter(p => p.kind === 'dish').map(p => p.id)} />}
    {tab === 'own' && <Section title="Мои блюда"><ErrorNote error={error} />{!readOnly && <button type="button" className="button button--primary button--block" onClick={onCreate}>+ Создать своё блюдо</button>}<Panel pad>{loading ? <Loading lead={false} rows={2} /> : own.length ? own.map(ownRow) : <p className="small muted nt-own-empty">Своё блюдо считается по составу — внесите один раз, дальше только граммы.</p>}</Panel></Section>}
{settingsOpen && <Sheet title="Настройки меню" onClose={() => onSettingsClose?.()} onDone={() => onSettingsClose?.()} done={tab !== 'now' ? 'Готово' : dishes ? 'Показать ' + dishes + ' ' + plural(dishes, 'блюдо', 'блюда', 'блюд') : 'Показать результат'}><div className="recipe-filters">{tab !== 'now' && <button type="button" className="button button--block" onClick={() => setTab('now')}>Подбор блюд в «Сейчас»</button>}{tab === 'now' && <p className="small muted">{[...now, carbHint].filter(Boolean).join(' · ')}</p>}{onSnacks && <button type="button" className="button" onClick={() => { onSettingsClose?.(); onSnacks(); }}>Перекус, который влезет</button>}{tab === 'now' && <><p className="recipe-filters__label">Приём пищи</p><div className="chips chips--wrap chips--flush">{chip(!meal, 'Любой', () => setMeal(null))}{DIARY_MEALS.map(m => chip(meal === m.id, m.label, () => setMeal(m.id), m.id))}</div><p className="recipe-filters__label">Калорийность порции</p><div className="chips chips--wrap chips--flush">{bands.map(([id, text]) => chip(band === id, text, () => setBand(id), id))}</div><p className="recipe-filters__label">Углеводы в порции</p><div className="chips chips--wrap chips--flush">{chip(!shownCarbs, 'Любые', () => { carbsTouched.current = true; setCarbs(null); }, 'carbs-any')}{CARB_LEVELS.map(l => chip(shownCarbs === l.id, l.label, () => { carbsTouched.current = true; setCarbs(l.id); }, 'carbs-' + l.id))}</div><p className="recipe-filters__label">Особенности</p><div className="chips chips--wrap chips--flush">{RECIPE_TAGS.map(([id, text]) => chip(tags.includes(id), text, () => setTags(t => t.includes(id) ? t.filter(x => x !== id) : [...t, id]), id))}</div>{now.length > 0 && <button type="button" className="button button--ghost recipe-filters__reset" onClick={() => { haptic(); reset(); }}>Сбросить фильтры</button>}</>}</div></Sheet>}</div>;
}
