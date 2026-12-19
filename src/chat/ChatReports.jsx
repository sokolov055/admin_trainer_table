import { IconDocument } from '../icons.jsx';
import { mediaRequest } from './chat-media.js';
import { Preview } from './ChatMedia.jsx';
import React, { useEffect, useRef, useState } from 'react';
import { apiOnce } from '../api.js';
import { Section, Panel, Empty, Loading, ErrorState, formatWhen } from '../ui.jsx';
import './chat.css';

const kinds = { round: 'Кружок', voice: 'Голосовое', video: 'Видео', photo: 'Фото', document: 'Документ' };

function Evidence({ report }) {
  const file = report.attachment;
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    const request = new AbortController();
    let object;
    mediaRequest('GET', file.id, { reportId: report.id }, { signal: request.signal })
      .then(blob => {
        if (!request.signal.aborted) {
          object = URL.createObjectURL(blob);
          setUrl(object);
        }
      })
      .catch(e => { if (!request.signal.aborted) setError(e.message); });
    return () => {
      request.abort();
      if (object) URL.revokeObjectURL(object);
    };
  }, [report.id, file.id]);
  if (error) return <p role="alert">{error} Скройте вложение и откройте снова.</p>;
  if (!url) return <p role="status">Загружаем…</p>;
  return file.kind === 'document' ? <a href={url} download={file.name}>Скачать документ</a>
    : <Preview file={file} url={url} />;
}

function Deadline({ at }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const minutes = Math.ceil((Date.parse(at) + 86400000 - now) / 60000);
  return <strong style={{ color: 'var(--critical)' }}>{minutes <= 0 ? 'Срок истёк' :
    'Осталось ' + (minutes >= 60 ? Math.floor(minutes / 60) + ' ч ' : '') + minutes % 60 + ' мин'}</strong>;
}

function Question({ action, attachment, cancel, confirm }) {
  const [days, setDays] = useState(0);
  const unblock = action === 'unblock';
  const dialog = useRef(null);
  useEffect(() => { dialog.current.showModal(); }, []);
  const view = action === 'view', remove = action === 'removed';
  return <dialog ref={dialog} className="report-question" aria-labelledby="report-title" onCancel={cancel}>
    <strong id="report-title">{unblock ? 'Снять запрет?' : view ? 'Открыть вложение?' : remove ? 'Удалить сообщение у обоих?' : 'Оставить сообщение?'}</strong>
    <p>{unblock ? 'Автор снова сможет отправить файл. Удалённое сообщение не восстановится.' : view ? 'Материал может быть неприятным. Обращение к файлу попадёт в журнал. Воспроизведение начнётся только по нажатию.'
      : (remove ? 'Сообщение станет недоступным для обоих участников.' : 'Сообщение останется в чате.') + ' Жалоба будет закрыта. Изменить решение здесь не получится.'}</p>
    {remove && attachment && <>
      <label className="report-ban"><input type="checkbox" checked={!!days} onChange={e => setDays(e.target.checked ? 7 : 0)}/>
        Запретить повторную отправку этого файла</label>
      {!!days && <>
        <label className="report-ban">Срок
          <select value={days} onChange={e => setDays(Number(e.target.value))}>
            <option value="1">1 день</option><option value="7">7 дней</option><option value="30">30 дней</option>
          </select>
        </label>
        <p>Только для этого автора в этом чате. Запрет действует на точные копии, даже из черновиков и под другим именем. Изменённый файл пройдёт.</p>
      </>}
    </>}
    <div className="chat-layer__actions">
      <button className="button button--ghost" onClick={cancel}>Отмена</button>
      <button className={remove ? 'button button--critical' : 'button button--primary'} onClick={() => confirm(days || undefined)}>{unblock ? 'Снять' : view ? 'Открыть' : remove ? 'Удалить' : 'Оставить'}</button>
    </div>
  </dialog>;
}

/**
 * «Управление → Тренеры и тарифы → Жалобы» (FT-808). Правило App Store 1.2:
 * на жалобу реагировать в течение 24 часов. Владелец видит только
 * сообщение, на которое пожаловались; каждый просмотр сервер пишет в журнал
 * (chat_report_views). После решения текст из жалобы стирается.
 */
