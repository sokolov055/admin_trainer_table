import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { apiPublic } from '../api.js';
import { loadApiConfig } from '../apiConfig.js';
import { Sheet, Note } from '../ui.jsx';
import { isNativeApp } from '../native-bridge.js';
import { IconCart, IconCopy, IconExternal, IconArrowDown, IconCheck, IconHelp, IconMinus, IconPlus, IconTrash } from '../icons.jsx';
import { ErrorNote } from './diary-ui.jsx';
import { foodEmoji } from './today-model.js';
import { parseLabelVariants } from './label-model.js';
import { packsFor, replacementQuantity, cartTotal, changeCartItem } from './shop-cart-model.js';
import './shop-cart.css';
import { prepareCartWindow, openShopLink, cartUrl } from './shop-cart-link.js';
import { ProductPicker } from './ProductPicker.jsx';
const MAX_ROWS = 30;
const money = v => Math.round(v).toLocaleString('ru-RU') + ' ₽';
function Photo({ product }) {
  const [src, setSrc] = useState(''), [failed, setFailed] = useState(false), [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let alive = true; setSrc(''); setFailed(false); setLoaded(false);
    if (product?.images?.[0]) loadApiConfig().then(cfg => { if (alive) setSrc(new URL('/shop/img?u=' + encodeURIComponent(product.images[0]), cfg.apiUrl).href); }).catch(e => { console.error('Фото корзины не загрузилось', e); if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [product]);
  return <span className={'nt-cart-photo' + (src && !failed && !loaded ? ' is-loading' : '')} aria-hidden="true">{src && !failed ? <img src={src} alt="" onLoad={() => setLoaded(true)} style={{ opacity: loaded ? 1 : 0 }} onError={() => setFailed(true)} /> : foodEmoji(product?.name || '')}</span>;
}
function CartRow({ item, row, replace, remove, quantity, menu }) {
  const start = useRef(null), moved = useRef(false), [offset, setOffset] = useState(0);
  const animateRemove = node => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || !node.animate) { remove(); return; }
    const animation = node.animate([{ transform: `translateX(${offset}px)`, opacity: 1 }, { transform: 'translateX(-100%)', opacity: 0 }], { duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' });
    animation.finished.then(remove).catch(() => {});
  };
  const finish = e => {
    if (!start.current) return;
    const width = e.currentTarget.getBoundingClientRect().width;
    start.current = null;
    if (offset < -width * .35) { animateRemove(e.currentTarget); return; }
    setOffset(0);
  };
  return <div className="nt-cart-swipe" data-cart-key={row.food}><div className="nt-cart-delete" style={{ opacity: offset < -4 ? 1 : 0 }} aria-hidden="true"><IconTrash size={20} />Убрать</div><div className="nt-cart-row" style={{ transform: `translateX(${offset}px)` }}
    onPointerDown={e => { if (e.button !== 0 || e.target.closest('.nt-cart-step')) return; start.current = { x: e.clientX, y: e.clientY }; moved.current = false; }}
    onPointerMove={e => { const s = start.current; if (!s) return; const dx = e.clientX - s.x, dy = e.clientY - s.y; if (!moved.current && Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) { start.current = null; return; } if (dx < -8) { moved.current = true; e.currentTarget.setPointerCapture(e.pointerId); setOffset(Math.max(-e.currentTarget.clientWidth, dx)); } }}
    onPointerUp={finish} onPointerCancel={() => { start.current = null; setOffset(0); }} onContextMenu={e => { e.preventDefault(); menu(); }}>
    <button className="nt-cart-main" type="button" aria-label={'Заменить: ' + item.product.name} onClick={() => { if (!moved.current) replace(); }}><Photo product={item.product} /><span><strong>{item.product.name}</strong><b>{money(item.product.price || 0)}</b><small>для: {row.food} · {Math.round(row.grams)} г</small></span></button>
    <div className="nt-cart-step"><button type="button" aria-label={'Уменьшить: ' + item.product.name} disabled={item.quantity <= 1} onClick={() => quantity(-1)}><IconMinus size={16} /></button><b>{item.quantity}</b><button type="button" aria-label={'Увеличить: ' + item.product.name} disabled={item.quantity >= 40} onClick={() => quantity(1)}><IconPlus size={16} /></button></div>
  </div></div>;
}
export function ShopCart({ rows, homeCount = 0, onClose }) {
  const native = isNativeApp();
  const list = useRef(rows.slice(0, MAX_ROWS)).current;
  const [items, setItems] = useState(() => list.map(() => ({ status: 'loading', product: null, quantity: 1 })));
  const [error, setError] = useState(null), [busy, setBusy] = useState(false), [replacement, setReplacement] = useState(null), [options, setOptions] = useState([]), [optionsBusy, setOptionsBusy] = useState(false), [optionsError, setOptionsError] = useState(null);
  const [help, setHelp] = useState(false), [context, setContext] = useState(null), [undo, setUndo] = useState(null), [searchIndex, setSearchIndex] = useState(null);
  const [fallback, setFallback] = useState(''), [copied, setCopied] = useState(false), [openError, setOpenError] = useState(null);
  const generation = useRef(0), mounted = useRef(false), listNode = useRef(null), positions = useRef(new Map());
  // После удаления соседние строки занимают новое место через transform, без анимации высоты.
  useLayoutEffect(() => {
    const next = new Map(), reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const node of listNode.current?.children || []) {
      const key = node.dataset.cartKey, top = node.offsetTop, previous = positions.current.get(key);
      if (!reduced && previous != null && previous !== top && node.animate) node.animate([{ transform: `translateY(${previous - top}px)` }, { transform: 'translateY(0)' }], { duration: 200, easing: 'cubic-bezier(.2,.8,.2,1)' });
      next.set(key, top);
    }
    positions.current = next;
  }, [items]);
  const patch = (i, change) => setItems(old => changeCartItem(old, i, change));
  const searchRow = async i => {
    patch(i, { status: 'loading' });
    try { const r = await apiPublic('shop.search', { q: list[i].food }); const product = (r.products || []).find(p => p.price != null); if (mounted.current) patch(i, product ? { status: 'ok', product, quantity: packsFor(list[i].grams, product) } : { status: 'none' }); }
    catch (e) { console.error('Не удалось подобрать товар', e); if (mounted.current) patch(i, { status: 'error' }); }
  };
  useEffect(() => { mounted.current = true; (async () => { for (let i = 0; i < list.length && mounted.current; i++) await searchRow(i); })(); return () => { mounted.current = false; generation.current++; }; }, []);
  useEffect(() => { if (!undo) return; const timer = setTimeout(() => setUndo(null), 4000); return () => clearTimeout(timer); }, [undo]);
  const remove = i => { setUndo({ i, item: items[i] }); patch(i, { status: 'removed' }); setContext(null); };
  const loadOptions = async i => {
    const seq = ++generation.current; setOptionsBusy(true); setOptionsError(null);
    try { const r = await apiPublic('shop.analogs', { id: items[i].product.id }); if (seq === generation.current) setOptions((r.products || []).filter(p => p.price != null).slice(0, 6)); }
    catch (e) { console.error('Не удалось загрузить замены', e); if (seq === generation.current) setOptionsError(e); }
    finally { if (seq === generation.current) setOptionsBusy(false); }
  };
  const openReplace = i => { setReplacement(i); setOptions([]); loadOptions(i); };
  const closeReplace = () => { generation.current++; setReplacement(null); };
  const picked = items.filter(x => x.status === 'ok');
  const total = cartTotal(items), searching = items.some(x => x.status === 'loading');
  const create = async () => {
    if (busy) return;
    setBusy(true); setError(null);
    // Окно создаётся в обработчике жеста, чтобы браузер не заблокировал его после запроса.
    let target;
    try {
      target = prepareCartWindow();
      const r = await apiPublic('shop.cart', { products: picked.map(x => ({ id: x.product.id, q: x.quantity })) });
      const url = cartUrl(r.link);
      try { await target.open(url); }
      catch (e) {
        target.close();
        console.error('Не удалось открыть готовую корзину', e);
        setOpenError(e); setCopied(false); setFallback(url);
      }
    }
    catch (e) { target?.close(); console.error('Не удалось открыть корзину', e); setError(e); } finally { setBusy(false); }
  };
  return <Sheet title="Корзина ВкусВилла" className="nt-cart-sheet" onClose={onClose}><div className="nt-cart-content">
    <div className="nt-cart-summary"><small>Подобрали к меню</small><strong key={total}>≈ {money(total)}</strong><small>{picked.length} из {list.length + homeCount} подобрано · {homeCount} дома есть</small><div className="nt-cart-progress" aria-label="Подбор товаров">{items.map((x, i) => <i key={i} className={x.status === 'ok' ? 'is-picked' : ''} />)}{Array.from({ length: homeCount }, (_, i) => <i key={'home' + i} className="is-home" />)}</div></div>
    <ErrorNote error={error} />
    <div className="nt-cart-list" ref={listNode}>{list.map((row, i) => { const x = items[i]; return x.status === 'removed' ? null : x.status === 'ok' ? <CartRow key={row.food} row={row} item={x} replace={() => openReplace(i)} remove={() => remove(i)} menu={() => setContext(i)} quantity={delta => patch(i, { quantity: Math.max(1, Math.min(40, x.quantity + delta)) })} /> : <div className="nt-cart-missing" data-cart-key={row.food} key={row.food}><span><strong>{row.food}</strong><small>{x.status === 'loading' ? 'Ищем…' : x.status === 'error' ? 'Не удалось найти товар' : 'Не нашли во ВкусВилле'}</small></span>{x.status !== 'loading' && <button className="button button--ghost" type="button" onClick={() => x.status === 'error' ? searchRow(i) : setSearchIndex(i)}>{x.status === 'error' ? 'Повторить' : 'Искать'}</button>}</div>; })}</div>
    {rows.length > MAX_ROWS && <Note tone="info">В корзину вошли первые {MAX_ROWS} продуктов списка.</Note>}
    </div><div className="nt-cart-footer"><button className="nt-cart-help" type="button" onClick={() => setHelp(true)}>Передаём только список товаров <IconHelp size={14} /></button><button className="button button--primary button--block" type="button" disabled={busy || searching || !picked.length} onClick={create}>{busy ? 'Открываем…' : `Открыть во ВкусВилле · ${money(total)}`}</button></div>
    {undo && <div className="nt-cart-undo" role="status">Убрано <button type="button" onClick={() => { patch(undo.i, undo.item); setUndo(null); }}>Вернуть</button></div>}
    {replacement != null && <Sheet title={'Заменить: ' + list[replacement].food} onClose={closeReplace}>
      <ErrorNote error={optionsError} />{optionsError && <button className="button" onClick={() => loadOptions(replacement)}>Повторить</button>}
      {optionsBusy && <p role="status">Ищем аналоги…</p>}
      {!optionsBusy && [items[replacement].product, ...options.filter(p => p.id !== items[replacement].product?.id)].filter(Boolean).map(p => <button key={p.id} type="button" className={'nt-cart-option' + (p.id === items[replacement].product?.id ? ' is-selected' : '')} aria-label={'Выбрать: ' + p.name} onClick={() => { patch(replacement, { status: 'ok', product: p, quantity: replacementQuantity(items[replacement], p, list[replacement].grams) }); closeReplace(); }}><Photo product={p} /><span><strong>{p.name}</strong><small>{parseLabelVariants(p.nutrition)[0]?.kcal ?? '—'} ккал на 100 г</small></span><b>{money(p.price)}</b>{p.id === items[replacement].product?.id && <IconCheck size={16} />}</button>)}
      {!optionsBusy && !optionsError && !options.length && <p className="small muted">Других товаров не нашли.</p>}
    </Sheet>}
    {searchIndex != null && <ProductPicker initialQuery={list[searchIndex].food} onClose={() => setSearchIndex(null)} onPick={() => setError(new Error('Выберите товар ВкусВилла для корзины.'))} onCartPick={p => { patch(searchIndex, { status: 'ok', product: p, quantity: packsFor(list[searchIndex].grams, p) }); setSearchIndex(null); }} />}
    {context != null && <Sheet title={items[context].product.name} onClose={() => setContext(null)}><button className="button button--block" onClick={() => remove(context)}><IconTrash size={20} /> Убрать</button></Sheet>}
    {fallback && <Sheet title="Корзина готова" onClose={() => { setFallback(''); setCopied(false); }}>
      <div className="nt-shop-open-options">
        {[[IconCart, 'Открыть в приложении ВкусВилл', 'app'], [IconArrowDown, 'Скачать ВкусВилл', 'store'], [IconExternal, 'Открыть в браузере', 'browser']].filter(([, , mode]) => native || mode !== 'app').map(([Icon, label, mode]) => <button key={mode} type="button" className="button button--block" onClick={async () => { try { await openShopLink(fallback, mode); setOpenError(null); } catch (e) { console.error('Открытие магазина', e); setOpenError(e); } }}><Icon size={20} />{label}</button>)}
        <button type="button" className="button button--block" onClick={async () => { try { await navigator.clipboard.writeText(fallback); setCopied(true); } catch (e) { console.error('Копирование корзины', e); setOpenError(new Error('Не удалось скопировать ссылку. Разрешите доступ к буферу обмена и повторите.')); } }}><IconCopy size={20} />Скопировать ссылку</button>
        {copied && <p role="status">Скопировано</p>}
        <ErrorNote error={openError} />
      </div>
    </Sheet>}
    {help && <Sheet title="Передача товаров" onClose={() => setHelp(false)}><p>Для поиска передаются названия продуктов, для корзины — выбранные товары и количество. Имя, телефон и записи дневника не передаются. Оплата и доставка — во ВкусВилле.</p></Sheet>}
  </Sheet>;
}
