import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { apiMutate } from '../api.js';
import { useData } from '../useData.js';
import {
  Lead, Section, Panel, Loading, ErrorState, Empty, Tag, Note,
  formatMoney, formatNumber, formatDate, plural,
} from '../ui.jsx';
import { IconMoney, IconClose } from '../icons.jsx';
import { usePendingDelete } from '../pendingDelete.jsx';
import { onlineDaysLeft, onlineDay, addOnlineMonths } from '../online.js';

/**
 * Оплаты в карточке клиента.
 *
 * Единственный экран, который что-то МЕНЯЕТ, — отсюда весь его характер:
 *
 * — сумма показывается крупно до нажатия, чтобы ошибку заметили заранее,
 *   а не в кассе за месяц;
 * — кнопка блокируется на время операции: без этого второе нажатие
 *   провело бы второй платёж;
 * — отмена спрашивает подтверждение прямо в строке платежа. Не окном:
 *   окно закрывают не глядя, а здесь видно, какой именно платёж уходит;
 * — после операции данные перечитываются с сервера, а не правятся на
 *   месте. Показать то, что мы думаем, вместо того, что записалось, —
 *   способ однажды не заметить расхождения.
 */
/**
 * Баланс и цена — здесь, а не над всеми разделами карточки (FT-613).
 * Сюда переехали и особые случаи из прежней шапки: у участника сплита
 * деньги общие у пары и своя цена — за занятие без пары; за клиента может
 * платить другой человек; онлайн-ведение оплачивается месяцем.
 */
function BalanceLead({ client }) {
  if (client.splitOf) {
    const money = client.splitBalance;
    const left = client.splitTrainingsLeft;
    const free = client.splitFreeTrainingsLeft || 0;
    return (
      <Lead
        label="Баланс пары"
        value={formatMoney(money)}
        tone={money < 0 ? 'critical' : money > 0 ? 'good' : undefined}
        hint={'платит ' + client.splitPayerName
          + (left !== null && left !== undefined ? ' · осталось ' + left + ' ' + plural(left, 'тренировка', 'тренировки', 'тренировок') : '')
          + (free > 0 ? ' · бесплатно ' + free : '')}
        facts={[
          { label: 'Цена одному', value: formatMoney(client.price) },
          { label: 'В пакете', value: formatNumber(client.count) },
          ...(free > 0 ? [{ label: 'Бесплатно осталось', value: formatNumber(free) }] : []),
        ]}
      />
    );
  }

  if (client.online) return <OnlineLead client={client} />;

  const per = 'за тренировку';
  let hint;
  if (client.payer) hint = 'платит ' + client.payer;
  else if (client.price > 0 && client.balance > 0) {
    const ahead = Math.floor(client.balance / client.price);
    hint = `≈ ${ahead} ${plural(ahead, 'тренировка', 'тренировки', 'тренировок')} вперёд`;
  } else hint = client.balance < 0 ? 'клиент должен' : 'оплат нет';

  return (
    <Lead
      label="Баланс клиента"
      value={formatMoney(client.balance)}
      tone={client.balance < 0 ? 'critical' : client.balance > 0 ? 'good' : undefined}
      hint={hint}
      facts={[
        { label: 'Цена ' + per, value: formatMoney(client.price) },
        { label: 'В пакете', value: formatNumber(client.count) },
        ...((client.freeCount || 0) > 0 ? [{ label: 'Бесплатно осталось', value: formatNumber(client.freeCount) }] : []),
      ]}
    />
  );
}

