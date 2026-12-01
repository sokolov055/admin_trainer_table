import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateMedia} from '../src/chat/chat-media.js';
import {saveOutbox,loadOutbox,canEdit} from '../src/chat/chat-model.js';
test('FT-586: разрешены файлы и видео 100 МБ, фото/голос 20 МБ, пустое и превышение отклонены',()=>{
 for(const kind of ['photo','voice']){assert.doesNotThrow(()=>validateMedia({size:20*1024*1024},kind));assert.throws(()=>validateMedia({size:20*1024*1024+1},kind),/20 МБ/);}
 for(const kind of ['document','video','round']){assert.doesNotThrow(()=>validateMedia({size:100*1024*1024},kind));assert.throws(()=>validateMedia({size:100*1024*1024+1},kind),/100 МБ/);}
 assert.throws(()=>validateMedia({size:0},'photo'),/пустой/);
});
test('FT-586: очередь сохраняет ссылку на файл и изолирует её по аккаунтам',()=>{
 const old=globalThis.window;const data=new Map();globalThis.window={localStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}};
 try{const item={localId:'file-1',text:'Фото',at:new Date().toISOString(),attachmentId:'id-1',attachment:{id:'id-1',kind:'photo',name:'Фото',size:123}};
 assert.equal(saveOutbox('account-a',[item]),true);assert.equal(loadOutbox('account-a')[0].attachmentId,'id-1');assert.deepEqual(loadOutbox('account-a')[0].attachment,item.attachment);assert.deepEqual(loadOutbox('account-b'),[]);
 assert.equal(canEdit({...item,id:1,from:'me'}),false);
 }finally{globalThis.window=old;}
});
