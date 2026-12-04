import { foodTitle, foodUnit as unit, cap } from './FoodFields.jsx';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { apiStale, apiMutate } from '../api.js';
import { palmUnit } from './legacy-palm.js';
import { Section, Panel, Note, Loading, Sheet, Qty, BackButton, formatNumber } from '../ui.jsx';
import { IconPlus, IconGear, IconClose, IconCopy, IconTrash, IconChevron } from '../icons.jsx';
import { haptic } from '../telegram.js';
import { usePendingDelete } from '../pendingDelete.jsx';
import { useQuickRequest } from '../quick-actions.js';
import { localWrites, onWritesChange, queueWrite, isOffline, dropWrite } from '../offline-writes.js';
import { offlineAccount } from '../offline-account.js';
import { DIARY_MEALS, today, shiftDay, dayLabel, requestId, totalEntries, withPending, mealNow, mealFromRecipe, label, paramsOf, decimal } from './diary-model.js';
import { DIARY_LESSONS } from './diary-lessons.js';
import { useDiaryResource, useOperation, Field, ErrorNote, n, macroLine, amountLabel } from './diary-ui.jsx';
import { ProductFacts } from './ProductFacts.jsx';
import { QuickEntry } from './QuickEntry.jsx';
import { SavedShopProduct } from './SavedShopProduct.jsx';
import { ProductPicker } from './ProductPicker.jsx';
import { DescribeFood } from './DescribeFood.jsx';
import { PlatePhoto } from './PlatePhoto.jsx';
import { PlateScanner } from './PlateScanner.jsx';
import { AiConsentSheet, AiScannerSettings, DescriptionConsentSheet } from './AiConsent.jsx';
import { MealShares } from './MealShares.jsx';
import { Recipes, recipeFilter } from './Recipes.jsx';
import { DateNav, DayHero, AddBar, MealCards, WaterGlasses, CoachBubble, MealPicker, PortionPreview } from './TodayParts.jsx';
import { weekOf, fullStreak, waterGoal, foodEmoji } from './today-model.js';
import { WeekScreen } from './WeekParts.jsx';
import { TipStories, TipBody } from './IdeasParts.jsx';
import { SnackIdeas } from './DiaryExtras.jsx';
import { CarbCycleField } from './CarbCycle.jsx';
import { carbTargetLine } from './carbs.js';
import { noteMeals, askReviewAt } from '../native-review.js';
import { useRights, gate } from '../rights.js';
import { PlusBadge, PlusTeaser, openPlusOffer } from '../plus.jsx';
// Части дневника разнесены по модулям 21.10.2026; прежние экспорты этого файла
// остаются доступными отсюда (scripts/test-diary.mjs, Ration.jsx)
export { useDiaryResource } from './diary-ui.jsx';
export { ProductFacts } from './ProductFacts.jsx';
export { QuickEntry } from './QuickEntry.jsx';
export { recipeFilter } from './Recipes.jsx';
import './diary.css';
import './survey.css';

// onRemove — удаление отдаётся родителю: он закрывает окно и показывает
// «Удалено · Вернуть», на сервер уходит через паузу (pendingDelete.jsx).
// Без onRemove (старые вызовы) — сразу на сервер, как раньше.
export function DiaryEntryForm(props) {
  const { product, entry, amount: initialAmount, onClose } = props;
  // Старые порции ладонью остаются видимыми, но не редактируются.
  if ((entry?.product || product)?.kind === 'palm') return <Sheet title="Запись из истории" onClose={onClose}><p>{entry?.product?.name || product?.name}</p><p>{amountLabel(entry || { product, amount: initialAmount || 1 })}</p><p className="small muted">Эта запись доступна только для чтения.</p></Sheet>;
  return <EditableDiaryEntryForm {...props} />;
}

