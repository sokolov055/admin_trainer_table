import React, { useState, useEffect, useRef } from 'react';
import { apiMutate } from '../api.js';
import { Note, Loading, Sheet, Segmented } from '../ui.jsx';
import { IconHeart, IconChevron, IconScan, IconBarcode, IconPlus } from '../icons.jsx';
import { haptic } from '../telegram.js';
import { FoodFields, foodTitle, foodPer } from './FoodFields.jsx';
import FoodScan from './FoodScan.jsx';
import { foodEmoji } from './today-model.js';
import { ShopSearchRow } from './ShopSearchRow.jsx';
import { ShopProducts } from './ShopProducts.jsx';
import { apiPublic } from '../api.js';
import { productKey, label, requestId } from './diary-model.js';
import { useDiaryResource, useOperation, Field, ErrorNote, n, macroLine } from './diary-ui.jsx';
import { PlusBadge } from '../plus.jsx';

/**
 * Экран «Добавить еду». Вынесен из Diary.jsx 21.10.2026; рецепт берёт отсюда
 * же выбор ингредиента (ingredientsOnly).
 *
 * FT-744 (25.10.2026, владелец: «распознавание спрятано, а это наш козырь»):
 * сверху — «Сканер еды · AI» (FT-746) во всю ширину (когда фото доступно), под ним
 * поиск со штрихкодом в поле. Под «Ещё» — три редких способа: «Новый продукт»
 * (этикетка камерой или вручную — бывшие «Фото этикетки» и «Свой продукт»,
 * лист один и тот же), «Только калории», «Ладонью». «Своё блюдо» отсюда
 * убрано: рецепт заводят во вкладке «Рецепты», а не посреди записи еды.
 * «Новый продукт» открывается листом поверх списка: список остаётся со своим
 * поиском и вкладкой, назад возвращает к нему.
 */
