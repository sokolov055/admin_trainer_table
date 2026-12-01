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
 b.onResolve({filter:/api\.js$/},args=>/Chat(Thread|List)\.jsx$/.test(args.importer)?{path:'transport',namespace:'media'}:undefined);
 b.onLoad({filter:/.*/,namespace:'media'},()=>({contents:`
 export async function apiOnce(action,p={}) {
  if(action==='chat.send') {
   localStorage.setItem('media:sent',JSON.stringify(p));
   if(localStorage.getItem('media:offline'))throw Object.assign(new Error('Нет связи'),{code:408});
   const message={id:100,from:'me',text:p.text,localId:p.localId,at:new Date().toISOString(),attachment:p.attachmentId?{id:p.attachmentId,name:'фото.png',kind:'photo',size:68,type:'image/png'}:undefined};
   localStorage.setItem('media:history',JSON.stringify([message]));return {message};
  }
  return {enabled:true,rev:1,messages:JSON.parse(localStorage.getItem('media:history')||'[]'),readUpTo:0,peer:{},prefs:{},chats:[]};
 }
 export async function apiWait(){await new Promise(r=>setTimeout(r,100));return {same:true};}
 `}));
 }}]});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).text,css=bundle.outputFiles.find(f=>f.path.endsWith('.css'))?.text||'';
 let uploads=0;
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j5l8AAAAASUVORK5CYII=','base64'),fid='a'.repeat(32);
 const server=createServer(async(req,res)=>{
  if(req.url.startsWith('/config.json')){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({apiUrl:`http://127.0.0.1:${server.address().port}`}));}
  if(req.url.startsWith('/chat-media/upload')){uploads++;for await(const chunk of req){};res.setHeader('Content-Type','application/json');if(uploads===1){res.writeHead(503);return res.end(JSON.stringify({ok:false,error:'Сервер занят. Повторите отправку.'}));}return res.end(JSON.stringify({ok:true,data:{id:fid,kind:'photo',name:'фото.png',type:'image/png',size:png.length}}));}
  if(req.url.startsWith('/chat-media/'+fid)){res.setHeader('Content-Type','image/png');return res.end(png);}
  res.setHeader('Content-Type',req.url==='/fixture.js'?'text/javascript':req.url==='/fixture.css'?'text/css':'text/html');res.end(req.url==='/fixture.js'?js:req.url==='/fixture.css'?css:'<meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script type="module" src="/fixture.js"></script>');
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
 const context=await browser.newContext({viewport:{width:390,height:844},permissions:['camera','microphone']});
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const open=async()=>{await page.getByRole('button',{name:'Прикрепить из Fit Track'}).click();await page.getByRole('button',{name:'Из Fit Track',exact:true}).waitFor();};
 try {
  await page.goto(`http://127.0.0.1:${server.address().port}`);await page.getByRole('textbox',{name:'Сообщение',exact:true}).waitFor();await open();
  await page.getByLabel('Фото',{exact:true}).setInputFiles({name:'фото.png',mimeType:'image/png',buffer:png});
  await page.locator('.chat-media-composer img').waitFor();await page.locator('.chat-media-composer').getByRole('button',{name:'Отправить',exact:true}).click();
  await page.getByText('Сервер занят. Повторите отправку.',{exact:true}).waitFor();
  await page.evaluate(()=>localStorage.setItem('media:offline','1'));await page.locator('.chat-media-composer').getByRole('button',{name:'Отправить',exact:true}).click();
  await page.waitForFunction(()=>localStorage.getItem('media:sent'));assert.equal(uploads,2);
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('media:sent')).attachmentId),fid);
  await page.waitForFunction(()=>Object.keys(localStorage).some(k=>k.startsWith('fit:chat-outbox:')&&JSON.parse(localStorage.getItem(k))[0]?.attachmentId));
  await page.evaluate(()=>localStorage.removeItem('media:offline'));await page.reload();
  await page.waitForFunction(()=>!Object.keys(localStorage).some(k=>k.startsWith('fit:chat-outbox:')));
  await page.locator('.chat-media button').click();await page.locator('.chat-media img').waitFor();assert.equal(await page.locator('.chat-media a[download]').count(),1);
  await page.getByRole('button',{name:'Действия с вложением'}).click();await page.getByRole('button',{name:/Удалить/}).waitFor();await page.locator('.chat-layer__scrim').last().click({position:{x:5,y:5}});
  await open();await page.getByRole('button',{name:'Записать кружок · до 1 минуты'}).click();await page.getByRole('button',{name:'Остановить запись'}).waitFor();
  await page.waitForTimeout(1200);await page.getByRole('button',{name:'Остановить запись'}).click();await page.locator('.chat-media-composer').getByRole('button',{name:'Отправить',exact:true}).waitFor();assert.equal(await page.locator('.chat-media__round').count(),1);
  for(const width of [320,390])for(const dark of [false,true]){await page.setViewportSize({width,height:844});await page.evaluate(d=>document.documentElement.dataset.theme=d?'dark':'light',dark);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:`/tmp/ft586-media-${width}-${dark?'dark':'light'}.png`});}
  await page.getByRole('button',{name:'Отмена',exact:true}).click();assert.equal(uploads,2);assert.deepEqual(errors,[]);
 } finally {await browser.close();await new Promise(r=>server.close(r));}
});
