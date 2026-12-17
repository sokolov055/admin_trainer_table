import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {resolve,join} from 'node:path';
import {build} from 'esbuild';
import {chromium} from 'playwright';
let server,browser,origin;
before(async()=>{
 const root=resolve(import.meta.dirname,'..');
 const bundle=await build({entryPoints:[join(root,'scripts/fixtures/chat-recorder.jsx')],bundle:true,write:false,format:'esm',define:{'import.meta.env.VITE_MOCK':'"0"'}});
 server=createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/fixture.js'?'text/javascript':'text/html');res.end(req.url==='/fixture.js'?bundle.outputFiles[0].text:'<meta name="viewport" content="width=device-width,initial-scale=1"><style>.chat-record__button{touch-action:none}</style><div id="root"></div><script type="module" src="/fixture.js"></script>');});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin=`http://127.0.0.1:${server.address().port}`;browser=await chromium.launch({args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
});
after(async()=>{await browser?.close();if(server)await new Promise(r=>server.close(r));});
async function setup(mode='normal'){
 const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,permissions:['microphone','camera']});const page=await context.newPage();
 if(mode!=='real')await page.addInitScript(mode=>{
  window.events=[];window.mode=mode;window.streams=[];
  navigator.mediaDevices.getUserMedia=async()=>{const track={readyState:'live',stop(){window.events.push('track.stop');this.readyState='ended';}};const stream={getTracks:()=>[track]};window.streams.push(stream);if(window.mode==='late')await new Promise(r=>setTimeout(r,500));return stream;};
  window.MediaRecorder=class{
   static isTypeSupported(){return true;}
   constructor(stream){this.stream=stream;this.state='inactive';window.lastRecorder=this;}
   start(){this.state='recording';window.events.push('recorder.start');}
   stop(){this.state='inactive';window.events.push('recorder.stop');setTimeout(()=>{if(window.mode!=='empty'&&(window.mode==='pointer'||this.stream.getTracks().every(t=>t.readyState==='live'))){window.events.push('dataavailable');this.ondataavailable?.({data:new Blob(['head+TAIL'],{type:'audio/mp4'})});}window.events.push('onstop');this.onstop?.();},window.mode==='slow'?300:30);}
  };
 },mode);
 await page.goto(origin);const mic=page.getByRole('button',{name:'Голос: удерживайте для записи'});await mic.waitFor();return {context,page,mic};
}
async function hold(page,button){const box=await button.boundingBox();await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();return box;}
test('#1: отпускание в starting сообщает, что запись не началась, поздние треки закрыты',async()=>{
 const {context,page,mic}=await setup('late');try{await hold(page,mic);await page.waitForFunction(()=>document.querySelector('[role=status]')?.textContent.includes('Разрешение'));await page.mouse.up();await page.waitForTimeout(600);assert.equal(await page.evaluate(()=>window.recorded.length),0);assert.ok(await page.evaluate(()=>window.notices.some(n=>/не началась/.test(n))));assert.equal(await page.evaluate(()=>window.streams.every(s=>s.getTracks().every(t=>t.readyState==='ended'))),true);}finally{await context.close();}
});
test('#1: нулевой итоговый Blob даёт понятное сообщение вместо молчаливого исчезновения',async()=>{
 const {context,page,mic}=await setup('empty');try{await hold(page,mic);await page.waitForFunction(()=>window.lastRecorder?.state==='recording');await page.mouse.up();await page.waitForTimeout(100);assert.equal(await page.evaluate(()=>window.recorded.length),0);assert.ok(await page.evaluate(()=>window.notices.some(n=>/слишком короткая|не удалось записать/i.test(n))));}finally{await context.close();}
});
test('#2: короткая запись получает финальный чанк перед освобождением треков',async()=>{
 const {context,page,mic}=await setup();try{await hold(page,mic);await page.waitForFunction(()=>window.lastRecorder?.state==='recording');await page.mouse.up();await page.waitForTimeout(150);assert.deepEqual(await page.evaluate(()=>window.recorded.map(f=>f.text)),['head+TAIL']);const events=await page.evaluate(()=>window.events);assert.ok(events.indexOf('recorder.stop')<events.indexOf('track.stop'),events.join(','));assert.ok(events.indexOf('dataavailable')<events.indexOf('track.stop'),events.join(','));assert.equal(await page.evaluate(()=>window.streams.every(s=>s.getTracks().every(t=>t.readyState==='ended'))),true);}finally{await context.close();}
});
test('#3: touch — при фиксации DOM-кнопка остаётся, отмена и новая запись работают',async()=>{
 const {context,page,mic}=await setup('pointer');try{
  const cdp=await context.newCDPSession(page);const box=await mic.boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
  await mic.evaluate(e=>{window.captureButton=e;window.lost=0;e.addEventListener('lostpointercapture',()=>window.lost++);});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});await page.waitForFunction(()=>window.lastRecorder?.state==='recording');
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-90,id:1}]});await page.getByRole('button',{name:'Отправить запись'}).waitFor();
  assert.equal(await page.evaluate(()=>window.lost===0&&window.captureButton.isConnected&&window.captureButton===document.querySelector('.chat-record__button')),true);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await page.waitForFunction(()=>window.lost===1);
  await page.getByRole('button',{name:'Отменить запись'}).tap();await page.waitForTimeout(100);assert.equal(await page.evaluate(()=>window.recorded.length),0);
  await hold(page,mic);await page.waitForFunction(()=>window.lastRecorder?.state==='recording');await page.mouse.up();await page.waitForTimeout(100);assert.equal(await page.evaluate(()=>window.recorded.length),1);
 }finally{await context.close();}
});

