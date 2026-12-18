import { ChatClip } from './ChatClip.jsx';
import React, { useEffect, useRef, useState } from 'react';
import { IconDocument, IconCamera, IconImage, IconPlay, IconPlan, IconClose } from '../icons.jsx';
import { mediaRequest, validateMedia } from './chat-media.js';

export function Preview({ file, url }) {
  if (file.kind === 'photo') return <img className="chat-media__image" src={url} alt={file.name || 'Фото'} />;
  if (file.kind === 'voice') return <audio controls src={url} preload="metadata" />;
  if (['video','round'].includes(file.kind)) return <video className={'chat-media__video'+(file.kind === 'round' ? ' chat-media__round' : '')} controls playsInline src={url} preload="metadata" />;
  return <div className="chat-file-preview"><IconDocument size={32}/><span>{file.name || 'Файл'}</span></div>;
}
export function ChatAttachment({ file, base = {}, localFile }) {
  if (file.kind === 'round' || file.kind === 'voice') return <ChatClip localFile={localFile} key={file.id} file={file} base={base}/>;
  return <FileAttachment localFile={localFile} file={file} base={base}/>;
}
function FileAttachment({ file, base, localFile }) {
  const [url,setUrl] = useState(''), [error,setError] = useState(''), [busy,setBusy] = useState(false);
  const active = useRef(null), object = useRef('');
  useEffect(() => {
    // До подтверждения отправки файл доступен даже без сети. В хранилище очереди остаётся только ссылка и метаданные.
    object.current = localFile ? URL.createObjectURL(localFile) : '';
    setUrl(object.current);
    return () => {
      active.current?.abort();
      if (object.current) URL.revokeObjectURL(object.current);
    };
  }, [file.id, localFile]);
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

export function MediaComposer({ base, onReady, onClose, onNotice, onFitTrack, initialFile = null }) {
  const [kind,setKind] = useState(initialFile?.kind || 'photo'), [file,setFile] = useState(initialFile?.file || null), [url,setUrl] = useState('');
  const [tab,setTab] = useState('gallery');
  const [error,setError] = useState(''), [progress,setProgress] = useState(null);
  const selection = useRef(0);
  const [preparing,setPreparing] = useState(false);
  const request = useRef(null), live = useRef(true), uploaded = useRef(null), accepting = useRef(false);
  useEffect(()=>{live.current=true;return()=>{live.current=false;request.current?.abort();};},[]);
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
  const upload = async () => {
    if(accepting.current)return;accepting.current=true;setError('');setProgress(0);request.current=new AbortController();
    try {
      let f=uploaded.current;
      if(!f){f=await mediaRequest('POST','upload',base,{body:file,kind,signal:request.current.signal,onProgress:setProgress});uploaded.current=f;}
      if(!live.current)return;
      await onReady(f, file);
      uploaded.current=null;onClose();
    } catch(e){if(live.current&&e.name!=='AbortError')setError(e.message);} finally {accepting.current=false;if(live.current)setProgress(null);}
  };
  const autoStarted = useRef(false);
  useEffect(()=>{const start=setTimeout(()=>{if(initialFile && !autoStarted.current){autoStarted.current=true;upload();}},0);return()=>clearTimeout(start);},[]);
  const cancel = () => { request.current?.abort(); if(uploaded.current)mediaRequest('POST',uploaded.current.id+'/cancel',base).catch(error=>{console.error('Отмена вложения чата',error.code);onNotice?.('Не удалось подтвердить отмену загрузки на сервере. Неотправленный файл будет удалён автоматически.');});onClose(); };
  return <div className="chat-media-composer">
    <div className="chat-picker__head"><h2 className="chat-layer__title">{file ? 'Перед отправкой' : 'Прикрепить'}</h2><button type="button" className="icon-button" aria-label="Закрыть вложения" onClick={cancel}><IconClose size={20}/></button></div>
    {!file && <>
      <div className="chat-picker__body">
        {tab === 'gallery' && <>
          <div className="chat-picker__gallery">
            <label className="chat-picker__tile"><IconCamera size={32}/><span>Камера</span><input type="file" aria-label="Камера" accept="image/*,video/*" capture="environment" disabled={preparing} onChange={e=>{const f=e.target.files[0];if(f){const k=f.type.startsWith('video/')?'video':'photo';setKind(k);choose(f,k);}e.target.value='';}}/></label>
            <label className="chat-picker__tile chat-picker__tile--library"><IconImage size={36}/><span>Фото и видео</span><input type="file" aria-label="Фото и видео" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,video/mp4,video/quicktime,video/webm" disabled={preparing} onChange={e=>{const f=e.target.files[0];if(f){const k=f.type.startsWith('video/')?'video':'photo';setKind(k);choose(f,k);}e.target.value='';}}/></label>
          </div><p className="chat-picker__caption">Альбомы — в галерее телефона</p>
        </>}
        {tab === 'file' && <label className="chat-picker__file"><IconDocument size={38}/><strong>Выбрать файл</strong><span>Любой формат · до 100 МБ</span><input type="file" aria-label="Любой файл" disabled={preparing} onChange={e=>{const f=e.target.files[0];setKind('document');if(f)choose(f,'document');e.target.value='';}}/></label>}
        {tab === 'sound' && <label className="chat-picker__file"><IconPlay size={38}/><strong>Выбрать аудиофайл</strong><span>До 20 МБ</span><input type="file" aria-label="Аудиофайл" accept="audio/mp4,audio/webm,audio/ogg" disabled={preparing} onChange={e=>{const f=e.target.files[0];setKind('voice');if(f)choose(f,'voice');e.target.value='';}}/></label>}
      </div>
      <nav className="chat-picker__tabs" aria-label="Вложения">
        {[["gallery","Галерея",IconImage],["file","Файл",IconDocument],["sound","Звук",IconPlay],["fit","Fit Track",IconPlan]].filter(([k])=>k!=='fit'||onFitTrack).map(([k,label,Icon])=><button key={k} type="button" aria-pressed={tab===k} onClick={()=>k==='fit'?onFitTrack():setTab(k)}><Icon size={23}/><span>{label}</span></button>)}
      </nav>
    </>}
    {file && <><Preview file={{kind,name:file.name}} url={url}/><p>{file.name} · {(file.size/1024/1024).toFixed(1)} МБ</p><p className="chat-picker__caption">Черновик до отправки — только в этом окне</p><button type="button" className="button" disabled={progress!==null} onClick={upload}>{progress===null?'Отправить':progress===100?'Обрабатываем…':`Загрузка ${progress}%`}</button></>}
    {preparing&&<p role="status">Готовим фото…</p>}
    {error&&<p role="alert">{error}</p>}
    <button type="button" className="button button--ghost" onClick={cancel}>Отмена</button>
  </div>;
}