export function Payments({ client }) {
  const [price, setPrice] = useState(String(client.price || ''));
  const [count, setCount] = useState(String(client.count || ''));
  const [selectedTrainingIds, setSelectedTrainingIds] = useState([]);
  useEffect(() => { setSelectedTrainingIds([]); }, [client.row]);
  const [packageKind, setPackageKind] = useState('paid');
  const [freeCount, setFreeCount] = useState('4');
  const [confirmFree, setConfirmFree] = useState(false);
  const [freeRemaining, setFreeRemaining] = useState(
    client.splitOf ? Number(client.splitFreeTrainingsLeft) || 0 : Number(client.freeCount) || 0,
  );

  const [busy, setBusy] = useState(false);
  // Ошибка — у того, что её вызвало: 'pay', 'online' или номер платежа.
  // Раньше и ошибка, и «Платёж отменён» вставали между формой и историей,
  // далеко от нажатой кнопки (аудит 24.10.2026)
  const [error, setError] = useState(null); // { at, error }
  const [done, setDone] = useState(null);
  const failed = (at) => (error && error.at === at ? error.error : null);

  // Итог операции — плашкой над нижним меню, где её видно с любого места
  // экрана; сама уходит через несколько секунд
  useEffect(() => {
    if (!done) return undefined;
    const t = setTimeout(() => setDone(null), 6000);
    return () => clearTimeout(t);
  }, [done]);

  const history = useData('payment.list', { clientRow: client.row }, [client.row]);

  const amount = Math.round((parseFloat(price) || 0) * (parseInt(count, 10) || 0));
  const billingRow = client.splitOf || client.row;
  const freshBilling = history.data?.billingClientRow === billingRow;
  const pastTrainings = freshBilling ? (history.data.pastTrainingCandidates || []) : [];
  const selectedIds = selectedTrainingIds.filter((id) => pastTrainings.some((t) => t.id === id));
  const chargedAmount = selectedIds.length * Math.round(parseFloat(price) || 0);
  const balanceAfter = Number(history.data?.billingBalance ?? client.balance ?? 0) + amount - chargedAmount;
  const priceValue = Math.round(parseFloat(price) || 0);
  const canPay = amount > 0 && !busy && freshBilling && !history.loading && !history.stale && !history.error;
  const freeAmount = parseInt(freeCount, 10) || 0;
  const canGive = freeAmount > 0 && freeAmount <= 200 && !busy;

  const pay = async () => {
    setBusy(true);
    setError(null);
    setDone(null);

    try {
      const res = await apiMutate('payment.create', {
        clientRow: client.row,
        price: parseFloat(price),
        count: parseInt(count, 10),
        trainingEventIds: selectedIds,
        chargeLastTraining: false,
      });

      setSelectedTrainingIds([]);
      setDone({ kind: 'paid', amount: res.amount, id: res.paymentId });
      history.reload();
    } catch (err) {
      setError({ at: 'pay', error: err });
    } finally {
      setBusy(false);
    }
  };

  const give = async () => {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const res = await apiMutate('payment.free.create', {
        clientRow: client.row,
        count: freeAmount,
      });
      setConfirmFree(false);
      setFreeRemaining((left) => left + res.count);
      setDone({ kind: 'free', count: res.count, id: res.packageId });
      history.reload();
    } catch (err) {
      setError({ at: 'free', error: err });
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (payment) => {
    setBusy(true);
    setError(null);
    setDone(null);

    try {
      const free = payment.kind === 'free';
      const res = await apiMutate(free ? 'payment.free.cancel' : 'payment.cancel',
        free ? { packageId: payment.packageId } : { paymentId: payment.id });
      if (free) setFreeRemaining((left) => Math.max(0, left - res.count));
      setDone(free
        ? { kind: 'free-cancelled', count: res.count, id: res.packageId }
        : { kind: 'cancelled', amount: res.amount, id: payment.id });
      history.reload();
    } catch (err) {
      setError({ at: payment.id, error: err });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <BalanceLead client={{
        ...client,
        freeCount: freeRemaining,
        splitFreeTrainingsLeft: client.splitOf ? freeRemaining : client.splitFreeTrainingsLeft,
      }} />

      {client.online && (
        <OnlinePay
          client={client}
          busy={busy}
          error={failed('online')}
          onStart={() => { setBusy(true); setError(null); setDone(null); }}
          onEnd={(res, err) => {
            setBusy(false);
            if (err) setError({ at: 'online', error: err });
            if (res) { setDone({ kind: 'paid', amount: res.amount, id: res.paymentId, until: res.until }); history.reload(); }
          }}
        />
      )}

      {/* ---------- проведение оплаты ---------- */}
      {!client.online && (
      <Section title="Добавить пакет" note="оплата денег или выдача занятий бесплатно">
        <Panel pad>
          <div className="chips pay-kind" role="group" aria-label="Тип пакета">
            <button type="button" className={'chip' + (packageKind === 'paid' ? ' chip--active' : '')}
              disabled={busy} onClick={() => { setPackageKind('paid'); setConfirmFree(false); }}>Платный</button>
            <button type="button" className={'chip' + (packageKind === 'free' ? ' chip--active' : '')}
              disabled={busy} onClick={() => { setPackageKind('free'); setError(null); }}>Бесплатный</button>
          </div>

          {packageKind === 'paid' && <div className="pay-inputs">
            <label className="pay-field">
              <span className="pay-field__label">Цена за тренировку</span>
              <input
                className="pay-field__input"
                type="number"
                inputMode="numeric"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                disabled={busy}
              />
            </label>

            <span className="pay-times">×</span>

            <label className="pay-field pay-field--narrow">
              <span className="pay-field__label">Тренировок</span>
              <input
                className="pay-field__input"
                type="number"
                inputMode="numeric"
                value={count}
                onChange={(e) => setCount(e.target.value)}
                disabled={busy}
              />
            </label>
          </div>}

          {packageKind === 'free' && (
            <label className="pay-field">
              <span className="pay-field__label">Тренировок бесплатно</span>
              <input
                className="pay-field__input"
                type="number"
                min="1"
                max="200"
                inputMode="numeric"
                value={freeCount}
                onChange={(e) => setFreeCount(e.target.value)}
                disabled={busy}
              />
            </label>
          )}

          {packageKind === 'paid' && (
            <fieldset className="pay-past" disabled={busy}>
              <legend>Какие прошлые занятия оплатить?</legend>
              <p className="small muted">Отметьте только платные. Неотмеченные сохранят стоимость 0 ₽.</p>
              {history.loading && <p className="small" role="status">Загружаем занятия…</p>}
              {(history.error || history.stale || (!history.loading && !freshBilling)) && (
                <div className="pay-note"><Note tone={history.error ? 'critical' : 'info'}>Данные оплаты обновляются. Если загрузка задержалась, повторите её перед записью.</Note>
                  <button type="button" className="button button--ghost" onClick={() => history.reload()}>Повторить загрузку</button>
                </div>
              )}
              {pastTrainings.map((training) => (
                <label className="pay-past__row" key={training.id}>
                  <input className="pay-past__check" type="checkbox"
                    checked={selectedIds.includes(training.id)}
                    onChange={(e) => setSelectedTrainingIds((ids) => e.target.checked
                      ? [...ids.filter((id) => id !== training.id), training.id]
                      : ids.filter((id) => id !== training.id))} />
                  <span className="pay-past__text"><strong>{training.title || 'Тренировка'}</strong>
                    <span className="small muted">{formatDate(training.date)} · {priceValue > 0 ? formatMoney(priceValue) : 'Укажите цену'}</span>
                  </span>
                </label>
              ))}
              {freshBilling && !history.loading && !history.stale && !pastTrainings.length && (
                <p className="small muted">Прошлых занятий с нулевой стоимостью нет.</p>
              )}
              {freshBilling && <div className="pay-past__summary" aria-live="polite">
                <div><span>За выбранные занятия</span><strong>{formatMoney(chargedAmount)}</strong></div>
                <div><span>Останется на балансе</span><strong>{formatMoney(balanceAfter)}</strong></div>
                {priceValue > 0 && <div><span>Тренировок по этой цене</span><strong>{Math.floor(balanceAfter / priceValue)}</strong></div>}
              </div>}
            </fieldset>
          )}

          {/* Сумма крупно и до нажатия: ошибку в цене замечают здесь,
              а не через месяц при сверке кассы */}
          <div className="pay-total">
            <span className="pay-total__label">{packageKind === 'free' ? 'В кассу' : 'К оплате'}</span>
            <span className="pay-total__value">{packageKind === 'free' ? '0 ₽' : amount > 0 ? formatMoney(amount) : '—'}</span>
          </div>

          {!confirmFree && (
            <button
              className="button button--primary button--block"
              onClick={packageKind === 'free' ? () => setConfirmFree(true) : pay}
              disabled={packageKind === 'free' ? !canGive : !canPay}
            >
              {busy ? 'Проводим…' : packageKind === 'free' ? 'Выдать бесплатно' : 'Провести оплату'}
            </button>
          )}
          {confirmFree && (
            <div className="pay-confirm pay-confirm--free">
              <div className="small">
                Выдать {freeAmount} {plural(freeAmount, 'занятие', 'занятия', 'занятий')} бесплатно?
                Касса, выручка и денежный баланс не изменятся.
              </div>
              <div className="pay-confirm__actions">
                <button type="button" className="button button--primary" onClick={give} disabled={!canGive}>Выдать</button>
                <button type="button" className="button button--ghost" onClick={() => setConfirmFree(false)} disabled={busy}>Вернуться</button>
              </div>
            </div>
          )}
          {failed(packageKind === 'free' ? 'free' : 'pay') && <div className="pay-note"><Note tone="critical">Не получилось: {failed(packageKind === 'free' ? 'free' : 'pay').message}</Note></div>}

          <p className="small muted" style={{ marginTop: 10, marginBottom: 0 }}>
            {packageKind === 'free'
              ? 'В истории останется бесплатный пакет с нулевой суммой.'
              : 'Изменится касса месяца, баланс клиента и журнал платежей.'}
          </p>
        </Panel>
      </Section>
      )}

      {/* ---------- результат ---------- */}
      {done && typeof document !== 'undefined' && createPortal(
        <div className="undo-bar" role="status">
          <span>
            {done.kind === 'paid'
              ? `Оплата ${formatMoney(done.amount)} проведена, №${done.id}`
                + (done.until ? ` · по ${onlineDay(done.until)}` : '')
              : done.kind === 'free'
                ? `Бесплатный пакет №${done.id} выдан: ${done.count} ${plural(done.count, 'занятие', 'занятия', 'занятий')}`
                : done.kind === 'free-cancelled'
                  ? `Начисление ${done.count} ${plural(done.count, 'занятия', 'занятия', 'занятий')} отменено`
                  : `Платёж №${done.id} отменён, ${formatMoney(done.amount)} возвращены`}
          </span>
          <button type="button" className="button button--ghost" onClick={() => setDone(null)}>Скрыть</button>
        </div>,
        document.body,
      )}

      {/* ---------- история ---------- */}
      <Section title="История пакетов и оплат">
        {history.loading && <Loading lead={false} rows={3} />}
        {history.error && <ErrorState error={history.error} onRetry={history.reload} />}

        {history.data && history.data.payments.length === 0 && (
          <Empty icon={IconMoney} title="Операций пока нет" text="Первая оплата или бесплатный пакет появятся здесь." />
        )}

        {history.data && history.data.payments.map((p) => (
          <PaymentRow key={p.id || p.date + p.amount} payment={p} busy={busy} onCancel={cancel} error={p.id ? failed(p.id) : null} />
        ))}
      </Section>
    </>
  );
}

/**
 * Строка платежа с отменой.
 *
 * Подтверждение раскрывается прямо здесь, а не в окне: окно закрывают не
 * глядя, а тут перед глазами остаётся сумма и дата того платежа, который
 * сейчас исчезнет.
 */
function PaymentRow({ payment, busy, onCancel, error = null }) {
  const [confirming, setConfirming] = useState(false);
  const free = payment.kind === 'free';

  return (
    <div className="item item--static">
      <div className="item__top">
        <span className="item__name">
          {free
            ? payment.count + ' ' + plural(payment.count, 'занятие', 'занятия', 'занятий') + ' бесплатно'
            : formatMoney(payment.amount)}
        </span>
        <span className="muted small nowrap">{formatDate(payment.date)}</span>
      </div>

      <div className="item__meta">
        {free && <span>Выдано тренером · осталось {payment.remaining}</span>}
        {payment.product && <span>Онлайн-ведение «{payment.product}»</span>}
        {payment.id && !free && <span>№{payment.id}</span>}
        {free && !payment.cancellable && <Tag>пакет уже начали использовать</Tag>}
        {!free && !payment.cancellable && <Tag>старая запись, без отмены</Tag>}
      </div>

      {payment.cancellable && !confirming && (
        <button
          className="button button--ghost"
          style={{ marginTop: 8, marginLeft: -8 }}
          onClick={() => setConfirming(true)}
          disabled={busy}
        >
          <IconClose size={15} />
          Отменить
        </button>
      )}

      {confirming && (
        <div className="pay-confirm">
          <div className="small">
            {free
              ? `Отменить начисление ${payment.remaining} ${plural(payment.remaining, 'занятия', 'занятия', 'занятий')}? Клиент больше не сможет их использовать.`
              : <>Отменить платёж на {formatMoney(payment.amount)}? {payment.product
                ? 'Срок ведения вернётся к прежнему, если его с тех пор не продлевали.'
                : 'Касса и баланс клиента вернутся к прежним значениям.'}</>}
          </div>
          {/* Отменённый платёж обратно не вернуть — только внести заново:
              красная кнопка и сразу за ней «Отмена», как везде (аудит 24.10.2026) */}
          <div className="pay-confirm__actions">
            <button
              className="button button--critical"
              onClick={() => { setConfirming(false); onCancel(payment); }}
              disabled={busy}
            >
              {busy ? 'Отменяем…' : 'Да, отменить'}
            </button>
            <button className="button button--ghost" onClick={() => setConfirming(false)} disabled={busy}>
              Отмена
            </button>
          </div>
        </div>
      )}
      {error && <div className="pay-note"><Note tone="critical">Не отменилось: {error.message}</Note></div>}
    </div>
  );
}

/* ==========================================================================
 * Онлайн-ведение (21.10.2026): клиент покупает не тренировки, а ведение на
 * месяц или несколько. Тренер выбирает свой продукт («3 месяца —
 * 15 000 ₽»), сумму можно поправить (скидка), срок продлевается на месяцы
 * продукта. В долг за тренировки оплата не идёт — поэтому вместо баланса
 * главная цифра — по какой день оплачено.
 * ========================================================================== */

function OnlineLead({ client }) {
  const left = onlineDaysLeft(client.onlineUntil);
  return (
    <Lead
      label="Онлайн-ведение"
      value={left === null ? 'Срок не указан' : left < 0 ? 'Срок истёк' : 'по ' + onlineDay(client.onlineUntil)}
      tone={left === null ? undefined : left < 0 ? 'critical' : left <= 3 ? undefined : 'good'}
      hint={left === null
        ? 'Проведите оплату продукта — срок поставится сам'
        : left < 0
          ? 'Закончилось ' + onlineDay(client.onlineUntil) + ' · напомните клиенту'
          : left === 0
            ? 'Сегодня последний оплаченный день'
            : 'Осталось ' + left + ' ' + plural(left, 'день', 'дня', 'дней')}
    />
  );
}

function OnlinePay({ client, busy, error = null, onStart, onEnd }) {
  const products = useData('online.products', {}, []);
  const list = (products.data && products.data.products) || [];
  const [picked, setPicked] = useState(null);
  const [amount, setAmount] = useState('');
  const product = list.find((p) => p.id === picked) || list[0] || null;
  const sum = amount !== '' ? Math.round(parseFloat(amount) || 0) : product ? product.price : 0;
  const until = product ? addOnlineMonths(client.onlineUntil, product.months) : null;

  const choose = (p) => { setPicked(p.id); setAmount(''); };

  const pay = async () => {
    if (!product) return;
    onStart();
    try {
      const res = await apiMutate('payment.create', {
        clientRow: client.row,
        productId: product.id,
        ...(sum !== product.price ? { amount: sum } : {}),
      });
      setAmount('');
      onEnd(res, null);
    } catch (err) {
      onEnd(null, err);
    }
  };

  return (
    <>
      <Section title="Продлить ведение" note="продукт продлевает срок на свои месяцы">
        <Panel pad>
          {products.loading && <Loading lead={false} rows={1} />}
          {products.error && <ErrorState error={products.error} onRetry={products.reload} />}
          {products.data && !list.length && (
            <p className="small muted" style={{ margin: 0 }}>
              Продуктов пока нет. Добавьте ниже, например «1 месяц — 6 000 ₽» и
              «3 месяца — 15 000 ₽».
            </p>
          )}
          {product && (
            <>
              <div className="chips chips--wrap" role="radiogroup" aria-label="Продукт">
                {list.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    role="radio"
                    aria-checked={p.id === product.id}
                    className={'chip' + (p.id === product.id ? ' chip--active' : '')}
                    disabled={busy}
                    onClick={() => choose(p)}
                  >
                    {p.name} · {formatMoney(p.price)}
                  </button>
                ))}
              </div>

              <label className="pay-field">
                <span className="pay-field__label">Сумма</span>
                <input
                  className="pay-field__input"
                  type="number"
                  inputMode="numeric"
                  value={amount !== '' ? amount : String(product.price)}
                  onChange={(e) => setAmount(e.target.value)}
                  disabled={busy}
                />
              </label>

              <div className="pay-total">
                <span className="pay-total__label">Оплачено будет по</span>
                <span className="pay-total__value">{onlineDay(until)}</span>
              </div>

              <button
                className="button button--primary button--block"
                onClick={pay}
                disabled={busy || !(sum > 0)}
              >
                {busy ? 'Проводим…' : 'Провести ' + (sum > 0 ? formatMoney(sum) : 'оплату')}
              </button>
              {error && <div className="pay-note"><Note tone="critical">Не провелось: {error.message}</Note></div>}

              <p className="small muted" style={{ marginTop: 10, marginBottom: 0 }}>
                Оплата попадёт в кассу и журнал платежей, в долг за тренировки не
                идёт. Клиент увидит новый срок в «Обзоре».
              </p>
            </>
          )}
        </Panel>
      </Section>

      <OnlineProducts products={list} reload={products.reload} />
    </>
  );
}