// Все способы записи открываются из этого листа; ингредиент рецепта использует тот же поиск.
export function ProductPicker({ meal, day, onPick, onShopPick, onClose, onQuick, onDescribe, onRepeat, repeatCount = 0, onPhoto, photoPlus = false, mealLine, ingredientsOnly = false, startScan = '', initialQuery = '', onCartPick }) {
  const [scope, setScope] = useState('recent'), [query, setQuery] = useState(initialQuery), [q, setQ] = useState(initialQuery), [version, setVersion] = useState(0);
  const [error, setError] = useState(null), [busy, setBusy] = useState(''), [custom, setCustom] = useState(false), [scan, setScan] = useState(startScan);
  const [category, setCategory] = useState('products');
  const [shopRetry, setShopRetry] = useState(0);
  const [shop, setShop] = useState(null), [shopFound, setShopFound] = useState({ q: '', products: [], failed: false });
  const op = useOperation();
  useEffect(() => { const timer = setTimeout(() => setQ(query), 200); return () => clearTimeout(timer); }, [query]);
  // ВкусВилл ищется сразу вместе с нашей базой; общий лимит магазина бережёт пауза и кеш сервера
  useEffect(() => {
    const text = query.trim();
    if (ingredientsOnly || category !== 'products' || text.length < 3) return undefined;
    let alive = true;
    const controller = new AbortController();
    setShopFound({ q: text, products: [], failed: false, loading: true });
    const timer = setTimeout(() => {
      apiPublic('shop.search', { q: text }, { signal: controller.signal }).then(r => { if (alive) setShopFound({ q: text, products: (r.products || []).slice(0, 5), failed: false }); })
        .catch(e => { if (!alive || controller.signal.aborted) return; console.error('Поиск во ВкусВилле', e); if (alive) setShopFound({ q: text, products: [], failed: true }); });
    }, 500);
    return () => { alive = false; controller.abort(); clearTimeout(timer); };
  }, [query, ingredientsOnly, category, shopRetry]);
  const shopReady = shopFound.q === query.trim() && query.trim().length >= 3;
  const resource = useDiaryResource('diary.catalog', { q, scope: q ? 'all' : !ingredientsOnly && category === 'dishes' ? 'recipes' : scope === 'recipes' ? 'recent' : scope, refresh: version });
  const products = resource.data?.products || [];
  const toggle = async p => { setBusy(productKey(p)); setError(null); try { await op('diary.like', { kind: p.kind, id: p.id, liked: !p.liked }); haptic(); setVersion(v => v + 1); } catch (e) { setError(e); } finally { setBusy(''); } };
  const repeat = async () => {
    if (busy || !onRepeat) return;
    setBusy('repeat'); setError(null);
    try { await onRepeat(); } catch (e) { setError(e); } finally { setBusy(''); }
  };
  const quickAdd = async p => {
    if (!onShopPick || !meal || p.sourceType === 'vkusvill') { onPick(p); return; }
    if (busy) return;
    setBusy(productKey(p)); setError(null);
    try { await onShopPick(p, p.piece || (p.unit === 'portion' ? 1 : 100), requestId(), { day, meal }); haptic('success'); }
    catch (e) { console.error('Не удалось добавить еду', e); setError(e); }
    finally { setBusy(''); }
  };
  const dishes = products.filter(p => ['dish', 'recipe'].includes(p.kind));
  const groups = (category === 'dishes' && !ingredientsOnly ? [['Блюда', ['dish', 'recipe']]] : [['Продукты', ['food', 'ingredient']]])
    .map(([heading, kinds]) => [heading, products.filter(p => kinds.includes(p.kind))]).filter(([, list]) => list.length);
  const tabs = [['recent', 'Недавние'], ['favorites', 'Любимые'], ingredientsOnly ? ['all', 'Все'] : ['recipes', 'Мои блюда']];
  const row = p => <div className="diary-catalog-row" key={productKey(p)}>{!ingredientsOnly && <span className="nt-search-photo" aria-hidden="true">{foodEmoji(p.name)}</span>}<button className="diary-food-main" type="button" onClick={() => onCartPick ? setQuery(p.name) : onPick(p)} aria-label={'Добавить ' + p.name}><strong>{foodTitle(p)}</strong><small>{n(p.kcal)} ккал / {foodPer(p)}</small></button>{!ingredientsOnly && q && !onCartPick ? <button className="nt-search-add" type="button" disabled={!!busy} aria-label={'Быстро добавить: ' + p.name} onClick={() => quickAdd(p)}><span><IconPlus size={20} /></span></button> : !onCartPick && <button className="diary-like" type="button" aria-label={(p.liked ? 'Убрать из любимых: ' : 'В любимые: ') + p.name} aria-pressed={!!p.liked} disabled={!!busy || p.kind === 'legacy'} onClick={() => toggle(p)}><IconHeart size={19} /></button>}</div>;
  return <Sheet title={onCartPick ? 'Найти товар для корзины' : ingredientsOnly ? 'Ингредиент рецепта' : 'Добавить еду · ' + label(meal)} dirty={!onCartPick && !!query} locked={busy === 'repeat'} onClose={onClose} className="nt-product-picker" action={!ingredientsOnly && !onCartPick && onPhoto ? <button type="button" className="icon-button nt-picker-camera" aria-label="Сканер еды · AI" onClick={() => { haptic(); onPhoto(); }}><IconScan size={20} /></button> : null}>
    {!ingredientsOnly && onPhoto && <PhotoHero plus={photoPlus} onClick={() => { haptic(); onPhoto(); }} />}
    <div className="diary-search"><Field label="Поиск продуктов и блюд" placeholder="Продукт или блюдо" value={query} onChange={setQuery} /><div className="diary-search__tools"><button type="button" className={'diary-search__tool' + (scan === 'barcode' ? ' is-on' : '')} aria-label="Штрихкод" aria-pressed={scan === 'barcode'} onClick={() => { haptic(); setScan(s => s === 'barcode' ? '' : 'barcode'); }}><IconBarcode size={22} /></button></div></div>
    {!ingredientsOnly && !onCartPick && <Segmented glide label="Тип еды" value={category} onChange={setCategory} items={[{ value: 'products', label: 'Продукты' }, { value: 'dishes', label: 'Блюда' + (q ? ' · ' + dishes.length : '') }]} />}
    {!onCartPick && <FoodScan day={day} withAmount meal={meal} onShopPick={onShopPick} compact start={scan} onClose={() => setScan('')} onDraft={setCustom} onFound={onPick} />}
    {!q && !onCartPick && <div className="diary-tabs" aria-label="Источник продуктов">{tabs.map(([id, name]) => <button className={'chip' + (scope === id && !q ? ' chip--active' : '')} type="button" key={id} aria-pressed={scope === id && !q} onClick={() => { setScope(id); if (!ingredientsOnly) setCategory(id === 'recipes' ? 'dishes' : 'products'); setQuery(''); setQ(''); }}>{name}</button>)}</div>}
    <div className="diary-picker-results">
    <ErrorNote error={error || resource.error} />
    {resource.loading ? <Loading lead={false} rows={2} /> : groups.length ? groups.map(([heading, list]) => <section key={heading} aria-label={heading}>{groups.length > 1 && <h3 className="diary-catalog-heading">{heading}</h3>}{list.map(row)}</section>) : <p className="small muted">{q ? 'Ничего не найдено. Уточните запрос или добавьте продукт.' : scope === 'recent' ? 'Здесь появится записанная еда. Начните с поиска или сканера.' : scope === 'recipes' ? 'Свои рецепты можно создать в «Меню → Мои блюда».' : 'Любимых пока нет. Найдите еду поиском и отметьте сердечком.'}</p>}
    {!ingredientsOnly && category === 'products' && query.trim().length >= 3 && <section aria-label="ВкусВилл">
      {!shopReady || shopFound.loading ? <div role="status" aria-label="Ищем во ВкусВилле">{[0, 1, 2].map(i => <div className="nt-search-skeleton" key={i}><span /><span /></div>)}</div> : shopFound.failed ? <p className="small muted">ВкусВилл сейчас недоступен. <button type="button" className="button button--ghost" onClick={() => setShopRetry(x => x + 1)}>Повторить</button></p> : shopFound.products.length ? shopFound.products.map((p, i) => <ShopSearchRow key={p.id} product={p} index={i} onOpen={() => onCartPick ? onCartPick(p) : setShop(p)} />) : <p className="small muted">Во ВкусВилле не нашли</p>}
    </section>}
    {resource.stale && <p className="small muted">Сохранённый список</p>}
    {!ingredientsOnly && onRepeat && repeatCount > 0 && <button type="button" className="diary-repeat" disabled={!!busy} onClick={repeat}>{busy === 'repeat' ? 'Повторяю…' : 'Повторить ' + label(meal).toLowerCase() + ' вчера'} <small>{repeatCount} {repeatCount === 1 ? 'запись' : repeatCount < 5 ? 'записи' : 'записей'}</small></button>}
    {shop && <ShopProducts day={day} meal={meal} onShopPick={onShopPick} query={shop.name} initialProduct={shop} confirm onClose={() => setShop(null)} onPick={onPick} />}
    {!onCartPick && <div className="diary-picker-more" aria-label="Другие способы добавить еду">
      {!ingredientsOnly && onDescribe && <button type="button" className="button button--ghost" onClick={onDescribe}>Описать словами</button>}
      {!ingredientsOnly && onQuick && <button type="button" className="button button--ghost" onClick={onQuick}>Только калории</button>}
      <button type="button" className="button button--ghost" onClick={() => setCustom(true)}>Новый продукт</button>
    </div>}
    </div>
    {mealLine && <div className="diary-pickbar"><span>{mealLine}</span><button type="button" className="button button--primary" onClick={onClose}>Готово</button></div>}
    {custom && <CustomProduct initialFields={typeof custom === 'object' ? custom : {}} onClose={() => setCustom(false)} onCreated={onPick} />}
  </Sheet>;
}

