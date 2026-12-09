import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { scheduledPlan } from '../src/program-timeline.js';
test('FT-847: историческая галочка, переход в журнал, обе темы и узкие экраны', async () => {
 const session={id:'old-session',status:'completed',title:'Грудь, трицепс',sourceBlockId:'removed',month:'Декабрь 2026',startedAt:'2026-12-09T12:00:00Z'};
 const cfg={schedule:1,startsOn:'2026-12-07',length:1,days:[5]};
 const plan=scheduledPlan({blocks:[{id:'new',title:session.title,week:1,exercises:[]}],sessions:[session],month:session.month,cfg,today:new Date(session.startedAt)});
 const b=await build({stdin:{contents:`import React from 'react';import {createRoot} from 'react-dom/client';import WeekCard from './src/client/WeekCard.jsx';import './src/styles.css';createRoot(document.getElementById('root')).render(React.createElement(WeekCard,{plan:${JSON.stringify(plan)},sel:${plan.currentIndex},cfg:${JSON.stringify(cfg)},sessions:[${JSON.stringify(session)}],onSelect:()=>{},onOpenSession:s=>{window.opened=s.id}}));`,resolveDir:process.cwd(),loader:'jsx'},bundle:true,write:false,external:['/fonts/*'],define:{'import.meta.env':'{}'},outdir:'/tmp/ft847-bundle'});
 const js=b.outputFiles.find(f=>f.path.endsWith('.js')).text,css=b.outputFiles.find(f=>f.path.endsWith('.css')).text;
 const server=createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/app.js'?'text/javascript':req.url==='/app.css'?'text/css':'text/html');res.end(req.url==='/app.js'?js:req.url==='/app.css'?css:'<meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><div id="root"></div><script src="/app.js"></script>')});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({args:['--no-sandbox']});
 try{for(const width of [320,390])for(const theme of ['light','dark']){
 const page=await browser.newPage({viewport:{width,height:844}});const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.goto(`http://127.0.0.1:${server.address().port}`);await page.evaluate(t=>document.documentElement.setAttribute('data-theme',t),theme);
 await page.getByRole('button',{name:'Грудь, трицепс — сделано, открыть занятие'}).click();assert.equal(await page.evaluate(()=>window.opened),'old-session');
 assert.match(await page.locator('.wc-ring__num').innerText(),/0\/1/);assert.match(await page.locator('.wc__history').innerText(),/Проведено за неделю: 1/);
 assert.equal(await page.locator('.wc-day').nth(2).locator('.is-done').count(),1);assert.equal(await page.locator('.wc-day').nth(4).locator('.is-done').count(),0);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);
 await page.screenshot({path:`../.agent-desk-attachments/ft847-${width}-${theme}.png`});await page.close();
 }}finally{await browser.close();await new Promise(r=>server.close(r))}
});