/** Продукты тренера: свои у каждого, общие для всех его онлайн-клиентов */
function OnlineProducts({ products, reload }) {
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', months: '1', price: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const months = parseInt(form.months, 10) || 0;
  // «Убрать» — сразу, с «Вернуть» внизу; на сервер — через несколько
  // секунд, если не вернули (pendingDelete.jsx, аудит 24.10.2026)
  const del = usePendingDelete((p) => apiMutate('online.product.archive', { id: p.id }), {
    onDone: () => reload(),
    onError: setError,
  });

  const start = (p) => {
    setEditing(p ? p.id : 'new');
    setForm(p ? { name: p.name, months: String(p.months), price: String(p.price) } : { name: '', months: '1', price: '' });
    setError(null);
  };

  const run = async (action, params) => {
    setBusy(true);
    setError(null);
    try {
      await apiMutate(action, params);
      setEditing(null);
      reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const save = (e) => {
    e.preventDefault();
    run('online.product.save', {
      ...(editing !== 'new' ? { id: editing } : {}),
      name: form.name.trim(),
      months,
      price: parseFloat(form.price),
    });
  };

  return (
    <Section title="Продукты ведения" note="общие для всех ваших онлайн-клиентов">
      {products.filter((p) => !del.hidden(p.id)).map((p) => (editing === p.id ? null : (
        <div className="item item--static" key={p.id}>
          <div className="item__top">
            <span className="item__name">{p.name}</span>
            <span className="nowrap">{formatMoney(p.price)}</span>
          </div>
          {p.name !== p.months + ' ' + plural(p.months, 'месяц', 'месяца', 'месяцев') && (
            <div className="item__meta">
              <span>{p.months} {plural(p.months, 'месяц', 'месяца', 'месяцев')}</span>
            </div>
          )}
          <div style={{ display: 'flex', gap: 4, marginTop: 6, marginLeft: -8 }}>
            <button className="button button--ghost" disabled={busy} onClick={() => start(p)}>Изменить</button>
            <button className="button button--ghost" disabled={busy} onClick={() => { setError(null); del.remove(p.id, p, 'Продукт убран'); }}>Убрать</button>
          </div>
        </div>
      )))}

      {editing !== null ? (
        <Panel pad>
          <form onSubmit={save}>
            <label className="pay-field">
              <span className="pay-field__label">Название, если нужно</span>
              <input
                className="pay-field__input"
                value={form.name}
                maxLength={60}
                placeholder={(months || 1) + ' ' + plural(months || 1, 'месяц', 'месяца', 'месяцев')}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                disabled={busy}
              />
            </label>
            <div className="pay-inputs" style={{ marginTop: 10 }}>
              <label className="pay-field pay-field--narrow">
                <span className="pay-field__label">Месяцев</span>
                <input
                  className="pay-field__input"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="24"
                  value={form.months}
                  onChange={(e) => setForm({ ...form, months: e.target.value })}
                  disabled={busy}
                />
              </label>
              <label className="pay-field">
                <span className="pay-field__label">Цена, ₽</span>
                <input
                  className="pay-field__input"
                  type="number"
                  inputMode="numeric"
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })}
                  disabled={busy}
                />
              </label>
            </div>
            {error && <div className="pay-note"><Note tone="critical">Не сохранилось: {error.message}</Note></div>}
            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              <button
                className="button button--primary"
                type="submit"
                disabled={busy || !(months >= 1 && months <= 24) || !(parseFloat(form.price) > 0)}
              >
                {busy ? 'Сохраняем…' : 'Сохранить'}
              </button>
              <button className="button button--ghost" type="button" disabled={busy} onClick={() => setEditing(null)}>Отмена</button>
            </div>
          </form>
        </Panel>
      ) : (
        <button className="button button--block" onClick={() => start(null)}>Добавить продукт</button>
      )}
      {editing === null && error && <div className="pay-note"><Note tone="critical">Не получилось: {error.message}</Note></div>}
      {del.bar}
    </Section>
  );
}