export function PhotoHero({ onClick, plus = false }) {
  return <button type="button" className="photo-hero" onClick={onClick}><span className="photo-hero__icon"><IconScan size={24} /></span><span className="photo-hero__text"><strong>Сканер еды <span className="ai-badge">AI</span>{plus && <> <PlusBadge /></>}</strong><small>Наведите камеру на тарелку</small></span></button>;
}

function CustomProduct({ initialFields = {}, onCreated, onClose }) {
  const [fields, setFields] = useState({ name: '', brand: '', barcode: '', preparation: 'as_sold', unit: 'g', kcal: '', protein: '', fat: '', carbs: '', ...initialFields }), [error, setError] = useState(null), [busy, setBusy] = useState(false), [existing, setExisting] = useState(null);
  const initial = useRef(JSON.stringify(fields));
  const submit = async e => {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      const r = await apiMutate('food.add', fields);
      const p = { ...r.food, kind: 'food', unit: r.food.unit || 'g', source: r.food.source || 'С этикетки · не проверено' };
      if (r.existed) setExisting(p); else { haptic('success'); onCreated(p); }
    } catch (e) { setError(e); } finally { setBusy(false); }
  };
  return <Sheet title="Продукт с этикетки" dirty={JSON.stringify(fields) !== initial.current} onClose={onClose}><form className="diary-form" onSubmit={submit}><p className="small muted">Значения на 100 г, у напитков — на 100 мл. Укажите жирность в названии, бренд — отдельным полем. Штрихкод можно снять камерой или вписать цифрами. Карточка будет помечена как непроверенная. Карточка пополнит общий справочник без вашего имени. Личные данные и сведения о здоровье в название не вписывайте.</p><FoodScan withAmount disabled={busy} onDraft={patch => { setFields(f => ({ ...f, ...patch })); setExisting(null); }} onFound={onCreated} /><FoodFields value={fields} onChange={next => { setFields(next); setExisting(null); }} /><ErrorNote error={error} />{existing && <Note tone="info">Такая карточка уже есть: {n(existing.kcal)} ккал, {macroLine(existing)} на {foodPer(existing)}. Проверьте цифры. Если ваш отличается, уточните название.</Note>}<div className="diary-form-footer"><button className="button button--primary" disabled={busy}>Создать продукт</button>{existing && <button className="button" type="button" onClick={() => onCreated(existing)}>Использовать найденный</button>}</div></form></Sheet>;
}
