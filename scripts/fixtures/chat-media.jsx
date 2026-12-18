import ChatReports from '../../src/chat/ChatReports.jsx';
import React from 'react';
import { createRoot } from 'react-dom/client';
import ChatThread from '../../src/chat/ChatThread.jsx';
import { Inbox } from '../../src/chat/chat-context.js';
import { setToken } from '../../src/session.js';
import '../../src/styles.css';
setToken('media-session');
createRoot(document.getElementById('root')).render(<React.StrictMode>{location.search === '?reports' ? <ChatReports/> : <Inbox.Provider value={{account:'media-user',reload(){},setOpen(){},prefs:{},enabled:true}}><ChatThread name="Тренер" role="client" onClose={()=>{}}/></Inbox.Provider>}</React.StrictMode>);
