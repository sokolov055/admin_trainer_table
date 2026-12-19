import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {join,resolve} from 'node:path';
import {build} from 'esbuild';
import {chromium} from 'playwright';

test('FT-586: загрузка, повтор, очередь после reload, кружок, отмена и обе темы',async()=>{
 const root=resolve(import.meta.dirname,'..');
 const bundle=await build({entryPoints:[join(root,'scripts/fixtures/chat-media.jsx')],bundle:true,write:false,outdir:'fixture',format:'esm',loader:{'.woff2':'dataurl','.svg':'dataurl','.png':'dataurl'},define:{'import.meta.env.VITE_MOCK':'"0"'},plugins:[{name:'media-test',setup(b){
 b.onResolve({filter:/^\/fonts\//},args=>({path:join(root,'public',args.path)}));
 b.onResolve({filter:/api\.js$/},args=>/Chat(Thread|List|Reports)\.jsx$/.test(args.importer)?{path:'transport',namespace:'media'}:undefined);
 b.onLoad({filter:/.*/,namespace:'media'},()=>({contents:`
 export async function apiOnce(action,p={}) {
  if(action==='chat.reports') return {reports:[{id:7,client:'Анна Морозова',trainer:'Константин',by:'клиент',reason:'Оскорбления',at:new Date().toISOString(),attachment:{id:'a'.repeat(32),kind:'round',size:500000},blockedUntil:localStorage.until,handledAt:localStorage.decision,outcome:localStorage.decision}]};
  if(action==='chat.report.handle'){if(p.outcome==='unblock')delete localStorage.until;
    else {localStorage.decision=p.outcome;if(p.days)localStorage.until=new Date(Date.now()+p.days*86400000).toISOString();}return {};}
  if(action==='chat.send') {
   localStorage.setItem('media:sent',JSON.stringify(p));
   while(localStorage.getItem('media:hold'))await new Promise(resolve=>setTimeout(resolve,30));
   if(localStorage.getItem('media:offline'))throw Object.assign(new Error('Нет связи'),{code:408});
   const message={id:Date.now(),from:'me',text:p.text,localId:p.localId,at:new Date().toISOString(),attachment:p.attachmentId?{id:p.attachmentId,name:'фото.png',kind:p.text.startsWith('Кружок')?'round':p.text.startsWith('Голосовое')?'voice':'photo',size:68,type:'image/png'}:undefined};
   localStorage.setItem('media:history',JSON.stringify([message]));return {message};
  }
  return {enabled:true,rev:1,messages:JSON.parse(localStorage.getItem('media:history')||'[]'),readUpTo:0,peer:{},prefs:{},chats:[]};
 }
 export async function apiWait(){await new Promise(r=>setTimeout(r,100));return {same:true};}
 `}));
 }}]});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).text,css=bundle.outputFiles.find(f=>f.path.endsWith('.css'))?.text||'';
 let uploads=0, clip;
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j5l8AAAAASUVORK5CYII=','base64'),fid='a'.repeat(32);
 const server=createServer(async(req,res)=>{
  if(req.url.startsWith('/config.json')){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({apiUrl:`http://127.0.0.1:${server.address().port}`}));}
  if(req.url.startsWith('/chat-media/upload')){uploads++;
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const kind=new URL(req.url,'http://localhost').searchParams.get('kind');
    if(kind==='round'||kind==='voice'){
      const name=decodeURIComponent(req.headers['x-file-name']);
      const type=(kind==='round'?'video/':'audio/')+name.split('.').pop();
      clip={body:Buffer.concat(chunks),type};
      res.setHeader('Content-Type','application/json');
      return res.end(JSON.stringify({ok:true,data:{id:fid,kind,name,type,size:clip.body.length}}));
    }
    res.setHeader('Content-Type','application/json');if(uploads===1){res.writeHead(503);return res.end(JSON.stringify({ok:false,error:'Сервер занят. Повторите отправку.'}));}return res.end(JSON.stringify({ok:true,data:{id:fid,kind:'photo',name:'фото.png',type:'image/png',size:png.length}}));}
  if(req.url.startsWith('/chat-media/'+fid)){res.setHeader('Content-Type',clip?.type||'image/png');return res.end(clip?.body||png);}
  res.setHeader('Content-Type',req.url==='/fixture.js'?'text/javascript':req.url==='/fixture.css'?'text/css':'text/html');res.end(req.url==='/fixture.js'?js:req.url==='/fixture.css'?css:'<meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script type="module" src="/fixture.js"></script>');
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
 const context=await browser.newContext({viewport:{width:390,height:844},permissions:['camera','microphone']});
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const open=async()=>{await page.getByRole('button',{name:'Прикрепить из Fit Track'}).click();await page.getByRole('button',{name:'Fit Track',exact:true}).waitFor();};
 try {
  await page.goto(`http://127.0.0.1:${server.address().port}`);await page.getByRole('textbox',{name:'Сообщение',exact:true}).waitFor();await open();
  await page.getByLabel('Фото и видео',{exact:true}).setInputFiles({name:'фото.png',mimeType:'image/png',buffer:png});
  await page.locator('.chat-media-composer img').waitFor();await page.locator('.chat-media-composer').getByRole('button',{name:'Отправить',exact:true}).click();
  await page.getByText('Сервер занят. Повторите отправку.',{exact:true}).waitFor();
  await page.evaluate(()=>{localStorage.setItem('media:offline','1');localStorage.setItem('media:hold','1')});await page.locator('.chat-media-composer').getByRole('button',{name:'Отправить',exact:true}).click();
  await page.waitForFunction(()=>localStorage.getItem('media:sent'));assert.equal(uploads,2);
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('media:sent')).attachmentId),fid);
  await page.waitForFunction(()=>Object.keys(localStorage).some(k=>k.startsWith('fit:chat-outbox:')&&JSON.parse(localStorage.getItem(k))[0]?.attachmentId));
  await page.locator('.chat-bubble:has(.chat-tick--pending) .chat-media img').waitFor();
  await page.evaluate(()=>localStorage.removeItem('media:hold'));
  await page.locator('.chat-bubble:has(.chat-tick--failed) .chat-media img').waitFor();
  await page.getByText('Не отправлено · Повторить',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>Object.keys(localStorage).some(k=>k.startsWith('fit:chat-outbox:') && localStorage[k].includes('localFile'))),false);
  await page.evaluate(()=>localStorage.removeItem('media:offline'));await page.reload();
  await page.waitForFunction(()=>!Object.keys(localStorage).some(k=>k.startsWith('fit:chat-outbox:')));
  await page.locator('.chat-media button').click();await page.locator('.chat-media img').waitFor();assert.equal(await page.locator('.chat-media a[download]').count(),1);
  await page.getByRole('button',{name:'Действия с вложением'}).click();await page.getByRole('button',{name:/Удалить/}).waitFor();await page.locator('.chat-layer__scrim').last().click({position:{x:5,y:5}});
  await open();await page.getByRole('button',{name:'Файл',exact:true}).click();assert.equal(await page.getByLabel('Любой файл').getAttribute('accept'),null);
  await page.getByLabel('Любой файл').setInputFiles({name:'план.xlsx',mimeType:'application/octet-stream',buffer:Buffer.from('PK document')});
  await page.locator('.chat-file-preview').waitFor();await page.getByRole('button',{name:'Отмена',exact:true}).click();assert.equal(uploads,2);
  await page.getByRole('button',{name:'Голос: удерживайте для записи'}).click();const round=page.getByRole('button',{name:'Кружок: удерживайте для записи'});await round.waitFor();
  const box=await round.boundingBox();await page.mouse.move(box.x+22,box.y+22);await page.mouse.down();
  await page.waitForFunction(()=>document.querySelector('.chat-record__status')?.textContent.includes('0:00'));await page.waitForTimeout(500);
  await page.mouse.move(box.x+22,box.y-80);await page.mouse.up();
  await page.getByRole('button',{name:'Отправить запись'}).waitFor();
  const portrait=page.getByRole('button',{name:'Портретный режим'});
  assert.equal(await portrait.getAttribute('aria-pressed'),'false');
  await portrait.click();assert.equal(await portrait.getAttribute('aria-pressed'),'true');
  await page.locator('.record-lens').click();
  await page.getByLabel('Пауза записи').click();
  const clock=page.locator('.record-clock'),frozen=await clock.innerText();
  await page.waitForTimeout(300);assert.equal(await clock.innerText(),frozen);
  assert.match(await page.locator('.chat-studio').evaluate(el=>getComputedStyle(el).backdropFilter),/blur/);
  await page.screenshot({path:'/tmp/586record.png'});
  await page.getByLabel('Продолжить запись',{exact:true}).click();
  await portrait.click();assert.equal(await portrait.getAttribute('aria-pressed'),'false');
  await page.getByRole('button',{name:'Отменить запись'}).click();assert.equal(uploads,2);
  const second=await round.boundingBox();await page.mouse.move(second.x+22,second.y+22);await page.mouse.down();
  await page.waitForFunction(()=>document.querySelector('.chat-record__status')?.textContent.includes('0:00'));await page.waitForTimeout(1500);await page.mouse.up();
  await page.waitForFunction(()=>!document.querySelector('.chat-media-composer') && !document.querySelector('.chat-record__status'));assert.equal(uploads,3);
  await page.waitForFunction(()=>document.querySelector('.vRound video')?.videoWidth===480);
  const roundClip=clip;
  await page.locator('.vRound button').click();
  await page.getByLabel('Скорость').click();
  assert.equal(await page.locator('.vRound video').evaluate(v=>v.playbackRate),1.5);
  await page.getByLabel('Закрыть плеер').click();
  await page.screenshot({path:'/tmp/586clip.png'});
  // Разрешение пришло после отпускания: все треки закрыты, отправки нет.
  await page.evaluate(()=>{window.realMedia=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=async c=>{const stream=await window.realMedia(c);window.lateStream=stream;await new Promise(r=>setTimeout(r,800));return stream;};});
  let rbox=await round.boundingBox();await page.mouse.move(rbox.x+22,rbox.y+22);await page.mouse.down();await page.waitForTimeout(400);await page.mouse.up();await page.waitForTimeout(1200);
  await page.getByText('Запись ещё не началась. Дождитесь индикатора записи и попробуйте снова.',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.lateStream.getTracks().every(t=>t.readyState==='ended')),true);assert.equal(uploads,3);
  await page.evaluate(()=>navigator.mediaDevices.getUserMedia=window.realMedia);
  // Сдвиг влево отменяет запись без загрузки.
  rbox=await round.boundingBox();await page.mouse.move(rbox.x+22,rbox.y+22);await page.mouse.down();await page.waitForFunction(()=>document.querySelector('.chat-record__status')?.textContent.includes('0:00'));await page.mouse.move(rbox.x-90,rbox.y+22);await page.mouse.up();await page.waitForTimeout(350);assert.equal(uploads,3);
  // Уход в фон не отправляет частную запись и освобождает устройства.
  await page.evaluate(()=>navigator.mediaDevices.getUserMedia=async c=>{const stream=await window.realMedia(c);window.backgroundStream=stream;return stream;});
  rbox=await round.boundingBox();await page.mouse.move(rbox.x+22,rbox.y+22);await page.mouse.down();await page.waitForFunction(()=>document.querySelector('.chat-record__status')?.textContent.includes('0:00'));
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));delete document.hidden;});await page.mouse.up();
  await page.waitForTimeout(350);assert.equal(uploads,3);assert.equal(await page.evaluate(()=>window.backgroundStream.getTracks().every(t=>t.readyState==='ended')),true);
  // Отказ разрешения виден пользователю и не оставляет состояние записи.
  await page.evaluate(()=>navigator.mediaDevices.getUserMedia=()=>Promise.reject(new DOMException('Denied','NotAllowedError')));
  rbox=await round.boundingBox();await page.mouse.move(rbox.x+22,rbox.y+22);await page.mouse.down();await page.waitForTimeout(450);await page.mouse.up();await page.getByText('Разрешите камеру и микрофон в настройках или прикрепите готовый файл.',{exact:true}).waitFor();assert.equal(await page.locator('.chat-record__status').count(),0);
  await page.evaluate(()=>navigator.mediaDevices.getUserMedia=window.realMedia);
  await round.click();
  const mic=page.locator('.chat-record__button'),m=await mic.boundingBox();
  await page.mouse.move(m.x+22,m.y+22);await page.mouse.down();
  await page.locator('.chat-studio.voice').waitFor();
  await page.waitForFunction(()=>document.querySelector('.record-clock')?.textContent.includes('0:00'));
  await page.waitForTimeout(1400);await page.mouse.up();
  await page.waitForFunction(()=>document.querySelector('.vVoice audio')?.readyState>=2);
  await page.locator('.vVoice button').click();
  await page.locator('.vTop [aria-label="Пауза"]').click();
  await page.screenshot({path:'/tmp/586voice.png'});
  await page.getByLabel('Закрыть плеер').click();
  await page.evaluate(()=>localStorage.setItem('media:history',JSON.stringify([
    {id:101,from:'me',text:'',at:new Date().toISOString(),card:{kind:'workout',title:'Грудь',day:'2026-10-02',sets:4,tonnage:600,minutes:1}},
    {id:102,from:'me',text:'',at:new Date().toISOString(),card:{kind:'program',title:'Ноябрь 2026',trainings:3,exercises:72}},
    {id:103,from:'them',text:'Можешь записать технику кружком?',at:new Date().toISOString()}
  ])));await page.reload();await page.getByText('Можешь записать технику кружком?',{exact:true}).waitFor();
  for(const dark of [false,true]){await page.evaluate(d=>document.documentElement.dataset.theme=d?'dark':'light',dark);await page.screenshot({path:`/tmp/ft586-thread-${dark?'dark':'light'}.png`});}
  await open();
  for(const width of [320,390])for(const dark of [false,true]){await page.setViewportSize({width,height:844});await page.evaluate(d=>document.documentElement.dataset.theme=d?'dark':'light',dark);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:`/tmp/ft586-media-${width}-${dark?'dark':'light'}.png`});}
  await page.getByRole('button',{name:'Отмена',exact:true}).click();assert.equal(uploads,4);assert.deepEqual(errors,[]);
  clip=roundClip;
  const views=[];
  page.on('request',req=>{if(req.url().includes('/chat-media/'))views.push(req.url());});
  await page.goto(new URL('?reports',page.url()).href);
  const click=name=>page.getByRole('button',{name,exact:true}).click();
  const tile=page.locator('.chat-report__tile');
  await tile.waitFor();
  for(const width of [320,390]){
    await page.setViewportSize({width,height:720});
    await page.evaluate(w=>document.documentElement.dataset.theme=w===320?'dark':'light',width);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.screenshot({path:'/tmp/ft586-report-'+width+'.png'});
    await tile.click();await click('Отмена');
  }
  assert.equal(views.length,0);
  await tile.click();await click('Открыть');
  await page.locator('video').waitFor();
  assert.ok(await page.locator('video').evaluate(v=>v.paused&&!v.autoplay));
  assert.ok(views.length > 0);
  assert.ok(views.every(url=>new URL(url).searchParams.get('reportId')==='7'));
  await click('Скрыть');assert.equal(await page.locator('video').count(),0);
  await click('Удалить сообщение');await click('Отмена');
  assert.equal(await page.evaluate(()=>localStorage.decision),undefined);
  await click('Оставить');await page.locator('dialog').getByText('Оставить',{exact:true}).click();
  await page.getByText('Новых жалоб нет').waitFor();
  assert.equal(await page.evaluate(()=>localStorage.decision),'kept');
  await page.evaluate(()=>localStorage.clear());await page.reload();
  await page.setViewportSize({width:320,height:650});
  await click('Удалить сообщение');
  const ban=page.getByRole('checkbox');
  assert.equal(await ban.isChecked(),false);
  await ban.check();await page.locator('select').selectOption('30');
  assert.ok(await page.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
  await page.screenshot({path:'/tmp/r586dialog.png'});
  await click('Удалить');
  await page.getByText('Снять запрет',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>Math.round((Date.parse(localStorage.until)-Date.now())/86400000)),30);
  await click('Снять запрет');await click('Отмена');
  await click('Снять запрет');await click('Снять');
  await page.getByText('Снять запрет',{exact:true}).waitFor({state:'detached'});
  assert.equal(await page.evaluate(()=>localStorage.decision),'removed');
  assert.deepEqual(errors,[]);
 } finally {await browser.close();await new Promise(r=>server.close(r));}
});