function EditableDiaryEntryForm({ product, entry, day = today(), meal = 'snack', amount: initialAmount, onClose, onSaved, onRemove }) {
  const p = entry?.product || product;
  const initial = useRef({ amount: String(entry?.amount || initialAmount || (p.unit === 'portion' ? 1 : 100)), meal: entry?.meal || meal, day: entry?.day || day });
  const [amount, setAmount] = useState(initial.current.amount);
  const [selectedMeal, setMeal] = useState(initial.current.meal), [date, setDate] = useState(initial.current.day);
  const [editWhen, setEditWhen] = useState(false);
  const [error, setError] = useState(null), [amountError, setAmountError] = useState(''), [busy, setBusy] = useState(false);
  const token = useRef({ signature: '', id: '' });
  const operation = useOperation();
  const preview = totalEntries([{ product: p, amount: Number.isFinite(decimal(amount)) ? decimal(amount) : 0 }]);
  const dirty = amount !== initial.current.amount || selectedMeal !== initial.current.meal || date !== initial.current.day;
  const palm = p.kind === 'palm';
  const submit = async e => {
    e.preventDefault(); const qty = decimal(amount);
    // Порция рукой — как на сервере: от 0,5 до 10 шагом 0,5 (diary-approx.js); общая форма не должна обещать 0,01–30
    if (palm ? (!Number.isFinite(qty) || qty < 0.5 || qty > 10 || Math.round(qty * 2) !== qty * 2) : (!Number.isFinite(qty) || qty <= 0 || qty > (p.unit === 'portion' ? 30 : 5000))) { setAmountError('Проверьте количество: ' + (palm ? 'от 0,5 до 10 порций, шагом 0,5.' : p.unit === 'portion' ? 'от 0,01 до 30 порций.' : 'от 0,01 до 5000 ' + unit(p) + '.')); return; }
    const payload = { day: date, meal: selectedMeal, amount: qty, ...(entry ? { id: entry.id, revision: entry.revision } : { product: { kind: p.kind, id: p.id }, preview: p }) };
    const signature = JSON.stringify(payload);
    if (token.current.signature !== signature) token.current = { signature, id: requestId() };
    const params = { ...payload, requestId: token.current.id };
    setBusy(true); setError(null); setAmountError('');
    try { await apiMutate('diary.entry.save', params); haptic('success'); onSaved(); }
    catch (err) {
      if (!entry && isOffline(err)) {
        try { await queueWrite('diaryEntry', params); haptic('success'); onSaved('Сохранено на телефоне. Отправим при появлении связи.', 'info'); }
        catch (storageError) { setError(storageError); }
      } else setError(err);
    } finally { setBusy(false); }
  };
  const remove = async () => {
    if (onRemove) { onRemove(entry); return; }
    setBusy(true); setError(null);
    try { await operation('diary.entry.remove', { id: entry.id, revision: entry.revision }); onSaved(); } catch (e) { setError(e); } finally { setBusy(false); }
  };
  const amountField = palm ? 'Порций рукой, ' + palmUnit(p.id, 5) : p.unit === 'portion' ? 'Количество порций' : 'Количество, ' + unit(p);
  // Быстрые порции: стакан и банка у напитков, навески у еды, у «ладони» — те же, что в листе
  const quick = palm ? [.5, 1, 1.5, 2] : p.unit === 'portion' ? [.5, 1, 1.5] : p.unit === 'ml' ? [200, 250, 330] : [100, 150, 200];
  // Шаг −/+ (этап 2 макета): ладонь и порции — по 0,5, миллилитры и граммы — по 50
  const step = palm || p.unit === 'portion' ? .5 : 50;
  const bump = d => { const v = decimal(amount); const next = Math.max(step, Math.round(((Number.isFinite(v) ? v : 0) + d) / step) * step); haptic(); setAmount(String(next).replace('.', ',')); setAmountError(''); };
  return <Sheet title={entry ? 'Изменить запись' : 'Записать съеденное'} dirty={dirty} locked={busy} focus="#diary-amount" onClose={onClose}><form className="diary-form" onSubmit={submit}><div className="nt-food-head"><span aria-hidden="true">{foodEmoji(foodTitle(p))}</span><div><h3>{foodTitle(p)}</h3><ProductFacts p={p} /></div></div><div className="nt-stepper"><button type="button" aria-label="Меньше" onClick={() => bump(-step)}>−</button><Field id="diary-amount" label={amountField} inputMode="decimal" value={amount} onChange={v => { setAmount(v); setAmountError(''); }} onFocus={e => e.target.select()} error={amountError} required /><button type="button" aria-label="Больше" onClick={() => bump(step)}>+</button></div><div className="diary-inline-actions" style={{ justifyContent: 'center' }}>{quick.map(q => <button className={'chip' + (String(q) === String(decimal(amount)) ? ' chip--active' : '')} key={q} type="button" onClick={() => { setAmount(String(q)); setAmountError(''); }}>{formatNumber(q)} {unit(p)}</button>)}</div><PortionPreview totals={preview} /><MealPicker meals={DIARY_MEALS} value={selectedMeal} onChange={setMeal} />{editWhen ? <Field label="Дата" type="date" value={date} onChange={setDate} required min="2000-01-01" max="2099-12-31" /> : <button type="button" className="nt-when" aria-expanded="false" onClick={() => setEditWhen(true)}>📅 {dayLabel(date)} · другой день</button>}<ErrorNote error={error} /><div className="diary-form-footer"><button className="button button--primary" disabled={busy} type="submit">{busy ? 'Сохраняю…' : 'Записать в дневник'}</button></div>{entry && <div className="diary-form-remove"><button type="button" className="button button--ghost" disabled={busy} onClick={remove}><IconTrash size={16} /> Удалить запись</button></div>}</form></Sheet>;
}