export default function ChatReports() {
  const [state, setState] = useState({ loading: true, list: [], error: null });
  const [busy, setBusy] = useState(0);
  const [opened, setOpened] = useState(null);
  const [question, ask] = useState(null);
  const [failure, setFailure] = useState('');
  const load = () => apiOnce('chat.reports', {})
    .then((d) => setState({ loading: false, list: d.reports || [], error: null }))
    .catch((error) => setState({ loading: false, list: [], error }));
  useEffect(() => { load(); }, []);

  const handle = async (id, outcome, days) => {
    ask(null);
    setFailure('');
    if (outcome === 'view') return setOpened(id);
    setOpened(null);
    setBusy(id);
    try { await apiOnce('chat.report.handle', { id, outcome, days }); await load(); }
    catch (e) {
      console.error(e);
      setFailure('Не удалось подтвердить решение. Обновите список жалоб и повторите попытку.');
    } finally { setBusy(0); }
  };

  if (state.loading) return <Loading />;
  if (state.error) return <ErrorState error={state.error} onRetry={load} />;
  const open = state.list.filter((r) => !r.handledAt);
  const done = state.list.filter((r) => r.handledAt);
  return (
    <>
      {question && <Question action={question.action} attachment={question.attachment} cancel={() => ask(null)} confirm={days => handle(question.id, question.action, days)} />}
      <Section title="Жалобы на сообщения" note={`Открытые · ${open.length} · Цель ответа — 24 ч`}>
        {failure && <p role="alert">{failure}</p>}
        {!open.length && <Empty title="Новых жалоб нет" text="Жалоба придёт сюда, письмом и уведомлением." />}
        {open.map((r) => (
          <Panel pad key={r.id} className="chat-report">
            <div className="chat-report__row"><span>{r.reason}</span><Deadline at={r.at}/></div>
            <strong>{r.client || '—'}</strong>
            <p className="chat-report__who">{r.peers ? 'Тренер' : 'Клиент'} · Тренер {r.trainer || '—'}</p>
            <p className="chat-report__meta">{formatWhen(r.at)} · пожаловался {r.by}</p>
            {r.attachment && (opened === r.id ? <>
              <Evidence report={r}/>
              <div className="chat-report__row">{kinds[r.attachment.kind]}<button className="button button--ghost" onClick={() => setOpened(null)}>Скрыть</button></div>
            </> : <button className="chat-report__tile" disabled={!!busy} onClick={() => ask({id:r.id, action:'view'})}>
              <IconDocument size={24}/><span>Открыть вложение<small>{kinds[r.attachment.kind]} · {(r.attachment.size/1048576).toFixed(1)} МБ</small></span>
            </button>)}
            {(r.text || !r.attachment) && <blockquote className="chat-report__text">{r.text || 'Текст недоступен'}</blockquote>}
            <div className="chat-layer__actions">
              <button type="button" className="button button--critical" disabled={!!busy} onClick={() => ask({id:r.id, action:'removed', attachment:!!r.attachment})}>Удалить сообщение</button>
              <button type="button" className="button button--ghost" disabled={!!busy} onClick={() => ask({id:r.id, action:'kept'})}>Оставить</button>
            </div>
          </Panel>
        ))}
      </Section>
      {done.length > 0 && (
        <Section title="Рассмотренные">
          {done.map((r) => (
            <Panel pad key={r.id} className="chat-report chat-report--done">
              <p className="chat-report__meta">{formatWhen(r.at)} · {r.reason} · {r.outcome === 'removed' ? 'сообщение удалено' : 'оставлено'}</p>
              <p className="chat-report__who">{r.peers ? 'Тренер' : 'Клиент'}: {r.client || '—'} · тренер: {r.trainer || '—'}</p>
              {r.blockedUntil && Date.parse(r.blockedUntil) > Date.now() && <>
                <p>Повторная отправка запрещена до {new Date(r.blockedUntil).toLocaleString('ru-RU')}</p>
                <button className="button button--ghost" disabled={!!busy} onClick={() => ask({id:r.id, action:'unblock'})}>Снять запрет</button>
              </>}
            </Panel>
          ))}
        </Section>
      )}
    </>
  );
}
