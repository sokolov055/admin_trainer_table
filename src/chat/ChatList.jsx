import ChatConsent from './ChatConsent.jsx';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { apiOnce, apiWait } from '../api.js';
import { haptic } from '../telegram.js';
import { Chips, Search } from '../ui.jsx';
import { lazyPage, Deferred } from '../lazy.js';
import { listTime, previewOf, initials, filterChats, chatFilters, splitHit, loadDraft, chatId, chatTarget, chatKey, canAdoptChatAccount, adoptChatAccount } from './chat-model.js';
import { getToken } from '../session.js';
import { getInitData } from '../telegram.js';
import { Inbox, useChatInbox } from './chat-context.js';
import './chat.css';

export { useChatInbox };

const ChatThread = lazyPage(() => import('./ChatThread.jsx'));

/**
 * Список чатов и значок непрочитанных (FT-808, макет messenger-2026-11-20,
 * вкладка 1). У тренера — вкладка «Чаты»: клиенты, последнее сообщение,
 * время, ✓✓, счётчик (серый, если без звука), «печатает…», точка «в сети».
 * У клиента — «Написать тренеру» в меню «+» и карточка тренера на «Обзоре».
 *
 * Данные одни на всё приложение (ChatInbox): список + долгий запрос
 * chat.wait { scope: 'list' }, чтобы значок и список жили сами.
 */


function useInboxState(enabled) {
  const [state, setState] = useState({ enabled: false, chats: [], unread: 0, prefs: null, ready: false });
  const [open, setOpen] = useState(null);
  const sequence = useRef(0);
  const loader = useRef(() => {});
  useEffect(() => {
    if (!enabled) return undefined;
    let stop = false;
    const load = async () => {
      const request = ++sequence.current;
      try {
        const d = await apiOnce('chat.list', { includePeers: true });
        if (!stop && request === sequence.current) setState({ ...d, ready: true });
        return d.enabled;
      } catch (_) { return false; }
    };
    loader.current = load;
    (async () => {
      if (!(await load())) return;
      while (!stop) {
        try {
          const r = await apiWait('chat.wait', { scope: 'list' });
          if (stop) break;
          if (r && r.changed) await load();
        } catch (_) {
          if (stop) break;
          await new Promise((res) => setTimeout(res, 8000));
        }
      }
    })();
    // Вернулись в приложение — перечитать сразу
    const doc = typeof document !== 'undefined' ? document : null;
    const wake = () => { if (doc && doc.visibilityState === 'visible') load(); };
    if (doc) doc.addEventListener('visibilitychange', wake);
    return () => { stop = true; if (doc) doc.removeEventListener('visibilitychange', wake); };
  }, [enabled]);

  // Пуш «Новое сообщение» ведёт сюда: ?tab=chat (клиент), ?tab=chats&client=N (тренер)
  useEffect(() => {
    if (!enabled || !state.ready) return;
    if (typeof window === 'undefined' || !window.location) return;
    const q = new URLSearchParams(window.location.search);
    const tab = q.get('tab');
    if (tab !== 'chat' && tab !== 'chats') return;
    const row = Number(q.get('client')) || null;
    const c = q.has('peer') ? state.chats.find(x => x.peerId && x.peerId === Number(q.get('peer')))
      : row ? state.chats.find(x => x.clientRow === row)
        : state.chats.find(x => x.trainerName);
    if (c) setOpen({ ...chatTarget(c), name: c.name || c.trainerName });
    q.delete('tab'); q.delete('client'); q.delete('peer');
    const rest = q.toString();
    window.history.replaceState(window.history.state, '', window.location.pathname + (rest ? '?' + rest : '') + window.location.hash);
  }, [enabled, state.ready]); // eslint-disable-line react-hooks/exhaustive-deps

  const reload = useCallback(() => loader.current(), []);
  // Карточка в чате ведёт в раздел: приложение роли регистрирует переход
  const navigator = useRef(null);
  const setNavigator = useCallback((fn) => { navigator.current = fn; }, []);
  const navigate = useCallback((target) => {
    if (!navigator.current) return false;
    setOpen(null);
    navigator.current(target);
    return true;
  }, []);
  useEffect(() => {
    if (!state.note) return undefined;
    const t = setTimeout(() => setState((st) => ({ ...st, note: '' })), 3200);
    return () => clearTimeout(t);
  }, [state.note]);
  // Действие со строкой (закреп, архив, без звука, прочитано) — и перечитать список
  const act = useCallback(async (action, c, extra = {}) => {
    haptic();
    const target = chatTarget(c);
    try { await apiOnce(action, { ...target, ...extra }); } catch (e) { setState((st) => ({ ...st, note: e.message || 'Не получилось.' })); }
    reload();
  }, [reload]);
  const setPrefs = useCallback(async (change) => {
    const r = await apiOnce('chat.prefs', change);
    setState((st) => ({ ...st, prefs: r.prefs }));
    return r.prefs;
  }, []);
  // Карточка в чат не из переписки — «Отправить тренеру итог» после тренировки
  const sendCard = useCallback(async (kind, ref, localId) => {
    const r = await apiOnce('chat.card', { kind, ref, localId });
    reload();
    return r;
  }, [reload]);
  const choose = async (purpose, on) => {
    const {consent} = await apiOnce('chat.consent', { purpose, on, version: state.consent.revision });
    ++sequence.current;
    setState(old => {
      const chats = old.chats.filter(c => c.peerId ? consent.peers : consent.direct || c.trainerName);
      return {...old, consent, chats: chats.map(c => !consent.direct && c.trainerName ? {trainerName:c.trainerName} : c), unread:0};
    });
    if (!on && purpose !== 'directory') setOpen(null);
    await reload();
  };
  return { ...state, choose, open, setOpen, reload, act, setPrefs, setNavigator, navigate, sendCard };
}