const recipeSignature = (name, output, ingredients) => JSON.stringify([name, output, ingredients.map(i => [i.product.kind, i.product.id, String(i.amount)])]);
// Ингредиент выбирается листом поверх рецепта: название и уже набранные
// строки никуда не деваются.
function RecipeEditor({ recipe, onClose, onSaved }) {
  const [name, setName] = useState(recipe?.name || ''), [output, setOutput] = useState(String(recipe?.outputGrams || '')), [ingredients, setIngredients] = useState(() => (recipe?.ingredients || []).map(i => ({ ...i, key: requestId() }))), [picker, setPicker] = useState(false), [error, setError] = useState(null), [busy, setBusy] = useState(false);
  const initial = useRef(recipeSignature(name, output, ingredients));
  const op = useOperation();
  const submit = async e => {
    e.preventDefault(); setBusy(true); setError(null);
    try { await op('diary.recipe.save', { ...(recipe ? { id: recipe.id, revision: recipe.revision } : {}), name, outputGrams: output, ingredients: ingredients.map(i => ({ product: { kind: i.product.kind, id: i.product.id }, amount: i.amount })) }); haptic('success'); onSaved(); }
    catch (e) { setError(e); } finally { setBusy(false); }
  };
  return <Sheet title="Свой рецепт" dirty={recipeSignature(name, output, ingredients) !== initial.current} onClose={onClose}><form className="diary-form" onSubmit={submit}><Field label="Название блюда" value={name} onChange={setName} required maxLength={100} /><h3>Ингредиенты</h3>{ingredients.map(i => <div className="diary-ingredient" key={i.key}><span>{i.product.name}</span><input className="field__input" aria-label={(i.product.unit === 'ml' ? 'Миллилитры: ' : 'Граммы: ') + i.product.name} inputMode="decimal" value={i.amount} onChange={e => setIngredients(list => list.map(row => row.key === i.key ? { ...row, amount: e.target.value } : row))} /><button className="icon-button" type="button" aria-label={'Убрать: ' + i.product.name} onClick={() => setIngredients(list => list.filter(row => row.key !== i.key))}><IconClose size={17} /></button></div>)}<button className="button" type="button" onClick={() => setPicker(true)}><IconPlus size={16} /> Добавить ингредиент</button><Field label="Вес всего готового блюда, г" inputMode="decimal" value={output} onChange={setOutput} required /><p className="small muted">Взвесьте блюдо без посуды после приготовления. По этому выходу рассчитаются КБЖУ съеденной порции.</p><ErrorNote error={error} /><button className="button button--primary button--block" disabled={busy || !ingredients.length}>Сохранить в мои блюда</button></form>{picker && <ProductPicker ingredientsOnly onClose={() => setPicker(false)} onPick={(p, amount = 100) => { setIngredients(items => [...items, { product: p, amount: String(amount), key: requestId() }]); setPicker(false); }} />}</Sheet>;
}

function CopyDialog({ day, onClose, onSaved }) {
  const [from, setFrom] = useState(shiftDay(day, -1)), [fromMeal, setFromMeal] = useState(''), [toMeal, setToMeal] = useState(''), [error, setError] = useState(null), [busy, setBusy] = useState(false);
  const op = useOperation();
  const select = (text, value, change) => <label className="field"><span className="field__label">{text}</span><select className="field__input" value={value} onChange={e => change(e.target.value)}><option value="">Все приёмы</option>{DIARY_MEALS.map(m => <option value={m.id} key={m.id}>{m.label}</option>)}</select></label>;
  const submit = async e => { e.preventDefault(); setBusy(true); setError(null); try { await op('diary.copy', { day, fromDay: from, fromMeal, toMeal }); haptic('success'); onSaved('Записи скопированы. Проверьте порции.'); } catch (e) { setError(e); } finally { setBusy(false); } };
  return <Sheet title="Повторить еду" dirty={from !== shiftDay(day, -1) || !!fromMeal || !!toMeal} onClose={onClose}><form className="diary-form" onSubmit={submit}><Field label="Из какого дня" type="date" value={from} onChange={setFrom} required />{select('Что скопировать', fromMeal, setFromMeal)}{select('Куда добавить', toMeal, setToMeal)}<p className="small muted">Записи добавятся к дню «{dayLabel(day)}». Уже внесённая еда останется. Вода не копируется.</p><ErrorNote error={error} /><button className="button button--primary button--block" disabled={busy}>Скопировать записи</button></form></Sheet>;
}

// carbDay — с сервера: базовая цель (targets) и процент углеводов по дням (FT-709)
function GoalEditor({ clientRow, targets, carbDay, onClose, onSaved }) {
  const [values, setValues] = useState({ kcal: targets.kcal, protein: targets.protein, fat: targets.fat, carbs: targets.carbs }), [from, setFrom] = useState(today()), [error, setError] = useState(null), [busy, setBusy] = useState(false);
  const [cycle, setCycle] = useState(carbDay?.percent || 0);
  const initial = useRef(JSON.stringify([values, from, cycle]));
  const op = useOperation();
  const submit = async e => { e.preventDefault(); setBusy(true); setError(null); try { await op('diary.target.save', { clientRow, fromDay: from, targets: values, carbCycle: cycle }); haptic('success'); onSaved(); } catch (e) { setError(e); } finally { setBusy(false); } };
  return <Sheet title="Норма и углеводный цикл" dirty={JSON.stringify([values, from, cycle]) !== initial.current} onClose={onClose}><form className="diary-form" onSubmit={submit}><Field label="Действует с" type="date" min={today()} value={from} onChange={setFrom} required /><div className="diary-goal-grid">{[['kcal', 'Калории'], ['protein', 'Белки, г'], ['fat', 'Жиры, г'], ['carbs', 'Углеводы, г']].map(([k, text]) => <Field key={k} label={text} inputMode="decimal" value={values[k] ?? ''} onChange={v => setValues(old => ({ ...old, [k]: v }))} required />)}</div><CarbCycleField value={cycle} onChange={setCycle} targets={values} /><p className="small muted">Новая цель действует с выбранной даты. Сохранённое прошлое не пересчитывается.</p><ErrorNote error={error} /><button className="button button--primary button--block" disabled={busy}>Сохранить цель</button></form></Sheet>;
}

