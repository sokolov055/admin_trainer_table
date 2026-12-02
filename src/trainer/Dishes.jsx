import { useReturnScroll } from '../scroll.js';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useData } from '../useData.js';
import { apiMutate } from '../api.js';
import { haptic } from '../telegram.js';
import {
  Panel, Chips, Segmented, Loading, ErrorState, Empty, Note, Field, Tag, Search, formatNumber, plural,
  BackButton, Sheet,
} from '../ui.jsx';
import {
  IconAlert, IconNutrition, IconSearch, IconClose, IconPlus, IconEye, IconClock, IconFlame, IconSend,
  IconRefresh, IconBolt, IconMoney, IconDumbbell, IconArrowDown, IconArrowUp, IconSunrise, IconBowl,
  IconMoon, IconNoMilk, IconSliders, IconCopy,
  IconCamera, IconImage, IconList, IconTrash,
} from '../icons.jsx';
import { mediaUrl, shrinkPhoto, uploadDishPhoto } from '../library.js';
import SwipeRow from '../SwipeRow.jsx';
import { EGG_SIZES, pieceLabel, mlLabel } from '../nutrition/pieces.js';
import { carbLevel, carbTag } from '../nutrition/carbs.js';
import '../nutrition/carbs.css';
import { NO_FILTERS, filterCount, shownDishes } from './dish-list-model.js';
import { Tiles } from './ProgramList.jsx';
import FoodCatalog from './FoodCatalog.jsx';
/* plib-* — общий язык списков «Программ»; meal-* — приёмы пищи */
import './programs-lib.css';
import './dishes-lib.css';
import LibraryShare from './LibraryShare.jsx';
import { ShareBadge, SelectionEntry, SelectionModeBar, SelectBox, ShareSelectionDock } from './library-selection.jsx';

/**
 * Блюда для рациона клиентов (Шаблоны → Блюда).
 *
 * Новые блюда приходят черновиками: клиент видит только опубликованные.
 * Здесь тренер читает состав, КБЖУ и рецепт, публикует или скрывает, правит
 * граммовку и шаги, заводит своё. КБЖУ и метки («быстро», «без молочного»…)
 * сервер считает из состава сам — вписывать их руками не нужно и нельзя.
 */

const STATUS = [
  { value: 'draft', label: 'Черновики' },
  { value: 'published', label: 'У клиентов' },
  { value: 'hidden', label: 'Скрытые' },
];
const MEALS = ['завтрак', 'обед', 'ужин', 'перекус'];

/** Обложка карточки: цвет и значок приёма пищи (макет v4, палитра — предложение) */
const MEAL_LOOK = {
  'завтрак': { key: 'zav', icon: IconSunrise },
  'обед': { key: 'ob', icon: IconBowl },
  'ужин': { key: 'uz', icon: IconMoon },
  'перекус': { key: 'per', icon: IconNutrition },
};

/** Метки сервера — значками, без слов (меньше текста); подсказка — в title */
const TAG_ICONS = {
  'быстро': { icon: IconBolt, tone: 'warm', title: 'Быстро' },
  'бюджетно': { icon: IconMoney, title: 'Бюджетное' },
  'без молочного': { icon: IconNoMilk, title: 'Без молочного' },
  'вегетарианское': { icon: IconNutrition, title: 'Вегетарианское' },
  'высокобелковое': { icon: IconDumbbell, title: 'Высокобелковое' },
};

export default function Dishes({ owner = false, initialSection = 'dishes' }) {
  const [section, setSection] = useState(initialSection === 'products' && owner ? 'products' : 'dishes');
  const sections = owner
    ? [{ value: 'dishes', label: 'Блюда' }, { value: 'products', label: 'Продукты' }]
    : [{ value: 'dishes', label: 'Блюда' }];
  return (
    section === 'products'
      ? <><div className="dish-levelbar">
          {sections.length > 1 && <Segmented
            items={sections}
            value={section}
            onChange={(value) => { setSection(value); haptic(); }}
            label="Блюда или продукты"
            track
          />}
        </div><FoodCatalog /></>
      : <DishList owner={owner} sections={sections} section={section} onSection={(value) => { setSection(value); haptic(); }} />
  );
}

