import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ChatRecorder } from '../../src/chat/ChatRecorder.jsx';
window.recorded=[];window.notices=[];
function Fixture(){const [active,setActive]=useState(false);return <div style={{position:'fixed',bottom:20,left:10,right:10,display:'flex',justifyContent:'flex-end',alignItems:'center',gap:8}}><span data-active={active}/><ChatRecorder onActive={setActive} onNotice={n=>window.notices.push(n)} onRecorded={async({file,kind})=>{window.lastFile=file;window.recorded.push({kind,size:file.size,text:await file.text()});}}/></div>}
createRoot(document.getElementById('root')).render(<React.StrictMode><Fixture/></React.StrictMode>);
