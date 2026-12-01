import React, { useEffect, useRef, useState } from 'react';
import { mediaRequest, validateMedia } from './chat-media.js';

function Preview({ file, url }) {
  if (file.kind === 'photo') return <img className="chat-media__image" src={url} alt={file.name || 'Фото'} />;
  if (file.kind === 'voice') return <audio controls src={url} preload="metadata" />;
  if (['video','round'].includes(file.kind)) return <video className={'chat-media__video'+(file.kind === 'round' ? ' chat-media__round' : '')} controls playsInline src={url} preload="metadata" />;
  return <p>PDF · {file.name}</p>;
}
export function ChatAttachment({ file, base = {} }) {
  const [url,setUrl] = useState(''), [error,setError] = useState(''), [busy,setBusy] = useState(false);
  const active = useRef(null), object = useRef('');
  useEffect(()=>()=>{ active.current?.abort(); if (object.current) URL.revokeObjectURL(object.current); },[file.id]);
  const load = async () => {
    active.current = new AbortController(); setBusy(true); setError('');
    try { const blob = await mediaRequest('GET',file.id,base,{signal:active.current.signal});
      if (active.current.signal.aborted) return;
      object.current = URL.createObjectURL(blob); setUrl(object.current);
    } catch(e) { if (e.name !== 'AbortError') setError(e.message); }
    finally { setBusy(false); }
  };
  return <div className="chat-media" onPointerDown={e=>e.stopPropagation()} onContextMenu={e=>e.stopPropagation()}>
    {url ? <><Preview file={file} url={url}/><a href={url} download={file.name}>Сохранить файл</a></> : <button type="button" className="button button--ghost" onClick={load} disabled={busy}>{busy ? 'Загружаем…' : `${file.kind === 'round' ? 'Кружок' : file.name || 'Вложение'} · ${(file.size/1024/1024).toFixed(1)} МБ`}</button>}
    {error && <p role="alert">{error} <button type="button" onClick={load}>Повторить</button></p>}
  </div>;
}