/** Обёртка роли: держит список и открытую переписку поверх всего */
export function ChatInbox({ enabled = true, role, account = '', children }) {
  const session = getToken() || getInitData();
  const [owner, setOwner] = useState({ account, session, role });
  const [attempt, setAttempt] = useState(0);
  const [problem, setProblem] = useState('');
  const ready = owner.account === account && owner.session === session && owner.role === role;
  useLayoutEffect(() => {
    if (ready) return;
    const next = { account, session, role };
    // Новый экземпляр чата не должен записать пустой черновик поверх перенесённого.
    if (canAdoptChatAccount(owner, next) && !adoptChatAccount(owner.account, account)) {
      setProblem('Не удалось перенести черновики чата. Освободите место на устройстве и повторите.');
      return;
    }
    setProblem('');
    setOwner(next);
  }, [account, session, role, ready, owner, attempt]);
  if (!ready) return problem ? <div role="alert">{problem}<button type="button" onClick={() => setAttempt(n => n + 1)}>Повторить перенос</button></div> : null;
  return <ChatInboxState key={account} enabled={enabled} role={role} account={account}>{children}</ChatInboxState>;
}

function ChatInboxState({ enabled, role, account, children }) {
  const inbox = useInboxState(enabled);
  return (
    <Inbox.Provider value={{ ...inbox, account }}>
      {children}
      {inbox.open && inbox.consent && !inbox.consent[inbox.open.peerId ? 'peers' : 'direct']
        ? <div className="chat chat-consent-screen" role="dialog" aria-label="Подключить переписку">
            <ChatConsent purpose={inbox.open.peerId ? 'peers' : 'direct'} trainer={role === 'trainer'} close={() => inbox.setOpen(null)}/>
          </div>
        : inbox.open && (
        <Deferred>
          <ChatThread
            key={account + '#' + chatKey(inbox.open) + '#' + (inbox.open.jump || '')}
            role={role}
            peerId={inbox.open.peerId}
            clientRow={inbox.open.clientRow || null}
            member={inbox.open.member || ''}
            name={inbox.open.name || 'Чат'}
            jump={inbox.open.jump || null}
            onClose={() => { haptic(); inbox.setOpen(null); inbox.reload(); }}
          />
        </Deferred>
      )}
    </Inbox.Provider>
  );
}

function Avatar({ name, online }) {
  return (
    <span className="chat-avatar" aria-hidden="true">
      {initials(name)}
      {online && <i className="chat-avatar__dot" />}
    </span>
  );
}

