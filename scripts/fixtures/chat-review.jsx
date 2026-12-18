import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ChatInbox, TrainerChats } from '../../src/chat/ChatList.jsx';
import { useChatInbox } from '../../src/chat/chat-context.js';
import { accountOf } from '../../src/offline-account.js';
import { setToken } from '../../src/session.js';
import { chatId, saveDraft, saveOutbox } from '../../src/chat/chat-model.js';
import '../../src/styles.css';

setToken('review-session');
function Open() {
  const inbox = useChatInbox();
  return <button onClick={() => inbox.setOpen({ name: 'Тренер' })}>Открыть чат</button>;
}
function Fixture() {
  const [me, setMe] = useState(() => JSON.parse(localStorage.getItem('review:me') || 'null') || { role: 'client', email: 'old@example.test', name: 'Анна' });
  window.review = {
    id: () => chatId(null, '', accountOf(me)), setToken,
    changeMe(next) { localStorage.setItem('review:me', JSON.stringify(next)); setMe(next); },
    saveDraft, saveOutbox,
  };
  if (location.search === '?trainer') return <ChatInbox role="trainer" account="trainer"><TrainerChats/></ChatInbox>;
  return <ChatInbox role="client"  account={accountOf(me)}><Open /></ChatInbox>;
}
createRoot(document.getElementById('root')).render(<Fixture />);
