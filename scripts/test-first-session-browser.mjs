import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { scheduledPlan } from '../src/program-timeline.js';
test('FT-835: выбор и предпросмотр, обе темы и узкие экраны', async () => {
 const b=await build({stdin:{contents:`import React from 'react';import {createRoot} from 'react-dom/client';import {WeeksSheet} from './src/client/PlanWeeks.jsx';import './src/styles.css';function App(){const [cfg,setCfg]=React.useState({schedule:1,startsOn:'2026-12-14',length:1,days:[1,4]});const [k,setK]=React.useState(0);return <WeeksSheet key={k} blocks={[{id:'f',title:'Функциональная',week:1,exercises:[]},{id:'s',title:'Силовая',week:1,exercises:[]}]} length={1} cfg={cfg} onClose={()=>{}} onApply={x=>{window.saved=x;setCfg({...cfg,...x.weeks});setK(k+1)}}/>};createRoot(document.getElementById('root')).render(<App/>);`,resolveDir:process.cwd(),loader:'jsx'},bundle:true,write:false,external:['/fonts/*'],define:{'import.meta.env':'{}'},outdir:'/tmp/ft835-bundle'});
 const js=b.outputFiles.find(f=>f.path.endsWith('.js')).text,css=b.outputFiles.find(f=>f.path.endsWith('.css')).text;
 const server=createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/app.js'?'text/javascript':req.url==='/app.css'?'text/css':'text/html');res.end(req.url==='/app.js'?js:req.url==='/app.css'?css:'<meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><div id="root"></div><script src="/app.js"></script>')});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({args:['--no-sandbox']});
 try{for(const width of [320,390])for(const theme of ['light','dark']){
 const page=await browser.newPage({viewport:{width,height:844}});const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.goto(`http://127.0.0.1:${server.address().port}`);await page.evaluate(t=>document.documentElement.setAttribute('data-theme',t),theme);
 await page.getByRole('radio',{name:'Силовая',exact:true}).check();
 assert.match(await page.getByRole('list',{name:'Предпросмотр порядка'}).innerText(),/Пн — Силовая\s+Чт — Функциональная/);
 await page.getByRole('button',{name:'Сохранить',exact:true}).click();
 assert.equal(await page.evaluate(()=>window.saved.weeks.firstSessionId),'s');
 assert.equal(await page.getByRole('radio',{name:'Силовая',exact:true}).isChecked(),true);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);
 await page.screenshot({path:`../.agent-desk-attachments/ft835-${width}-${theme}.png`});await page.close();
 }}finally{await browser.close();await new Promise(r=>server.close(r))}
});