function ChatLine({ c, title, who = title, onOpen }) {
  const { account } = useChatInbox();
  const last = c.last;
  const draft = loadDraft(chatId(c.peerId ? chatKey(c) : c.clientRow || null, c.member || '', account));
  return (
    <button type="button" className="chat-line" onClick={onOpen}>
      <Avatar name={who} online={c.peer && c.peer.online} />
      <span className="chat-line__body">
        <span className="chat-line__top">
          <strong className="chat-line__name">{title}{c.peerId && c.last && <small className="chat-colleague">Тренер</small>}{c.muted && <span className="chat-line__muted" aria-label="Без звука"> 🔕</span>}</strong>
          {last && (
            <span className="chat-line__time">
              {last.from === 'me' && <span className={'chat-line__tick' + (last.read ? ' chat-line__tick--read' : '')}>{last.read ? '✓✓' : '✓'}</span>}
              {listTime(last.at)}
            </span>
          )}
        </span>
        <span className="chat-line__bottom">
          <span className={'chat-line__preview' + (c.peer && c.peer.typing ? ' chat-line__preview--live' : '')}>
            {c.peer && c.peer.typing
              ? 'печатает…'
              : draft ? <><span className="chat-line__draft">Черновик:</span> {draft.replace(/\s+/g, ' ')}</>
                : last ? previewOf(last) : c.peerId ? 'Начать переписку' : 'Нет сообщений'}
          </span>
          {c.unread > 0
            ? <span className={'chat-badge' + (c.muted ? ' chat-badge--muted' : '')}>{c.unread}</span>
            : c.pinned && <span className="chat-line__pin" aria-label="Закреплён">📌</span>}
        </span>
      </span>
      {c.peerId && !last && (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 4H6a3 3 0 0 0-3 3v11a3 3 0 0 0 3 3h11a3 3 0 0 0 3-3v-6M17.5 3.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4z" />
        </svg>
      )}
    </button>
  );
}

const SWIPE_LEFT = 216;
const SWIPE_RIGHT = 88;

/**
 * Строка со свайпами, как в Telegram: влево — «Прочитано», «Закрепить»,
 * «Без звука»; вправо до конца — «В архив» (в архиве — «Вернуть»).
 */
function SwipeLine({ c, inbox, children }) {
  const [dx, setDx] = useState(0);
  const [held, setHeld] = useState(false);
  const start = useRef(null);
  const moved = useRef(false);
  const down = (e) => { start.current = { x: e.clientX - dx, y: e.clientY, lock: null }; moved.current = false; };
  const move = (e) => {
    const s0 = start.current;
    if (!s0) return;
    const x = e.clientX - s0.x;
    const y = e.clientY - start.current.y;
    if (!s0.lock && (Math.abs(x) > 8 || Math.abs(y) > 8)) s0.lock = Math.abs(x) > Math.abs(y) ? 'x' : 'y';
    if (s0.lock !== 'x') return;
    moved.current = true;
    setHeld(true);
    setDx(Math.max(-SWIPE_LEFT - 24, Math.min(SWIPE_RIGHT + 24, x)));
  };
  const up = () => {
    const s0 = start.current;
    start.current = null;
    setHeld(false);
    if (!s0 || s0.lock !== 'x') return;
    if (dx >= SWIPE_RIGHT) { setDx(0); inbox.act('chat.archive', c, { on: !c.archived }); return; }
    setDx(dx < -SWIPE_LEFT / 2 ? -SWIPE_LEFT : 0);
  };
  const close = () => setDx(0);
  const actionsOpen = dx <= -SWIPE_LEFT;
  return (
    <div className="chat-swipe">
      <div className="chat-swipe__right" style={{ opacity: dx > 10 ? 1 : 0 }} aria-hidden={dx <= 10}>
        <span>{c.archived ? '↩︎ Вернуть' : '🗄 В архив'}</span>
      </div>
      <div className="chat-swipe__left" style={{ visibility: dx < -10 ? 'visible' : 'hidden' }}>
        <button type="button" className="chat-swipe__btn chat-swipe__btn--read" tabIndex={actionsOpen ? 0 : -1}
          onClick={() => { close(); inbox.act('chat.read', c); }}>✓<span>Прочитано</span></button>
        <button type="button" className="chat-swipe__btn chat-swipe__btn--pin" tabIndex={actionsOpen ? 0 : -1}
          onClick={() => { close(); inbox.act('chat.pin', c, { on: !c.pinned }); }}>📌<span>{c.pinned ? 'Открепить' : 'Закрепить'}</span></button>
        <button type="button" className="chat-swipe__btn chat-swipe__btn--mute" tabIndex={actionsOpen ? 0 : -1}
          onClick={() => { close(); inbox.act('chat.mute', c, { hours: c.muted ? 0 : 'forever' }); }}>{c.muted ? '🔔' : '🔕'}<span>{c.muted ? 'Со звуком' : 'Без звука'}</span></button>
      </div>
      <div
        className={'chat-swipe__content' + (held ? ' chat-swipe__content--held' : '')}
        style={dx ? { transform: `translateX(${dx}px)` } : undefined}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => { start.current = null; setHeld(false); setDx(0); }}
        onClickCapture={(e) => {
          // Клик сразу после смахивания — не открывать чат; по открытой строке — закрыть кнопки
          if (moved.current) { e.stopPropagation(); e.preventDefault(); moved.current = false; return; }
          if (dx) { e.stopPropagation(); e.preventDefault(); close(); }
        }}
      >
        {children}
      </div>
    </div>
  );
}