function Week({ clientRow, day, waterGoalMl, onOpenDay, onPickDate }) {
  const resource = useDiaryResource('diary.week', { ...paramsOf(clientRow), day });
  if (resource.loading && !resource.data) return <Loading lead={false} rows={2} />;
  if (!resource.data) return <ErrorNote error={resource.error} />;
  return <WeekScreen data={resource.data} day={day} waterGoalMl={waterGoalMl} onOpenDay={onOpenDay} onPickDate={onPickDate} />;
}

// Настройки питания открываются отдельно от трёх вкладок.
const NAV = [{ value: 'diary', label: 'Дневник' }, { value: 'recipes', label: 'Меню' }, { value: 'week', label: 'Итоги' }];

// «0 л», «0,25 л», «1,5 л» — без хвоста нулей «0,00»
const liters = ml => formatNumber(Math.round(ml / 10) / 100, Number.isInteger(ml / 1000) ? 0 : Number.isInteger(ml / 100) ? 1 : 2);

// Строка ⚙︎ со значком (этап 5 макета): имя кнопки — подпись, значок не читается
function MenuRow({ icon, tint, label, sub, onClick }) {
  return <button type="button" className="diary-more nt-mi" aria-label={typeof label === 'string' ? label : undefined} onClick={onClick}><span className="nt-mi__ic" style={{ '--ic': tint }} aria-hidden="true">{icon}</span><span className="nt-mi__tx"><strong>{label}</strong><small>{sub}</small></span><span className="nt-mi__ch" aria-hidden="true">›</span></button>;
}
export default function NutritionDiary({ goalLabel, clientRow, readOnly = false, self = false, preview = false, weightKg, targets: fallbackTargets, onPlan, activeTab, onTabChange, notice, dayNote }) {
  const [menuSettingsOpen, setMenuSettingsOpen] = useState(false);
  const [day, setDay] = useState(today), [localTab, setLocalTab] = useState('diary'), [modal, setModal] = useState(null), [message, setMessage] = useState(null), [error, setError] = useState(null), [busy, setBusy] = useState(false), [writes, setWrites] = useState({ scope: '', rows: [] }), [comment, setComment] = useState('');
  // Тариф (FT-767): базовый дневник открыт всем; «Неделя», рецепты, фото,
  // «Ладонь» и норма по приёмам — в «Плюсе». На сайте и Android закрытое
  // видно с отметкой, на iPhone его нет совсем (rights.gate)
  const rights = useRights(), plusOf = key => gate(key, rights);
  const weekGate = plusOf('diaryWeek'), recipesGate = plusOf('recipes'), photoGate = plusOf('foodPhoto'), sharesGate = 'open';
  const nav = NAV.filter(t => !(t.value === 'week' && weekGate === 'hidden') && !(t.value === 'recipes' && recipesGate === 'hidden'));
  const tab = (t => (t === 'week' && weekGate === 'hidden') || (t === 'recipes' && recipesGate === 'hidden') ? 'diary' : t)(activeTab ?? localTab);
  // Успех — зелёной плашкой; «сохранено на телефоне» — обычной, это ещё не итог.
  const say = (text, tone = 'good') => setMessage(text ? { text, tone } : null);
  const chooseTab = next => { setMenuSettingsOpen(false); setModal(null); setLocalTab(next); setMessage(null); setError(null); onTabChange?.(next); };
  const op = useOperation(), scope = offlineAccount(), canCoach = readOnly && !preview;
  const resource = useDiaryResource('diary.get', { ...paramsOf(clientRow), day });
  const previousDay = useDiaryResource(readOnly ? null : 'diary.get', { ...paramsOf(clientRow), day: shiftDay(day, -1) });
  const recipeResource = useDiaryResource('diary.catalog', { ...paramsOf(clientRow), scope: 'all', q: '' });
  // Неделя кружками (этап 1 макета): колечки дней — из diary.week; без «Плюса» — просто дни
  const weekRes = useDiaryResource(weekGate === 'open' ? 'diary.week' : null, { ...paramsOf(clientRow), day: weekOf(day)[6] });
  const [catalogVersion, setCatalogVersion] = useState(0);
  const fallback = { day, entries: [], totals: totalEntries([]), targets: fallbackTargets, complete: false, waterMl: 0, comment: '', revision: 0 };
  const data = useMemo(() => withPending(resource.data || fallback, readOnly || writes.scope !== scope ? [] : writes.rows), [resource.data, writes, day, readOnly, scope, fallbackTargets]);
  useEffect(() => { setMenuSettingsOpen(false); setModal(null); setError(null); setMessage(null); }, [clientRow, scope]);
  useEffect(() => { setComment(resource.data?.comment || ''); }, [resource.data?.comment, day, clientRow]);
  useEffect(() => {
    let alive = true;
    const load = () => { if (readOnly) return; localWrites(undefined, 'diaryEntry').then(rows => { if (alive) { setWrites({ scope, rows }); resource.reload(); } }); };
    load(); const unsubscribe = onWritesChange(load);
    return () => { alive = false; unsubscribe(); };
  }, [readOnly, scope]);
  const refresh = (msg, tone) => { setModal(null); say(typeof msg === 'string' ? msg : 'Порция записана', tone); resource.reload(); recipeResource.reload(); weekRes.reload(); setCatalogVersion(v => v + 1); };
  // Удаление записи — без вопроса «Точно?»: строка исчезает, внизу «Удалено ·
  // Вернуть», на сервер уходит через паузу. Местная (ещё не отправленная)
  // запись той же дорогой убирается из очереди.
  const del = usePendingDelete(e => e.pending ? dropWrite(undefined, 'diaryEntry', e.params) : op('diary.entry.remove', { id: e.id, revision: e.revision }), { onDone: () => { resource.reload(); weekRes.reload(); }, onError: setError });
  const removeEntry = entry => { setModal(null); setError(null); setMessage(null); del.remove(entry.id, entry, 'Запись удалена'); };
  // Ревизию дня сверяет только полнота; любая запись еды её поднимает, а дневник
  // перечитывается после записи не мгновенно. 409 сразу после своей же записи —
  // не чужое устройство: один раз перечитываем день и повторяем с свежей ревизией.
  const updateDay = async (patch, done = 'Сохранено.') => {
    setBusy(true); setError(null);
    const save = revision => op('diary.day.save', { ...paramsOf(clientRow), day, revision, ...patch });
    try {
      try { await save(data.revision); }
      catch (e) {
        if (e?.code !== 409 || !patch.complete) throw e;
        const fresh = await apiStale('diary.get', { ...paramsOf(clientRow), day }).promise;
        await save(fresh.revision);
      }
      resource.reload(); weekRes.reload(); say(done); return true;
    } catch (e) { setError(e); resource.reload(); return false; } finally { setBusy(false); }
  };
  const chooseDate = value => { if (value && /^20\d{2}-\d{2}-\d{2}$/.test(value)) { setDay(value); setModal(null); setMessage(null); setError(null); } };
  const shown = data.entries.filter(e => !del.hidden(e.id));
  const totals = shown.length === data.entries.length ? data.totals : totalEntries(shown);
  // Первый полный день для просьбы об оценке (FT-751): сколько приёмов пищи
  // сегодня записано в своём дневнике — счётчик на телефоне, не на сервере
  const ownDiary = !readOnly && !preview && !clientRow;
  const mealsToday = ownDiary && resource.data && day === today() && (data.day || day) === day ? new Set(shown.map(e => e.meal)).size : -1;
  // Записали ещё приём — день мог стать полным: окно, когда лист уже закрыт
  const mealsBefore = useRef(-1);
  useEffect(() => {
    if (mealsToday < 0) { mealsBefore.current = -1; return undefined; }
    noteMeals(day, mealsToday);
    const grew = mealsBefore.current >= 0 && mealsToday > mealsBefore.current;
    mealsBefore.current = mealsToday;
    if (!grew) return undefined;
    const t = setTimeout(() => { askReviewAt('meal').catch(() => {}); }, 900);
    return () => clearTimeout(t);
  }, [day, mealsToday]);
  const target = resource.data ? data.targets || {} : fallbackTargets || {}, remaining = Number(target.kcal || 0) - totals.kcal;
  const recipeRows = (recipeResource.data?.products || []).filter(p => ['dish', 'recipe'].includes(p.kind));
  const approxKcal = totalEntries(shown.filter(e => e.product.approx)).kcal;
  // Как человек считает еду (п. 8). Старый сервер настроек не знает — граммы, без вопроса
  const settings = resource.data?.settings || { mode: 'count', meals: null, chosen: true };
  const add = meal => { setError(null); setModal({ type: 'pick', meal }); };
  // Записать еду (FT-744): фото — главное действие, если доступно; приём — по
  // часам у сегодняшнего дня, у прошлого — перекус (сменить можно в листе)
  const photoOn = !readOnly && !!resource.data?.photo && photoGate === 'open', photoPlus = !readOnly && !!resource.data?.photo && photoGate === 'plus', addMeal = day === today() ? mealNow() : 'snack';
  // Сканер — после отдельного согласия (FT-752): без него сначала экран-разрешение.
  // Старый сервер поля не присылает и согласия не спрашивает — сразу сканер
  const photoAgreed = resource.data?.photoConsent !== false;
  const scan = (meal, back) => setModal({ type: photoAgreed ? 'scan' : 'aiConsent', meal, back });
  const snap = () => { setError(null); scan(addMeal); };
  // «Обед · 320 ккал», а с нормой на приём — «Обед · 320 из 630 ккал» (п. 10)
  const mealLine = id => { const eaten = totalEntries(shown.filter(e => e.meal === id)).kcal, norm = mealNorm(id); return label(id) + ' · ' + n(eaten) + (norm ? ' из ' + n(norm) : '') + ' ккал'; };
  const mealNorm = id => sharesGate === 'open' && settings.meals && target.kcal ? Number(target.kcal) * (settings.meals[id] || 0) / 100 : 0;
  // «+» посередине панели (п. 13): «Еда» — сразу выбор еды на приём по часам,
  // «Вода» — +250 мл одним касанием; пока день не загружен — ждём (false)
  // Дневник мог остаться на другом дне — «+» пишет в сегодня: сначала переключаем день, запрос придёт снова после загрузки
  const toToday = () => { if (day === today()) return true; setDay(today()); chooseTab('diary'); return false; };
  useQuickRequest('food', () => { if (!toToday() || !resource.data) return false; chooseTab('diary'); add(mealNow()); }, !readOnly);
  useQuickRequest('water', () => { if (!toToday() || !resource.data || busy) return false; chooseTab('diary'); haptic(); updateDay({ waterDelta: 250 }, 'Вода: +250 мл.'); }, !readOnly);
  const yesterdayEntries = id => (previousDay.data?.entries || []).filter(e => e.meal === id && e.product.kind !== 'palm');
  const repeatMeal = async id => {
    if (busy) return;
    const startedFrom = modal;
    setBusy(true); setError(null);
    try {
      await op('diary.copy', { day, fromDay: shiftDay(day, -1), fromMeal: id, toMeal: id, skipArchived: true });
      haptic('success'); setModal(current => current === startedFrom ? null : current);
      resource.reload(); weekRes.reload(); say('Приём за ' + dayLabel(day).toLowerCase() + ' повторён со вчера. Проверьте порции.');
    } catch (e) { setModal(current => current === startedFrom ? null : current); setError(e); }
    finally { setBusy(false); }
  };
  const describe = meal => setModal({ type: resource.data?.descriptionConsent ? 'describe' : 'descriptionConsent', meal });
  const openEntry = entry => { if (readOnly || entry.pending || entry.product.kind === 'palm') return; setModal({ type: 'entry', entry }); };
  const saveShopPortion = async (product, amount, operationId, when) => {
    const params = { day: when?.day || day, meal: when?.meal || modal?.meal, amount, product: { kind: product.kind, id: product.id }, preview: product, requestId: operationId };
    try { await apiMutate('diary.entry.save', params); refresh(); }
    catch (e) { if (!isOffline(e)) throw e; await queueWrite('diaryEntry', params); refresh('Сохранено на телефоне. Отправим при появлении связи.', 'info'); }
  };
  const modalView = () => {
    if (!modal) return null;
    if (modal.type === 'pick') return <ProductPicker day={day} onShopPick={saveShopPortion} key={catalogVersion} meal={modal.meal} mealLine={mealLine(modal.meal)} startScan={modal.scan} onDescribe={photoOn ? () => describe(modal.meal) : photoPlus ? () => openPlusOffer('foodPhoto') : undefined} onRepeat={() => repeatMeal(modal.meal)} repeatCount={yesterdayEntries(modal.meal).length} onClose={() => setModal(null)} onQuick={() => setModal({ type: 'quick', meal: modal.meal })} onPhoto={photoOn ? () => scan(modal.meal, true) : photoPlus ? () => openPlusOffer('foodPhoto') : undefined} photoPlus={photoPlus} onPick={(p, amount) => setModal({ type: 'entry', product: p, amount, meal: modal.meal })} />;
    if (modal.type === 'descriptionConsent') return <DescriptionConsentSheet version={resource.data?.descriptionConsentVersion} onClose={() => setModal({ type: 'pick', meal: modal.meal })} onAgreed={() => { resource.reload(); setModal({ type: 'describe', meal: modal.meal }); }} />;
    if (modal.type === 'describe') return <DescribeFood onClose={() => setModal({ type: 'pick', meal: modal.meal })} onResult={preset => setModal({ type: 'photo', meal: modal.meal, preset, back: true })} />;
    if (modal.type === 'aiConsent') return <AiConsentSheet version={resource.data?.photoConsentVersion} onAgreed={() => { resource.reload(); setModal({ ...modal, type: 'scan' }); }} onClose={() => setModal(modal.back ? { type: 'pick', meal: modal.meal } : null)} />;
    if (modal.type === 'aiSettings') return <AiScannerSettings consent={photoAgreed || !!resource.data?.descriptionConsent} onAllow={() => setModal({ type: 'aiConsent', meal: addMeal })} onRevoked={() => { resource.reload(); setModal(null); say('Сканер выключен, ответы сканера удалены.'); }} onClose={() => setModal(null)} />;
    // AI-сканер (FT-746): кадр снимается сам → тот же лист со списком блюд; нет камеры — лист со снимком
    if (modal.type === 'scan') return <PlateScanner onResult={preset => setModal({ ...modal, type: 'photo', preset })} onShot={file => setModal({ ...modal, type: 'photo', file })} onFallback={why => setModal({ ...modal, type: 'photo', denied: why === 'denied' })} onClose={() => setModal(modal.back ? { type: 'pick', meal: modal.meal } : null)} />;
    if (modal.type === 'photo') return <PlatePhoto day={modal.day || day} meal={modal.meal} file={modal.file} preset={modal.preset} denied={modal.denied} onRescan={modal.file || modal.preset ? () => setModal({ type: 'scan', meal: modal.meal, back: modal.back }) : undefined} onClose={() => setModal(modal.back ? { type: 'pick', meal: modal.meal } : null)} onSaved={refresh} />;
    if (modal.type === 'shares') return <MealShares meals={settings.meals} dayKcal={Number(target.kcal || 0)} onClose={() => setModal(null)} onSave={async meals => { await op('diary.settings.save', { ...paramsOf(clientRow), meals }); setModal(null); resource.reload(); say(meals ? 'Норма по приёмам сохранена.' : 'Доли по приёмам убраны.'); }} />;
    if (modal.type === 'snacks') return <SnackIdeas remaining={remaining} onClose={() => setModal(null)} onPick={(product, amount) => setModal({ type: 'entry', product, amount, meal: 'snack' })} />;
    if (modal.type === 'quick') return <QuickEntry day={modal.day || day} meal={modal.meal} onClose={() => setModal(null)} onSaved={refresh} />;
    if (modal.type === 'entry' && !modal.entry && modal.product?.sourceType === 'vkusvill') return <SavedShopProduct food={modal.product} amount={modal.amount} day={modal.day || day} meal={modal.meal} onClose={() => setModal(null)} onPick={saveShopPortion} />;
    if (modal.type === 'entry') return <DiaryEntryForm {...modal} day={modal.day || day} onClose={() => setModal(null)} onSaved={refresh} onRemove={removeEntry} />;
    if (modal.type === 'copy') return <CopyDialog day={day} onClose={() => setModal(null)} onSaved={refresh} />;
    if (modal.type === 'recipe') return <RecipeEditor recipe={modal.recipe} onClose={() => setModal(null)} onSaved={() => refresh('Рецепт сохранён.')} />;
    if (modal.type === 'goal') return <GoalEditor clientRow={clientRow} targets={data.carbDay?.base || target} carbDay={data.carbDay} onClose={() => setModal(null)} onSaved={() => refresh('Цель сохранена.')} />;
    if (modal.type === 'lesson') { const a = DIARY_LESSONS.find(a => a.id === modal.id); return <Sheet title={a.title} onClose={() => setModal(null)}><TipBody lesson={a} /></Sheet>; }
    return null;
  };
  // «Что съесть на остаток» — один вход вместо трёх (FT-744): «Что влезет»,
  // «Что приготовить на остаток» и чип «Из того, что есть» живут во вкладке
  // «Рецепты», здесь — только ссылка туда
  const nextLink = () => !readOnly && recipesGate !== 'hidden' && target.kcal > 0 && remaining >= 50 ? <button type="button" className="diary-next" onClick={() => chooseTab('recipes')}><span>Что съесть на <Qty value={n(remaining)} unit="ккал" /></span><IconChevron size={18} style={{ transform: 'rotate(-90deg)' }} /></button> : null;
  // ⚙︎ — 4 строки со значками (этап 5 макета nutrition-redesign-2026-11-20)
  const moreMenu = () => <Section><Panel><b className="nt-menu__title">Настройки питания</b>
    {onTabChange && <MenuRow icon="🎯" label="Анкета питания" sub="Расчёт нормы по анкете" onClick={() => chooseTab('settings')} />}
    {(!readOnly || canCoach) && <>
      <MenuRow icon="🎯" label="Норма и углеводный цикл" sub={target.kcal ? n(target.kcal) + ' ккал' : 'Норма калорий и БЖУ на день'} onClick={() => setModal({ type: 'goal' })} />
      <MenuRow icon="🍽️" label="Норма по приёмам" sub={settings.meals ? DIARY_MEALS.map(m => m.label + ' ' + settings.meals[m.id] + ' %').join(' · ') : 'Поделить норму дня по приёмам'} onClick={() => setModal({ type: 'shares' })} />
    </>}
    {!readOnly && photoOn && <MenuRow icon="📷" label="Сканер еды · AI" sub={'Фото: ' + (photoAgreed ? 'включено' : 'выключено') + ' · описание: ' + (resource.data?.descriptionConsent ? 'включено' : 'выключено')} onClick={() => setModal({ type: 'aiSettings' })} />}
  </Panel></Section>;
  const settingsOpen = tab === 'more' || tab === 'settings';
  const menuSettingsAvailable = tab === 'recipes' && recipesGate === 'open';
  return <div className="nutrition-diary" data-testid="nutrition-diary">
    <header className="nt-header">
      <h2>Питание</h2>
      <button type="button" className={'button nt-gear' + (settingsOpen || menuSettingsOpen ? ' is-on' : '')} aria-label={menuSettingsAvailable ? 'Настройки меню' : 'Настройки питания'} aria-pressed={settingsOpen || menuSettingsOpen} onClick={() => menuSettingsAvailable ? setMenuSettingsOpen(true) : chooseTab('more')}>
        <IconGear size={20} />
      </button>
    </header>
    <div className="nt-nutrition-tabs" role="tablist" aria-label="Питание" style={{ '--tab-count': nav.length, '--tab-index': Math.max(0, nav.findIndex(t => t.value === tab)) }}><span className="nt-nutrition-tabs__line" aria-hidden="true" hidden={!nav.some(t => t.value === tab)} />{nav.map(t => <button type="button" role="tab" key={t.value} aria-selected={tab === t.value} onClick={() => chooseTab(t.value)}>{t.label}</button>)}</div>
    <div className="nt-tab-content" key={tab}>{tab === 'diary' && <DateNav day={day} onPick={chooseDate} />}{message && <div role="status"><Note tone={message.tone}>{message.text}</Note></div>}<ErrorNote error={error} />{tab === 'diary' && !target.kcal && notice}{resource.error && <Note tone="warning">{resource.data ? 'Показаны сохранённые данные. ' : ''}{resource.error.message} <button type="button" className="button button--ghost" onClick={resource.reload}>Повторить загрузку</button></Note>}{tab === 'diary' && <>{resource.loading && !resource.data ? <Loading rows={2} /> : <><div className="nt-day-summary"><Panel pad><DayHero totals={totals} target={target} approxKcal={approxKcal}>{dayNote && dayNote(day)}{carbTargetLine(data.carbDay) && <span className="nt-chip">🏋️ {carbTargetLine(data.carbDay)}</span>}</DayHero>{canCoach && <button className="button" onClick={() => setModal({ type: 'goal' })}>Назначить цель</button>}</Panel></div>{!readOnly && <AddBar photo={photoOn} photoPlus={photoPlus} onPhoto={photoOn ? snap : () => openPlusOffer('foodPhoto')} onSearch={() => add(addMeal)} onBarcode={() => { setError(null); setModal({ type: 'pick', meal: addMeal, scan: 'barcode' }); }} />}{data.hasLegacy && <Note tone="info">Ранее добавленное «Своё» перенесено в перекусы. Эти записи могли быть неполными — проверьте день.</Note>}<MealCards meals={DIARY_MEALS} entries={shown} dayKcal={Number(target.kcal || 0)} shares={sharesGate === 'open' ? settings.meals : null} nowMeal={day === today() ? mealNow() : null} onRepeat={repeatMeal} canRepeat={id => yesterdayEntries(id).length > 0} busy={busy} readOnly={readOnly} onAdd={add} onOpen={e => e.pending ? removeEntry(e) : openEntry(e)} onCopy={() => setModal({ type: 'copy' })} /><WaterGlasses ml={data.waterMl} goal={waterGoal(weightKg)} readOnly={readOnly} busy={busy} onDelta={d => updateDay({ waterDelta: d }, '')} />{nextLink() && <Section>{nextLink()}</Section>}{!self && (canCoach ? <Section><Panel pad><h3 className="diary-card-title">Комментарий клиенту</h3><label className="field"><span className="field__label">Комментарий к выбранному дню</span><textarea className="field__input" value={comment} maxLength={1500} rows={3} onChange={e => setComment(e.target.value)} /></label><button className="button button--primary" disabled={busy} onClick={() => updateDay({ comment })}>Сохранить комментарий</button></Panel></Section> : <CoachBubble text={data.comment} />)}</>}</>}{tab === 'week' && (weekGate === 'open' ? <Week clientRow={clientRow} day={day} onPickDate={chooseDate} waterGoalMl={waterGoal(weightKg)} onOpenDay={d => { chooseDate(d); chooseTab('diary'); }} /> : <Section><PlusTeaser feature="diaryWeek">Калории по дням недели, среднее по дням с записями и вес рядом — видно, как питание сказывается на весе.</PlusTeaser></Section>)}
{tab === 'week' && <h3>Советы по питанию</h3>}{tab === 'week' && <TipStories lessons={DIARY_LESSONS} onOpen={id => setModal({ type: 'lesson', id })} />}{tab === 'recipes' && recipesGate === 'plus' && <Section><PlusTeaser feature="recipes">Блюда тренера под остаток калорий, свои рецепты, перекус, который влезет, и рацион из того, что есть дома.</PlusTeaser></Section>}{tab === 'recipes' && recipesGate === 'open' && <Recipes settingsOpen={menuSettingsOpen} onSettingsClose={() => setMenuSettingsOpen(false)} rows={recipeRows} canAsk={!readOnly && !self} loading={recipeResource.loading} error={recipeResource.error} remaining={day === today() && target.kcal ? remaining : 0} readOnly={readOnly} onEdit={p => setModal({ type: 'recipe', recipe: p })} onAdd={(p, meal, when) => setModal({ type: 'entry', product: p, meal: p.kind === 'dish' ? mealFromRecipe(p.meal) : meal || mealNow(), ...when })} onCreate={() => setModal({ type: 'recipe' })} targets={target} day={day} storageScope={scope + ':' + (clientRow || 'self')} onSnacks={!readOnly && target.kcal > 0 && remaining >= 50 ? () => setModal({ type: 'snacks' }) : undefined} carbDay={data.carbDay && { ...data.carbDay, today: day === today() }} />}{(tab === 'more' || tab === 'learn') && moreMenu()}{tab === 'settings' && <BackButton label="Ещё" onClick={() => chooseTab('more')} />}</div>{modalView()}{del.bar}</div>;
}