test('#1/#2: настоящий MediaRecorder — короткий голос и 4 секунды с декодированием длительности',async()=>{
 const {context,page,mic}=await setup('real');try{
  await hold(page,mic);await page.waitForFunction(()=>document.querySelector('[role=status]')?.textContent.includes('0:00'));await page.waitForTimeout(50);await page.mouse.up();
  await page.waitForFunction(()=>window.recorded.length||window.notices.some(n=>/слишком короткая/.test(n)));
  assert.equal(await page.evaluate(()=>window.recorded.length===1?window.recorded[0].size>0:window.notices.length>0),true);
  await page.evaluate(()=>{window.recorded=[];window.notices=[];});
  await hold(page,mic);await page.waitForFunction(()=>document.querySelector('[role=status]')?.textContent.includes('0:00'));const start=Date.now();await page.waitForTimeout(4000);await page.mouse.up();
  await page.waitForFunction(()=>window.recorded.length===1);const elapsed=(Date.now()-start)/1000;
  const duration=await page.evaluate(async()=>{const audio=new AudioContext();try{return (await audio.decodeAudioData(await window.lastFile.arrayBuffer())).duration;}finally{await audio.close();}});
  assert.ok(duration>=3.5&&duration<=elapsed+.5,`длительность ${duration}, фактически ${elapsed}`);
  console.log(`Chromium: декодировано ${duration.toFixed(3)} с, удержание ${elapsed.toFixed(3)} с`);
 }finally{await context.close();}
});

test('#2: отмена при ожидании финального чанка выключает треки и не отправляет файл',async()=>{
 const {context,page,mic}=await setup('slow');try{
  await hold(page,mic);await page.waitForFunction(()=>window.lastRecorder?.state==='recording');await page.mouse.up();
  await page.getByText('Сохраняем…',{exact:true}).waitFor();await page.getByRole('button',{name:'Отменить запись'}).tap();await page.waitForTimeout(400);
  assert.equal(await page.evaluate(()=>window.recorded.length),0);assert.equal(await page.evaluate(()=>window.notices.length),0);
  assert.equal(await page.evaluate(()=>window.streams.every(s=>s.getTracks().every(t=>t.readyState==='ended'))),true);
  await page.evaluate(()=>window.mode='normal');await hold(page,mic);await page.waitForFunction(()=>window.lastRecorder?.state==='recording');await page.mouse.up();await page.waitForFunction(()=>window.recorded.length===1);
 }finally{await context.close();}
});

test('FT-586: WebView без обработки canvas сохраняет обычный кружок с камеры', async () => {
  const { context, page, mic } = await setup('real');
  try {
    await page.evaluate(() => {
      HTMLCanvasElement.prototype.captureStream = () => new MediaStream();
    });
    await mic.click();
    const round = page.getByRole('button', {name: 'Кружок: удерживайте для записи'});
    await hold(page, round);
    await page.waitForFunction(() => document.querySelector('.chat-record__status')?.textContent.includes('0:00'));
    await page.waitForTimeout(900);
    await page.mouse.up();
    await page.waitForFunction(() => window.recorded.length === 1);
    assert.equal(await page.evaluate(() => window.recorded[0].kind), 'round');
    assert.equal(await page.evaluate(() => window.lastFile.size > 0), true);
  } finally {
    await context.close();
  }
});