function useMessageSearch(query) {
  const [hits, setHits] = useState([]);
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) { setHits([]); return undefined; }
    let stop = false;
    const t = setTimeout(async () => {
      try {
        const r = await apiOnce('chat.search', { q, includePeers: true });
        if (!stop) setHits(r.hits || []);
      } catch (_) { if (!stop) setHits([]); }
    }, 300);
    return () => { stop = true; clearTimeout(t); };
  }, [query]);
  return hits;
}

/** Тренер: вкладка «Чаты» */
export function TrainerChats() {
  const inbox = useChatInbox();
  const [query, setQuery] = useState('');
  const [panel, setPanel] = useState(null);
  const [filter, setFilter] = useState('all');
  const filters = useMemo(() => chatFilters(inbox.chats, inbox.directory), [inbox.chats, inbox.directory]);
  const active = filters.some((f) => f.value === filter) ? filter : 'all';
  const list = useMemo(() => filterChats(inbox.chats, active, query), [inbox.chats, active, query]);
  const purpose = active === 'trainers' || (active === 'all' && inbox.consent?.peers && !inbox.consent.direct) ? 'peers' : 'direct';
  const gate = inbox.consent && !inbox.consent[purpose];
  useEffect(() => {
    if (inbox.consent && !inbox.consent.direct) setQuery('');
  }, [inbox.consent?.direct]);
  const found = useMessageSearch(active === 'trainers' || gate ? '' : query);
  const hits = (active === 'trainers' ? [] : active === 'clients' ? found.filter(x => !x.peerId) : found)
    .filter(hit => !inbox.consent || inbox.consent[hit.peerId ? 'peers' : 'direct']);
  const names = useMemo(() => Object.fromEntries(inbox.chats.map((c) => [chatKey(c), c.name])), [inbox.chats]);

  if (inbox.ready && !inbox.enabled) {
    return <div className="chat-empty-tab"><strong>Чаты скоро появятся</strong><span>Сервер ещё не готов к переписке.</span></div>;
  }
  const chips = <Chips items={filters} value={active} onChange={value => { setPanel(null); setFilter(value); setQuery(''); }} label="Фильтр чатов" />;
  if (gate || panel) return <div className="chat-list">
    {chips}
    {panel === 'later' ? <button className="button button--ghost" onClick={() => setPanel(null)}>Подключить переписку</button>
      : <ChatConsent key={purpose + (panel === 'settings' && !gate ? '-settings' : '-start')} trainer purpose={purpose} settings={panel === 'settings' && !gate} showVisibility={() => setPanel('visibility')}
          close={() => setPanel(gate ? 'later' : null)} />}
  </div>;
  const empty = {
    trainers: ['Нет других тренеров', 'Здесь появятся тренеры с действующим кабинетом.'],
    clients: ['Нет клиентов', 'Здесь будут ваши клиенты.'],
    unread: ['Всё прочитано', 'Новых сообщений нет.'],
    today: ['Сегодня занятий нет', 'Здесь будут чаты клиентов, у которых сегодня тренировка.'],
    archive: ['Архив пуст', 'Смахните чат вправо, чтобы убрать его сюда.'],
  }[active] || ['Пока пусто', 'Здесь появятся переписки с вашими клиентами.'];
  return (
    <div className="chat-list">
      <Search value={query} onChange={setQuery} placeholder={active === 'trainers' ? 'Поиск тренера по имени' : inbox.directory ? 'Поиск по имени и сообщениям' : 'Поиск по клиентам и сообщениям'} />
      {chips}
      {inbox.consent && <button className="button button--ghost" onClick={() => setPanel('settings')}>
        {purpose === 'peers' ? (inbox.consent.directory ? 'Вы в каталоге' : 'Имя скрыто') + ' · Настройки' : 'Настройки переписки'}
      </button>}
      {active === 'archive' && <p className="chat-list__hint">Клиенты, которых вы больше не ведёте, попадают сюда сами. Переписка сохраняется.</p>}
      {!inbox.ready && <p className="chat__empty">Загружаем…</p>}
      {active === 'trainers' && <h3 className="chat-list__section">Тренеры Fit Track · {list.length}</h3>}
      {inbox.ready && !list.length && !hits.length && (
        <div className="chat-empty-tab">
          <strong>{query.trim() ? 'Ничего не нашли' : empty[0]}</strong>
          <span>{query.trim() ? 'Попробуйте другое слово.' : empty[1]}</span>
        </div>
      )}
      <div className="chat-list__rows">
        {list.map((c) => (
          <SwipeLine key={chatKey(c)} c={c} inbox={inbox}>
            <ChatLine c={c} title={c.name}
              onOpen={() => { haptic(); if (c.peerId) { setFilter('all'); setQuery(''); } inbox.setOpen({ ...chatTarget(c), name: c.name }); }} />
          </SwipeLine>
        ))}
      </div>
      {active === 'trainers' && list.length > 0 && <p className="chat-list__hint">Видны только имена. Данные клиентов остаются в их личных чатах.</p>}
      {hits.length > 0 && (
        <>
          <h3 className="chat-list__section">Сообщения</h3>
          <div className="chat-list__rows">
            {hits.map((x) => {
              const name = names[chatKey(x)] || 'Клиент';
              const [a, b, z] = splitHit(x.text, query);
              return (
                <button key={chatKey(x) + ':' + x.id} type="button" className="chat-line"
                  onClick={() => { haptic(); inbox.setOpen({ ...chatTarget(x), name, jump: x.id }); }}>
                  <Avatar name={name} />
                  <span className="chat-line__body">
                    <span className="chat-line__top">
                      <strong className="chat-line__name">{name}</strong>
                      <span className="chat-line__time">{listTime(x.at)}</span>
                    </span>
                    <span className="chat-line__bottom">
                      <span className="chat-line__preview">{x.from === 'me' ? 'Вы: ' : ''}{a}<mark className="chat-hit">{b}</mark>{z}</span>
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}
      {inbox.note && <p className="chat-list__hint" role="status">{inbox.note}</p>}
    </div>
  );
}

/** Клиент: карточка тренера на «Обзоре» — последнее сообщение и счётчик */
export function TrainerChatCard() {
  const inbox = useChatInbox();
  const chat = inbox.chats[0];
  if (!inbox.enabled || !chat) return null;
  return (
    <div className="chat-card">
      <ChatLine c={chat} title={`${chat.trainerName} — ваш тренер`} who={chat.trainerName} onOpen={() => { haptic(); inbox.setOpen({ name: chat.trainerName }); }} />
    </div>
  );
}

export function ChatGlyph({ size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 12.2c0 4.2-3.6 7.3-8 7.3-1.1 0-2.2-.2-3.1-.6L4 20l1.3-3.7C4.5 15.1 4 13.7 4 12.2 4 8 7.6 4.8 12 4.8s8 3.2 8 7.4Z" />
    </svg>
  );
}

/** Значок вкладки «Чаты» — как остальные иконки таб-бара */
export const IconChats = ({ size = 21 }) => <ChatGlyph size={size} />;

/** Счётчик для вкладки: число или ничего */
export function useChatBadge() {
  const inbox = useChatInbox();
  return inbox.enabled ? inbox.unread : 0;
}