function DishList({ owner, sections, section, onSection }) {
  const { loading, data, error, reload } = useData('dishes.list', {}, []);
  const [status, setStatus] = useState('draft');
  const [scope, setScope] = useState('mine');
  const [meal, setMeal] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null);
  const [editing, setEditing] = useState(null);
  const [searching, setSearching] = useState(false);
  const [filters, setFilters] = useState(NO_FILTERS);
  const [sheet, setSheet] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [failure, setFailure] = useState(null);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState(() => new Set());
  const stopSelecting = () => { setSelecting(false); setSelected(new Set()); };
  useEffect(() => { if (selecting) stopSelecting(); }, [status, meal, q, filters, searching]); // eslint-disable-line react-hooks/exhaustive-deps
  // Из карточки блюда — обратно на то же место списка
  useReturnScroll(!!(open || editing));

  if (loading) return <Loading rows={4} />;
  if (error) return <ErrorState error={error} onRetry={reload} />;

  const dishes = data.dishes || [];
  const foods = data.foods || [];

  if (editing) {
    return (
      <DishEditor
        dish={editing.copy ? { ...editing.copy, id: undefined } : editing.new ? null : editing}
        foods={foods}
        initialSection={editing.initialSection || 'dish'}
        onCancel={() => setEditing(null)}
        onSaved={(saved) => { setEditing(null); setOpen(saved.id); reload(); }}
      />
    );
  }

  const current = open ? dishes.find((d) => d.id === open) : null;
  if (current) {
    return <DishView dish={current} onBack={() => setOpen(null)}
      onEdit={(initialSection) => setEditing({ ...current, initialSection })}
      onCopy={(initialSection) => setEditing({ copy: current, initialSection })}
      onChanged={reload} />;
  }

  const scopeOf = (d) => d.scope || 'mine';
  const scoped = dishes.filter((d) => scopeOf(d) === scope);
  const count = (s) => scoped.filter((d) => d.status === s).length;
  const inStatus = scoped.filter((d) => d.status === status);
  const shown = shownDishes(inStatus, { q, meal, filters });
  const toggleSelected = (id) => setSelected((before) => {
    const next = new Set(before);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const changeStatus = async (d, next) => {
    setBusyId(d.id);
    setFailure(null);
    try {
      await apiMutate('dish.status', { id: d.id, status: next });
      haptic('success');
      reload();
    } catch (err) {
      setFailure(err);
    } finally {
      setBusyId(null);
    }
  };

  /* Смахнуть влево — действие со статусом. «Удалить» нет: сервер блюда не
     удаляет (dish.status, dish.save), поэтому extra без onDelete — как у
     «Общих» программ. Пока тянется тень «Опубликовать», карточка стоит на месте. */
  const swipeExtra = (d) => {
    if (d.status === 'draft') return { text: 'Опубликовать', label: `Опубликовать «${d.name}»`, icon: <IconSend size={20} />, onClick: () => changeStatus(d, 'published') };
    if (d.status === 'published') return { text: 'Скрыть', label: `Скрыть «${d.name}»`, icon: <IconEye size={20} />, onClick: () => changeStatus(d, 'hidden') };
    return { text: 'В черновики', label: `Вернуть «${d.name}» в черновики`, icon: <IconRefresh size={20} />, onClick: () => changeStatus(d, 'draft') };
  };
  const statusLabel = status === 'draft'
    ? `${shown.length} ${plural(shown.length, 'черновик', 'черновика', 'черновиков')}`
    : status === 'published'
      ? `${shown.length} у клиентов`
      : `${shown.length} скрыто`;

  return (
    <>
      {(owner || !selecting) && (
        <div className="dish-levelbar">
          {owner && <Segmented
            items={sections}
            value={section}
            onChange={onSection}
            label="Блюда или продукты"
            track
          />}
          {!selecting && <>
            <button type="button" className="plib-ib" aria-label={searching ? 'Закрыть поиск' : 'Поиск блюд'} aria-pressed={searching}
              onClick={() => { haptic(); if (searching) setQ(''); setSearching(!searching); }}>
              {searching ? <IconClose size={20} /> : <IconSearch size={20} />}
            </button>
            <button type="button" className="plib-ib plib-ib--add" aria-label="Новое блюдо"
              onClick={() => { haptic(); setSheet('new'); }}>
              <IconPlus size={22} />
            </button>
          </>}
        </div>
      )}
      {selecting
        ? <SelectionModeBar count={selected.size} onDone={stopSelecting} />
        : <>
          <Segmented
            items={[
              { value: 'mine', label: <>Мои<em className="plib-count">{dishes.filter((d) => scopeOf(d) === 'mine').length}</em></> },
              { value: 'common', label: <>Общие<em className="plib-count">{dishes.filter((d) => scopeOf(d) === 'common').length}</em></> },
            ]}
            value={scope}
            onChange={(value) => { stopSelecting(); setScope(value); haptic(); }}
            label="Чьи записи"
            track
          />
          <Segmented
            items={STATUS.map((s) => ({ value: s.value, label: <>{s.label}<em className="plib-count">{count(s.value)}</em></> }))}
            value={status}
            onChange={(v) => { setStatus(v); haptic(); }}
            label="Какие блюда"
            track
          />
          {status === 'draft' && count('draft') > 0 && <p className="library__hint--lead dish-hint">Черновики клиенты не видят.</p>}
          {searching && <div className="plib-search"><Search value={q} onChange={setQ} placeholder="Название или продукт" /></div>}
          <SelectionEntry count={shown.length} label={statusLabel} disabled={scope !== 'mine' || !shown.some((d) => d.shareable !== false)} onSelect={() => setSelecting(true)} />
          {!searching && (
            <div className="chips plib-chips" role="toolbar" aria-label="Фильтры и приёмы пищи">
              <button type="button" className={'chip plib-chip' + (filterCount(filters) > 0 ? ' chip--active' : '')}
                onClick={() => { haptic(); setSheet('filter'); }}>
                <IconSliders size={16} />Фильтры{filterCount(filters) > 0 && <b className="plib-badge">{filterCount(filters)}</b>}
              </button>
              <button type="button" className={'chip plib-chip' + (meal === '' ? ' chip--active' : '')} aria-pressed={meal === ''}
                onClick={() => { setMeal(''); haptic(); }}>Все</button>
              {MEALS.map((m) => {
                const look = MEAL_LOOK[m] || MEAL_LOOK['перекус'];
                const MealIcon = look.icon;
                return (
                  <button key={m} type="button" aria-pressed={meal === m}
                    className={'chip plib-chip' + (meal === m ? ' chip--active' : '')}
                    onClick={() => { setMeal(m); haptic(); }}>
                    <span className={'plib-dot plib-dot--sm plib-meal--' + look.key} aria-hidden="true"><MealIcon size={12} /></span>
                    {m}
                  </button>
                );
              })}
            </div>
          )}
        </>}

      {shown.length === 0 && (
        <Empty icon={IconNutrition} title="Здесь пусто" text={status === 'draft' ? 'Все черновики разобраны.' : 'Записей с таким отбором нет.'} />
      )}

      {shown.map((d, i) => {
        const card = (
          <button type="button" className="plib-card" style={{ '--i': Math.min(i, 8) }} onClick={() => { selecting && d.shareable !== false ? toggleSelected(d.id) : setOpen(d.id); haptic(); }}>
            <DishCard d={d} />
          </button>
        );
        if (selecting && d.shareable !== false) return <div key={d.id} className="plib-row library-select-row">
          <SelectBox selected={selected.has(d.id)} label={`Выбрать «${d.name}»`} onToggle={() => toggleSelected(d.id)} />
          {card}
        </div>;
        return (
          <SwipeRow key={d.id} className="plib-row plib-swipe" disabled={busyId === d.id} extra={d.editable === false ? null : swipeExtra(d)}>
            {card}
          </SwipeRow>
        );
      })}
      <ShareSelectionDock kind="dish" ids={[...selected]} onCancel={stopSelecting} onDone={() => { stopSelecting(); reload(); }} />

      {sheet === 'filter' && (
        <DishFilterSheet dishes={inStatus} q={q} meal={meal} filters={filters}
          onChange={setFilters} onMeal={setMeal} onClose={() => setSheet(null)} />
      )}
      {sheet === 'new' && (
        <DishNewSheet dishes={dishes}
          onClose={() => setSheet(null)}
          onBlank={() => { setSheet(null); setEditing({ new: true }); }}
          onCopy={(d) => { setSheet(null); setEditing({ copy: d }); }} />
      )}

      {failure && <Note tone="critical" icon={IconAlert}>{failure.message}</Note>}
    </>
  );
}

/** Лист «Фильтры»: приём пищи, время готовки, метки, порядок (макет v4) */
function DishFilterSheet({ dishes, q, meal, filters, onChange, onMeal, onClose }) {
  const set = (patch) => onChange({ ...filters, ...patch });
  const reset = () => { onChange({ ...NO_FILTERS, sort: filters.sort }); onMeal(''); };
  const count = shownDishes(dishes, { q, meal, filters }).length;
  return (
    <Sheet title="Фильтры" onClose={onClose}
      action={filterCount(filters) > 0 ? <button type="button" className="button button--ghost" onClick={reset}>Сбросить</button> : null}>
      <div className="plib-filter">
        <h4>Приём пищи</h4>
        <Tiles cols={4} label="Приём пищи" value={meal} onChange={(v) => { haptic(); onMeal(v); }}
          items={MEALS.map((m) => {
            const look = MEAL_LOOK[m] || MEAL_LOOK['перекус'];
            const MealIcon = look.icon;
            return { value: m, label: m, icon: <span className={'plib-dot plib-meal--' + look.key} aria-hidden="true"><MealIcon size={18} /></span> };
          })} />
        <h4>Время готовки</h4>
        <Tiles cols={3} label="Время готовки" value={filters.time} onChange={(v) => { haptic(); set({ time: v }); }}
          items={[
            { value: 15, label: <b>15′</b> },
            { value: 30, label: <b>30′</b> },
            { value: 0, label: <b>∞</b> },
          ]} />
        <h4>Метки</h4>
        <div className="plib-tiles plib-tiles--4" role="group" aria-label="Метки">
          {Object.entries(TAG_ICONS).map(([tag, look]) => {
            const TagIcon = look.icon;
            const on = filters.tags.includes(tag);
            return (
              <button key={tag} type="button" aria-pressed={on}
                className={'plib-tile' + (on ? ' is-on' : '')}
                onClick={() => { haptic(); set({ tags: on ? filters.tags.filter((t) => t !== tag) : [...filters.tags, tag] }); }}>
                <span className="dish-mdot" aria-hidden="true"><TagIcon size={18} /></span>
                {look.title}
              </button>
            );
          })}
        </div>
        <h4>Порядок</h4>
        <Segmented track label="Порядок" value={filters.sort} onChange={(v) => { haptic(); set({ sort: v }); }}
          items={[{ value: 'meal', label: 'По приёму' }, { value: 'az', label: 'А–Я' }]} />
        <button type="button" className="button button--primary button--block plib-filter__go" onClick={onClose}>
          {count ? `Показать: ${count}` : 'Ничего не нашлось'}
        </button>
      </div>
    </Sheet>
  );
}

/** Лист «Новое блюдо»: с нуля или копия похожего («сканер штрихкода» — нет) */
function DishNewSheet({ dishes, onClose, onBlank, onCopy }) {
  const [step, setStep] = useState('menu');
  const [q, setQ] = useState('');
  const query = q.trim().toLowerCase();
  const similar = dishes.filter((d) => !query || d.name.toLowerCase().includes(query));
  return (
    <Sheet title={step === 'copy' ? 'Копия какого блюда' : 'Новое блюдо'} onClose={onClose}>
      {step === 'menu' && (
        <div className="plib-menu">
          <button type="button" className="plib-menu__item" onClick={() => { haptic(); onBlank(); }}>
            <span className="plib-menu__icon"><IconPlus size={22} /></span>
            <span><b>С нуля</b><small>Пустое блюдо</small></span>
          </button>
          {dishes.length > 0 && (
            <button type="button" className="plib-menu__item" onClick={() => { haptic(); setStep('copy'); }}>
              <span className="plib-menu__icon"><IconCopy size={22} /></span>
              <span><b>Копия</b><small>Взять похожее и поправить</small></span>
            </button>
          )}
        </div>
      )}
      {step === 'copy' && (
        <div className="plib-pick">
          <Search value={q} onChange={setQ} placeholder="Поиск блюда" />
          {similar.map((d) => {
            const look = MEAL_LOOK[d.meal] || MEAL_LOOK['перекус'];
            const MealIcon = look.icon;
            return (
              <button key={d.id} type="button" className="plib-menu__item" onClick={() => { haptic(); onCopy(d); }}>
                <span className={'plib-cover plib-cover--sm plib-meal--' + look.key} aria-hidden="true"><MealIcon size={18} /></span>
                <span><b>{d.name}</b><small>{d.meal}</small></span>
              </button>
            );
          })}
          {similar.length === 0 && <p className="small muted">Блюд с таким именем нет.</p>}
          <button type="button" className="button button--ghost button--block" onClick={() => { setStep('menu'); setQ(''); }}>Назад</button>
        </div>
      )}
    </Sheet>
  );
}

/** Карточка блюда: обложка приёма пищи, факты значками, метки значками */
function DishCard({ d }) {
  const look = MEAL_LOOK[d.meal] || MEAL_LOOK['перекус'];
  const MealIcon = look.icon;
  const level = carbLevel(d.per);
  return (
    <>
      <DishCover dish={d} className={'plib-cover plib-meal--' + look.key}><MealIcon size={28} /></DishCover>
      <span className="plib-body">
        <span className="plib-name">{d.name}</span>
        <span className={'plib-goalname plib-mealtext--' + look.key}>{d.meal}</span>
        <span className="plib-facts">
          {d.minutes > 0 && <span title="Минут на готовку"><IconClock size={14} />{d.minutes}</span>}
          {d.per.kcal > 0 && <span title="Ккал на порцию"><IconFlame size={14} />{formatNumber(d.per.kcal)}</span>}
          {d.portions > 1 && <span title="Порций">×{d.portions}</span>}
        </span>
        {(level || d.tags.length > 0) && (
          <span className="dish-tags" aria-hidden="true">
            {/* Уровень углеводов считается из КБЖУ (FT-709) — средний не показываем */}
            {level === 'low' && <span className="dish-itag dish-itag--cool" title="Углеводов мало"><IconArrowDown size={13} /></span>}
            {level === 'high' && <span className="dish-itag dish-itag--warm" title="Углеводов много"><IconArrowUp size={13} /></span>}
            {d.tags.map((t) => {
              const tag = TAG_ICONS[t];
              if (!tag) return null;
              const TagIcon = tag.icon;
              return <span key={t} className={'dish-itag' + (tag.tone ? ' dish-itag--' + tag.tone : '')} title={tag.title}><TagIcon size={13} /></span>;
            })}
          </span>
        )}
      </span>
      <span className="plib-side">
        <ShareBadge item={d} />
        <span className="plib-flags">
          <span className={d.status === 'published' ? 'is-on' : ''} title={d.status === 'published' ? 'Видят клиенты' : 'Клиенты не видят'}><IconEye size={15} /></span>
        </span>
        {d.status === 'draft' && <span className="plib-free">черновик</span>}
        {d.status === 'hidden' && <span className="plib-free">скрыто</span>}
      </span>
    </>
  );
}

function DishCover({ dish, className, children }) {
  const [failed, setFailed] = useState(false);
  const src = dish.photo && !failed ? mediaUrl(dish.photo) : '';
  return (
    <span className={className} aria-hidden="true">
      {src ? <img src={src} alt="" onError={() => setFailed(true)} /> : children}
    </span>
  );
}

function DishView({ dish, onBack, onEdit, onCopy, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const [recipeOpen, setRecipeOpen] = useState(false);
  const totalGrams = dish.items.reduce((sum, item) => sum + Number(item.grams || 0), 0);
  const mine = dish.editable === undefined ? (dish.scope || 'mine') === 'mine' : !!dish.editable;
  const shareable = dish.shareable === undefined ? mine : !!dish.shareable;

  const setStatus = async (status) => {
    setBusy(true);
    setFailure(null);
    try {
      await apiMutate('dish.status', { id: dish.id, status });
      haptic('success');
      onChanged();
    } catch (err) {
      setFailure(err);
    } finally {
      setBusy(false);
    }
  };

  if (recipeOpen) {
    return (
      <>
        <BackButton label={dish.name} onClick={() => setRecipeOpen(false)} />
        <Panel pad className="dish-view dish-recipe-view">
          <div className="dish-recipe-view__head">
            <div>
              <h2 className="library__title">Рецепт</h2>
              <p className="small muted">{dish.name} · {dish.minutes} мин · {dish.portions} {plural(dish.portions, 'порция', 'порции', 'порций')}</p>
            </div>
            <Tag tone="good">обязательный</Tag>
          </div>
          <h3 className="dish__h">Состав на всё блюдо</h3>
          <ul className="dish__items">
            {dish.items.map((i) => {
              const shown = pieceLabel(i.food, i.grams, EGG_SIZES[2]) || mlLabel(i.food, i.grams);
              return <li key={i.food}><span>{i.food}</span><span>{shown ? shown + ' (' + formatNumber(i.grams) + ' г)' : formatNumber(i.grams) + ' г'}</span></li>;
            })}
          </ul>
          {dish.items.some((i) => pieceLabel(i.food, i.grams, EGG_SIZES[2])) && (
            <p className="small muted dish-note">Яйца в штуках указаны для крупных (С0, 55 г без скорлупы); клиент выбирает свой размер.</p>
          )}
          <h3 className="dish__h">Как готовить</h3>
          <ol className="recipe__steps">{dish.steps.map((s, k) => <li key={k}>{s}</li>)}</ol>
          <div className="dish-facts">
            <h3>Связь с блюдом</h3>
            <p className="small muted">КБЖУ блюда автоматически считается из этого состава. Отдельной копии рецепта нет.</p>
          </div>
          <div className="library__actions">
            {mine ? <>
              <button className="button button--primary" onClick={() => onEdit('recipe')}>Изменить рецепт</button>
              {shareable && <LibraryShare kind="dish" id={dish.id} onChanged={onChanged} />}
            </> : (
              <button className="button button--primary" onClick={() => onCopy('recipe')}><IconCopy size={17} />К себе</button>
            )}
          </div>
        </Panel>
      </>
    );
  }

  return (
    <>
      <BackButton label="Блюда" onClick={onBack} />
      <Panel pad className="dish-view">
        <div className="dish-hero">
          {dish.photo
            ? <img src={mediaUrl(dish.photo)} alt={`Готовое блюдо «${dish.name}»`} />
            : <span className="dish-hero__empty"><IconImage size={32} /><small>Фото пока нет</small></span>}
        </div>
        <h2 className="library__title">{dish.name}</h2>
        <div className="item__meta library__meta">
          <Tag tone={dish.status === 'published' ? 'good' : undefined}>
            {dish.status === 'published' ? 'у клиентов' : dish.status === 'hidden' ? 'скрыто' : 'черновик'}
          </Tag>
          <span>{dish.meal} · {dish.minutes} мин · {dish.portions} {plural(dish.portions, 'порция', 'порции', 'порций')}</span>
        </div>

        <div className="dish-metrics" aria-label="Пищевая ценность порции">
          <span><strong>{dish.per.kcal}</strong><small>ккал</small></span>
          <span><strong>{formatNumber(dish.per.protein)} г</strong><small>белок</small></span>
          <span><strong>{dish.portions}</strong><small>{plural(dish.portions, 'порция', 'порции', 'порций')}</small></span>
        </div>
        {(dish.tags.length > 0 || carbLevel(dish.per)) && (
          <div className="dish__tags">
            {carbLevel(dish.per) && <span className={'card__tag card__tag--carbs-' + carbLevel(dish.per)}>{carbTag(carbLevel(dish.per))}</span>}
            {dish.tags.map((t) => <span key={t} className="card__tag">{t}</span>)}
          </div>
        )}
        <div className="dish-facts">
          <h3>Для дневника</h3>
          <dl>
            <div><dt>Вес порции</dt><dd>{formatNumber(totalGrams / dish.portions)} г</dd></div>
            <div><dt>Приём пищи</dt><dd>{dish.meal}</dd></div>
            <div><dt>Видимость</dt><dd>{dish.status === 'published' ? 'у клиентов' : dish.status === 'hidden' ? 'скрыто' : 'черновик'}</dd></div>
          </dl>
        </div>
        <button type="button" className="dish-link" onClick={() => { setRecipeOpen(true); haptic(); }}>
          <span><b>Рецепт</b><small>{dish.items.length} {plural(dish.items.length, 'продукт', 'продукта', 'продуктов')} · {dish.steps.length} {plural(dish.steps.length, 'шаг', 'шага', 'шагов')} · {dish.minutes} мин</small></span>
          <IconList size={20} />
        </button>

        {failure && <Note tone="critical" icon={IconAlert}>{failure.message}</Note>}

        <div className="library__actions">
          {mine ? <>
            {dish.status !== 'published' && (
              <button className="button button--primary" disabled={busy} onClick={() => setStatus('published')}>Опубликовать</button>
            )}
            <button className="button" disabled={busy} onClick={() => onEdit('dish')}>Изменить</button>
            {dish.status !== 'hidden'
              ? <button className="button button--ghost" disabled={busy} onClick={() => setStatus('hidden')}>Скрыть</button>
              : <button className="button button--ghost" disabled={busy} onClick={() => setStatus('draft')}>В черновики</button>}
            {shareable && <LibraryShare kind="dish" id={dish.id} onChanged={onChanged} />}
          </> : (
            <button className="button button--primary" disabled={busy} onClick={() => onCopy('dish')}><IconCopy size={17} />К себе</button>
          )}
        </div>
        <p className="small muted">КБЖУ и метки считаются из состава: поправите граммы — цифры пересчитаются сами.</p>
      </Panel>
    </>
  );
}

/** Своё блюдо или правка: состав — из справочника, шаги — по строке */
function DishEditor({ dish, foods, initialSection = 'dish', onCancel, onSaved }) {
  const [name, setName] = useState(dish ? dish.name : '');
  const [photo, setPhoto] = useState(dish ? dish.photo || '' : '');
  const [meal, setMeal] = useState(dish ? dish.meal : 'обед');
  const [portions, setPortions] = useState(String(dish ? dish.portions : 1));
  const [minutes, setMinutes] = useState(String(dish ? dish.minutes : 20));
  const [budget, setBudget] = useState(dish ? dish.budget : true);
  const [items, setItems] = useState(dish ? dish.items.map((i) => ({ ...i, grams: String(i.grams) })) : [{ food: '', grams: '' }]);
  const [steps, setSteps] = useState(dish ? [...dish.steps] : ['']);
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const photoInput = useRef(null);
  const recipeSection = useRef(null);

  useEffect(() => {
    if (initialSection !== 'recipe') return;
    requestAnimationFrame(() => recipeSection.current?.scrollIntoView({ block: 'start' }));
  }, [initialSection]);

  const names = useMemo(() => foods.map((f) => f.name), [foods]);
  const setItem = (k, key, value) => setItems((list) => list.map((it, i) => (i === k ? { ...it, [key]: value } : it)));
  const setStep = (k, value) => setSteps((list) => list.map((step, i) => (i === k ? value : step)));

  const choosePhoto = async (file) => {
    if (!file) return;
    setPhotoBusy(true);
    setFailure(null);
    try {
      const blob = await shrinkPhoto(file, 1600);
      const uploaded = await uploadDishPhoto(blob);
      setPhoto(uploaded.url);
      haptic('success');
    } catch (err) {
      setFailure(err);
    } finally {
      setPhotoBusy(false);
      if (photoInput.current) photoInput.current.value = '';
    }
  };

  const save = async () => {
    setBusy(true);
    setFailure(null);
    try {
      const saved = await apiMutate('dish.save', {
        id: dish ? dish.id : undefined,
        name, photo, meal, portions: Number(portions), minutes: Number(minutes), budget,
        items: items.filter((i) => i.food.trim()).map((i) => ({ food: i.food.trim(), grams: Number(String(i.grams).replace(',', '.')) })),
        steps: steps.map((s) => s.trim()).filter(Boolean),
      });
      haptic('success');
      onSaved(saved);
    } catch (err) {
      setFailure(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {/* Сверху — куда ведёт стрелка, как у шаблонов; «Отмена» — обычной
          кнопкой рядом с «Сохранить», а не стрелкой (аудит 24.10.2026) */}
      <BackButton label={dish && dish.id ? 'К блюду' : 'Блюда'} onClick={onCancel} />
      <Panel pad>
        <div className="library__form">
          <div className="dish-editor__head">
            <h2 className="library__title">{dish && dish.id ? 'Изменить' : 'Новая запись'}</h2>
            <span className="dish-unsaved">не сохранено</span>
          </div>

          <div className="dish-photo-edit">
            <button type="button" className="dish-photo-edit__pick" disabled={photoBusy} onClick={() => photoInput.current?.click()}>
              {photo
                ? <img src={mediaUrl(photo)} alt="Обложка блюда" />
                : <span><IconCamera size={26} /><b>{photoBusy ? 'Загружаем…' : 'Добавить фото'}</b><small>Без людей и личных данных</small></span>}
            </button>
            <input ref={photoInput} className="dish-photo-edit__input" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => choosePhoto(event.target.files?.[0])} />
            {photo && (
              <div className="dish-photo-edit__actions">
                <button type="button" className="button button--ghost" disabled={photoBusy} onClick={() => photoInput.current?.click()}>Заменить</button>
                <button type="button" className="button button--ghost" disabled={photoBusy} onClick={() => setPhoto('')}><IconTrash size={16} /> Удалить</button>
              </div>
            )}
          </div>

          <section className="dish-form-section" aria-labelledby="dish-editor-main">
            <h3 id="dish-editor-main" className="dish-editor__section-title">Блюдо</h3>
            <Field label="Название" inputMode="text" value={name} onChange={setName} placeholder="Гречка с курицей" />
            <div>
              <span className="field__label">Приём пищи</span>
              <Chips items={MEALS.map((m) => ({ value: m, label: m }))} value={meal} onChange={setMeal} />
            </div>
            <Field label="Порций получается" inputMode="numeric" value={portions} onChange={setPortions} />
            <p className="small muted dish-editor__hint">КБЖУ и вес порции считаются из состава рецепта. Сохранённые записи дневника останутся снимками.</p>
          </section>

          <section ref={recipeSection} className="dish-form-section dish-form-section--recipe" aria-labelledby="dish-editor-recipe">
            <div className="dish-editor__section-head">
              <h3 id="dish-editor-recipe" className="dish-editor__section-title">Рецепт</h3>
              <Tag tone="good">обязательный</Tag>
            </div>
            <div className="field-row">
              <Field label="Минут на готовку" inputMode="numeric" value={minutes} onChange={setMinutes} />
            </div>
            <label className="library__check">
              <input type="checkbox" checked={budget} onChange={(e) => setBudget(e.target.checked)} />
              <span>Бюджетное — без дорогих продуктов</span>
            </label>

            <div>
              <span className="field__label">Состав на всё блюдо (граммы до готовки)</span>
              <div className="dish__edit-items">
                {items.map((it, k) => (
                  <SwipeRow key={k} contentClassName="dish__edit-row" label="Убрать продукт" actionText="Убрать"
                    onDelete={() => setItems((list) => list.filter((_, i) => i !== k))}>
                    <FoodInput names={names} value={it.food} onChange={(value) => setItem(k, 'food', value)} />
                    <input className="field__input" inputMode="decimal" placeholder="г" value={it.grams} onChange={(event) => setItem(k, 'grams', event.target.value)} />
                  </SwipeRow>
                ))}
              </div>
              <button type="button" className="button button--ghost" onClick={() => setItems((list) => [...list, { food: '', grams: '' }])}>Добавить продукт</button>
            </div>

            <div>
              <span className="field__label">Как готовить</span>
              <div className="dish-steps-edit">
                {steps.map((step, k) => (
                  <SwipeRow key={k} contentClassName="dish-step-edit" label="Убрать шаг" actionText="Убрать"
                    onDelete={() => setSteps((list) => list.filter((_, i) => i !== k))}>
                    <span className="dish-step-edit__number">{k + 1}</span>
                    <textarea className="field__input library__textarea" rows={2} value={step} onChange={(event) => setStep(k, event.target.value)} placeholder="Опишите действие" />
                  </SwipeRow>
                ))}
              </div>
              <button type="button" className="button button--ghost" onClick={() => setSteps((list) => [...list, ''])}>Добавить шаг</button>
            </div>
          </section>

          {failure && <Note tone="critical" icon={IconAlert}>{failure.message}</Note>}

          <div className="library__actions">
            <button className="button button--primary" disabled={busy || photoBusy} onClick={save}>{busy ? 'Сохраняем…' : 'Сохранить'}</button>
            <button className="button" disabled={busy} onClick={onCancel}>Отмена</button>
          </div>
          <p className="small muted" style={{ margin: 0 }}>Новое блюдо сохраняется черновиком — опубликуете, когда будет готово.</p>
        </div>
      </Panel>
    </>
  );
}

/**
 * Продукт из справочника с подсказками — списком прямо под полем, а не
 * встроенным списком браузера: его Safari на iPhone почти не показывает.
 */
function FoodInput({ names, value, onChange }) {
  const [open, setOpen] = useState(false);
  const q = value.trim().toLowerCase();
  const known = names.includes(value);
  const matches = q && !known ? names.filter((n) => n.toLowerCase().includes(q)).slice(0, 6) : [];
  return (
    <div className="dish__food">
      <input
        className="field__input"
        placeholder="Продукт из справочника"
        value={value}
        autoComplete="off"
        onChange={(e) => { onChange(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
      />
      {open && matches.length > 0 && (
        <div className="dish__food-list" role="listbox">
          {matches.map((n) => (
            <button type="button" role="option" aria-selected={false} key={n} onMouseDown={(e) => e.preventDefault()} onClick={() => { onChange(n); setOpen(false); }}>{n}</button>
          ))}
        </div>
      )}
      {q && !known && matches.length === 0 && <span className="small muted">нет в справочнике</span>}
    </div>
  );
}
