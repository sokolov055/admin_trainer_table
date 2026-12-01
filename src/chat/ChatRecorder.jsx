import React, { useEffect, useRef, useState } from 'react';
import { IconMicrophone, IconRoundVideo, IconSend, IconClose } from '../icons.jsx';
import { haptic } from '../telegram.js';

/** Одна запись на экземпляр чата. Отпускание/уход в фон во время запроса
 * разрешения отменяют старт, чтобы микрофон не включался после жеста. */
export function ChatRecorder({ disabled, onRecorded, onNotice, onActive }) {
  const [kind,setKind] = useState('voice'), [phase,setPhase] = useState('idle');
  const [seconds,setSeconds] = useState(0), [locked,setLocked] = useState(false);
  const current = useRef(null), press = useRef(null), video = useRef(null), mounted = useRef(true);
  const callbacks = useRef({onRecorded,onNotice,onActive});callbacks.current={onRecorded,onNotice,onActive};
  const stopTracks = s => {s.stream?.getTracks().forEach(t=>t.stop());clearInterval(s.timer);};
  const finish = send => {
    clearTimeout(press.current?.timer);
    const s=current.current;
    if(!s)return;
    s.send=send;s.ended=true;
    stopTracks(s);
    if(s.recorder?.state==='recording')s.recorder.stop();
    current.current=null;
    if(mounted.current){setPhase('idle');setLocked(false);callbacks.current.onActive?.(false);}
  };
  useEffect(()=>{
    mounted.current=true;
    const hidden=()=>{if(document.hidden)finish(false);};
    const key=e=>{if(e.key==='Escape')finish(false);};
    document.addEventListener('visibilitychange',hidden);window.addEventListener('keydown',key);
    return ()=>{mounted.current=false;finish(false);clearTimeout(press.current?.timer);document.removeEventListener('visibilitychange',hidden);window.removeEventListener('keydown',key);};
  },[]);
  const begin = async () => {
    if(current.current||disabled)return;
    const s={kind,ended:false,send:false,locked:false,chunks:[],bytes:0};current.current=s;
    setPhase('starting');setSeconds(0);callbacks.current.onActive?.(true);
    try {
      if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw new Error('Запись недоступна. Прикрепите готовый файл.');
      s.stream=await navigator.mediaDevices.getUserMedia({audio:true,video:kind==='round'?{facingMode:'user',width:{ideal:480},height:{ideal:480}}:false});
      if(s.ended||!mounted.current||document.hidden){stopTracks(s);return;}
      const types=kind==='voice'?['audio/mp4','audio/webm;codecs=opus','audio/webm']:['video/mp4','video/webm;codecs=vp8,opus','video/webm'];
      const mime=types.find(t=>MediaRecorder.isTypeSupported(t));
      if(!mime)throw new Error('Формат записи не поддерживается. Прикрепите готовый файл.');
      const r=new MediaRecorder(s.stream,{mimeType:mime,...(kind==='round'?{videoBitsPerSecond:800000}:{audioBitsPerSecond:64000})});s.recorder=r;
      r.ondataavailable=e=>{if(e.data.size){s.chunks.push(e.data);s.bytes+=e.data.size;if(s.bytes>(kind==='voice'?19:99)*1024*1024&&current.current===s)finish(true);}};
      r.onerror=()=>{if(current.current===s)finish(false);callbacks.current.onNotice?.('Не удалось записать. Проверьте камеру и микрофон и повторите.');};
      r.onstop=()=>{
        stopTracks(s);
        if(s.send&&mounted.current&&s.bytes){const file=new File(s.chunks,(kind==='voice'?'Голосовое сообщение':'Кружок')+(mime.includes('mp4')?'.mp4':'.webm'),{type:mime});callbacks.current.onRecorded({file,kind:s.kind});}
        s.chunks=[];
      };
      r.start(250);s.started=Date.now();setPhase('recording');haptic();
      if(video.current)video.current.srcObject=s.stream;
      s.timer=setInterval(()=>{const n=Math.floor((Date.now()-s.started)/1000);if(mounted.current)setSeconds(n);if(n>=(kind==='round'?60:600)&&current.current===s)finish(true);},200);
    }catch(e){stopTracks(s);if(s.ended)return;finish(false);callbacks.current.onNotice?.(e.name==='NotAllowedError'?'Разрешите камеру и микрофон в настройках или прикрепите готовый файл.':e.message);}
  };
  const down=e=>{
    if(disabled||current.current||e.button!==0)return;
    e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);
    const p={x:e.clientX,y:e.clientY,held:false,cancelled:false};press.current=p;
    p.timer=setTimeout(()=>{p.held=true;begin();},300);
  };
  const move=e=>{
    const p=press.current,s=current.current;if(!p||s?.locked)return;
    if(e.clientX<p.x-75){p.cancelled=true;clearTimeout(p.timer);finish(false);}
    else if(s&&e.clientY<p.y-65){s.locked=true;setLocked(true);haptic();}
  };
  const up=()=>{const p=press.current;clearTimeout(p?.timer);press.current=null;if(!p||p.cancelled)return;if(current.current?.locked)return;if(p.held)finish(phase==='recording');else {setKind(k=>k==='voice'?'round':'voice');callbacks.current.onNotice?.(kind==='voice'?'Видео — удерживайте. Голос — нажмите.':'Голос — удерживайте. Видео — нажмите.');}};
  return <>
    {phase!=='idle'&&<div className="chat-record__status" role="status"><span className="chat-record__dot"/><span>{phase==='starting'?'Разрешение…':`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`}</span><span className="chat-record__gesture">{locked?'Запись закреплена':'← Отмена · ↑ Закрепить'}</span></div>}
    {phase!=='idle'&&kind==='round'&&<div className="chat-record__camera"><video ref={video} autoPlay playsInline muted aria-label="Камера видеокружка"/></div>}
    {phase!=='idle'&&<button type="button" className="icon-button" aria-label="Отменить запись" onClick={()=>finish(false)}><IconClose size={20}/></button>}
    {locked&&phase!=='idle'?<button type="button" className="chat__send" aria-label="Отправить запись" disabled={phase!=='recording'} onClick={()=>finish(true)}><IconSend size={22}/></button>:<button type="button" className={'chat-record__button'+(phase!=='idle'?' chat-record__button--active':'')} disabled={disabled} aria-label={kind==='voice'?'Голос: удерживайте для записи':'Кружок: удерживайте для записи'} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={()=>{clearTimeout(press.current?.timer);press.current=null;if(!current.current?.locked)finish(false);}} onContextMenu={e=>e.preventDefault()} onKeyDown={e=>{if(e.code==='Space'&&!e.repeat){e.preventDefault();begin();}if(e.key==='Enter')setKind(k=>k==='voice'?'round':'voice');}} onKeyUp={e=>{if(e.code==='Space'){e.preventDefault();finish(phase==='recording');}}}><span key={kind} className="chat-record__mode">{kind==='voice'?<IconMicrophone size={25}/>:<IconRoundVideo size={25}/>}</span></button>}
  </>;
}