export function MediaComposer({ base, onReady, onClose, onNotice, onFitTrack }) {
  const [kind,setKind] = useState('photo'), [file,setFile] = useState(null), [url,setUrl] = useState('');
  const [error,setError] = useState(''), [progress,setProgress] = useState(null), [recording,setRecording] = useState(false);
  const starting = useRef(false), selection = useRef(0);
  const [preparing,setPreparing] = useState(false);
  const stream = useRef(null), recorder = useRef(null), request = useRef(null), live = useRef(true), timer = useRef(null), camera = useRef(null), uploaded = useRef(null), accepting = useRef(false);
  const stopTracks = () => { stream.current?.getTracks().forEach(t=>t.stop()); stream.current=null; clearTimeout(timer.current); };
  useEffect(()=>()=>{ live.current=false; request.current?.abort(); if(recorder.current?.state === 'recording') recorder.current.stop(); stopTracks(); },[]);
  useEffect(()=> { const pause = () => { if (document.hidden && recorder.current?.state === 'recording') recorder.current.stop(); }; document.addEventListener('visibilitychange',pause); return () => document.removeEventListener('visibilitychange',pause); },[]);
  useEffect(()=> { if(!file) {setUrl('');return;} const u=URL.createObjectURL(file);setUrl(u);return()=>URL.revokeObjectURL(u); },[file]);
  const choose = async (f,k=kind) => {
    const turn=++selection.current;setError('');setPreparing(true);
    try {
      validateMedia(f,k);
      if(k === 'photo' && (/image\/(heic|heif)/.test(f.type) || /\.hei[cf]$/i.test(f.name))) {
        const {preparePhoto}=await import('../nutrition/food-recognition.js');
        let canvas;
        try {canvas=await preparePhoto(f);}catch{throw new Error('Не удалось открыть HEIC. Выберите фото JPEG или PNG.');}
        const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.9));
        if(!blob)throw new Error('Не удалось подготовить фото. Выберите JPEG или PNG.');
        f=new File([blob],f.name.replace(/\.[^.]+$/,'')+'.jpg',{type:'image/jpeg'});validateMedia(f,k);
      }
      if(live.current && turn===selection.current){uploaded.current=null;setFile(f);}
    } catch(e) {if(live.current && turn===selection.current)setError(e.message);}
    finally {if(live.current && turn===selection.current)setPreparing(false);}
  };
  const record = async (k) => {
    if(starting.current)return;starting.current=true;
    setKind(k);setError('');setFile(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error('Запись недоступна в этом браузере. Прикрепите готовый файл.');
      const s = await navigator.mediaDevices.getUserMedia({audio:true,video:k === 'round' ? {facingMode:'user',width:{ideal:480},height:{ideal:480}} : false});
      if (!live.current) {s.getTracks().forEach(t=>t.stop());return;}
      stream.current=s;
      const types=k==='voice' ? ['audio/mp4','audio/webm;codecs=opus','audio/webm'] : ['video/mp4','video/webm;codecs=vp8,opus','video/webm'];
      const mime=types.find(t=>MediaRecorder.isTypeSupported(t));
      if(!mime) throw new Error('Формат записи не поддерживается. Прикрепите готовый файл.');
      const r = new MediaRecorder(s,{mimeType:mime, ...(k==='round' ? {videoBitsPerSecond:800000} : {audioBitsPerSecond:64000})});
      recorder.current=r; const chunks=[];let bytes=0;
      r.ondataavailable=e=>{ if(e.data.size) {chunks.push(e.data);bytes+=e.data.size;if(bytes>(k==='voice'?19:99)*1024*1024 && r.state==='recording') r.stop();} };
      r.onerror=()=>{stopTracks();if(live.current){setRecording(false);setError('Не удалось записать. Проверьте разрешение камеры и микрофона.');}};
      r.onstop=()=>{stopTracks();if(live.current){setRecording(false);choose(new File(chunks,(k==='voice'?'Голосовое сообщение':'Кружок')+(mime.includes('mp4')?'.mp4':'.webm'),{type:mime}),k);}};
      r.start(1000);setRecording(true);
      timer.current=setTimeout(()=>{if(r.state==='recording')r.stop();},k==='round'?60000:600000);
      requestAnimationFrame(()=>{if(camera.current)camera.current.srcObject=s;});
    } catch(e) {stopTracks(); if(live.current) setError(e.name==='NotAllowedError'?'Разрешите доступ к камере и микрофону в настройках приложения или прикрепите готовый файл.':e.message);} finally {starting.current=false;}
  };
  const upload = async () => {
    if(accepting.current)return;accepting.current=true;setError('');setProgress(0);request.current=new AbortController();
    try {
      let f=uploaded.current;
      if(!f){f=await mediaRequest('POST','upload',base,{body:file,kind,signal:request.current.signal,onProgress:setProgress});uploaded.current=f;}
      if(!live.current)return;
      await onReady(f);
      uploaded.current=null;onClose();
    } catch(e){if(live.current&&e.name!=='AbortError')setError(e.message);} finally {accepting.current=false;if(live.current)setProgress(null);}
  };
  const cancel = () => { request.current?.abort(); if(uploaded.current)mediaRequest('POST',uploaded.current.id+'/cancel',base).catch(error=>{console.error('Отмена вложения чата',error.code);onNotice?.('Не удалось подтвердить отмену загрузки на сервере. Неотправленный файл будет удалён автоматически.');});onClose(); };
  return <div className="chat-media-composer">
    <h2 className="chat-layer__title">{file ? 'Перед отправкой' : 'Прикрепить'}</h2>
    {!file && !recording && <>
      {onFitTrack && <button type="button" className="button button--ghost" onClick={onFitTrack}>Из Fit Track</button>}
      <div className="chat-media__choices">{[['photo','Фото'],['document','PDF'],['video','Видео'],['voice','Аудиофайл']].map(([k,label])=><label key={k} className="button button--ghost">{label}<input type="file" disabled={preparing} aria-label={label} accept={{photo:'image/jpeg,image/png,image/webp,image/heic,image/heif',document:'application/pdf',video:'video/mp4,video/quicktime,video/webm',voice:'audio/mp4,audio/webm,audio/ogg'}[k]} onChange={e=>{const f=e.target.files[0];setKind(k);if(f)choose(f,k);e.target.value='';}}/></label>)}</div>
      <button type="button" className="button button--ghost" onClick={()=>record('voice')}>Записать голосовое</button>
      <button type="button" className="button button--ghost" onClick={()=>record('round')}>Записать кружок · до 1 минуты</button>
      <p>Фото, PDF и голос — до 20 МБ. Видео и кружки — до 100 МБ.</p>
    </>}
    {recording && <><p role="status">Идёт запись</p>{kind==='round' && <video className="chat-media__video chat-media__round" ref={camera} autoPlay muted playsInline/>}<button type="button" className="button" onClick={()=>recorder.current?.stop()}>Остановить запись</button></>}
    {file && <><Preview file={{kind,name:file.name}} url={url}/><p>{file.name} · {(file.size/1024/1024).toFixed(1)} МБ</p><p>До отправки файл хранится только в открытом окне. Не закрывайте его.</p><button type="button" className="button" disabled={progress!==null} onClick={upload}>{progress===null?'Отправить':progress===100?'Обрабатываем…':`Загрузка ${progress}%`}</button></>}
    {preparing&&<p role="status">Готовим фото…</p>}
    {error&&<p role="alert">{error}</p>}
    <button type="button" className="button button--ghost" onClick={cancel}>Отмена</button>
  </div>;
}
