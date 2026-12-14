import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

test('FT-835: выбор, смена недели и повторное открытие в обеих темах', async () => {
  const bundle = await build({
    stdin: {
      contents: `
        import React from 'react';
        import {createRoot} from 'react-dom/client';
        import {WeeksSheet,FirstSessionPicker} from './src/client/PlanWeeks.jsx';
        import {AssignForm} from './src/trainer/Library.jsx';
        import './src/styles.css';
        const multi = new URLSearchParams(location.search).has('multi');
        const continuous = new URLSearchParams(location.search).has('continuous');
        const fresh = new URLSearchParams(location.search).has('fresh');
        const blocks = continuous || fresh ? ['Верх','Низ','Верх','Низ'].map((title,i)=>({id:'b'+i,title,week:1,exercises:[]})) : [
          {id:'f',title:'Функциональная',week:1,exercises:[]},
          {id:'s',title:'Силовая',week:1,exercises:[]},
          ...(multi ? [{id:'u',title:'Верх',week:2,exercises:[]}] : [])
        ];
        function App() {
          const [cfg,setCfg] = React.useState({
            schedule:1,startsOn:'2026-12-14',length:multi?2:1,days:[1,4],
            ...(multi ? {firstSessionId:'s',startWeek:1} : {}),
            ...(continuous ? {firstSessionId:'b1',oneSession:'b1',queueAt:1,rhythmAt:1,rhythm:[1,3],rhythmDays:[[4],[1,5,7]]} : {})
          });
          const [key,setKey] = React.useState(0);
          if (new URLSearchParams(location.search).has('assign')) {
            return <AssignForm template={{id:1,title:'Программа',kind:'program',weekLength:2,blocks:[
              ...blocks.slice(0,2),{id:'u',title:'Верх',week:2,exercises:[]}
            ]}} clientRow={3} defaultMonth="Декабрь 2026" onDone={()=>{window.assigned=true}}/>;
          }
          if (new URLSearchParams(location.search).has('deleted')) {
            return <FirstSessionPicker sessions={[{key:'f',title:'Функциональная',week:1}]}
              value="deleted" onChange={()=>{}} week={1}/>;
          }
          return <WeeksSheet key={key} blocks={blocks} length={cfg.length} cfg={cfg}
            onClose={()=>{}} onApply={value=>{
              window.saved=value;
              setCfg({...value.weeks,effectiveOn:value.effectiveOn});
              setKey(key+1);
            }}/>;
        }
        createRoot(document.getElementById('root')).render(<App/>);
      `,
      resolveDir: process.cwd(), loader: 'jsx',
    },
    bundle: true, write: false, external: ['/fonts/*'],
    define: {'import.meta.env': JSON.stringify({VITE_MOCK:'1'})}, outdir: '/tmp/ft835-bundle',
    plugins: [{
      name: 'capture-assignment',
      setup(build) {
        build.onLoad({filter: /src[/\\]api\.js$/}, async ({path}) => {
          const source = await readFile(path, 'utf8');
          const signature = 'export async function apiMutate(action, params = {}, { quiet = false } = {}) {';
          assert.ok(source.includes(signature));
          return {contents: source.replace(signature, signature +
            '\nwindow.savedMutation = {action, params}; return {};'), loader: 'js'};
        });
      },
    }],
  });
  const js = bundle.outputFiles.find((file) => file.path.endsWith('.js')).text;
  const css = bundle.outputFiles.find((file) => file.path.endsWith('.css')).text;
  const server = createServer((req, res) => {
    res.setHeader('Content-Type', req.url === '/app.js' ? 'text/javascript' : req.url === '/app.css' ? 'text/css' : 'text/html');
    res.end(req.url === '/app.js' ? js : req.url === '/app.css' ? css :
      '<meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><div id="root"></div><script src="/app.js"></script>');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({args: ['--no-sandbox']});
  try {
    for (const width of [320, 390]) for (const theme of ['light', 'dark']) {
      const page = await browser.newPage({viewport: {width, height: 844}});
      const errors = [];
      page.on('pageerror', (error) => errors.push(String(error)));
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
      await page.getByRole('radio', {name: /^Силовая/}).check();
      assert.match(await page.getByLabel('Распределение по неделям').locator('.ws-rhythm-preview').first().innerText(), /Пн — Силовая\s+Чт — Функциональная/);
      await page.getByRole('button', {name: 'Сохранить', exact: true}).click();
      assert.equal(await page.evaluate(() => window.saved.weeks.firstSessionId), 's');
      assert.equal(await page.getByRole('radio', {name: /^Силовая/}).isChecked(), true);

      await page.goto(`http://127.0.0.1:${server.address().port}/?continuous=1`);
      await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
      const weeks = page.getByLabel('Распределение по неделям').locator('.ws-rhythm-preview');
      assert.deepEqual(await weeks.nth(0).locator('li').allTextContents(), ['Чт — Низ']);
      assert.deepEqual(await weeks.nth(1).locator('li').allTextContents(), ['Пн — Верх','Пт — Низ','Вс — Верх']);
      assert.deepEqual(await weeks.nth(2).locator('li').allTextContents(), ['Чт — Низ']);
      assert.equal(await page.getByRole('radio', {name: 'Всегда одно', exact:true}).count(), 0);
      await page.getByRole('button', {name:'Сохранить',exact:true}).click();
      assert.equal(await page.evaluate(()=>window.saved.weeks.oneSession), '');
      assert.equal(await page.evaluate(()=>window.saved.weeks.firstSessionId), 'b1');
      assert.deepEqual(await weeks.nth(1).locator('li').allTextContents(), ['Пн — Верх','Пт — Низ','Вс — Верх']);
      await page.getByRole('button', {name:'Больше занятий',exact:true}).click();
      assert.deepEqual(await weeks.nth(0).locator('li').allTextContents(), ['Чт — Низ','В любой день — Верх']);
      await page.getByRole('button', {name:'Меньше занятий',exact:true}).click();
      assert.deepEqual(await weeks.nth(0).locator('li').allTextContents(), ['Чт — Низ']);
      assert.deepEqual(errors, []);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.locator('.ws-first').locator('..').screenshot({path:`../.agent-desk-attachments/ft835-continuous-${width}-${theme}.png`});
      await page.goto(`http://127.0.0.1:${server.address().port}/?fresh=1`);
      await page.getByRole('radio',{name:'Низ · занятие 2',exact:true}).check();
      for (let i=0;i<3;i++) await page.getByRole('button',{name:'Меньше занятий',exact:true}).click();
      await page.getByRole('button',{name:/Чередовать$/}).click();
      await page.getByRole('radio',{name:'2-я · 1',exact:true}).click();
      for (let i=0;i<2;i++) await page.getByRole('button',{name:'Больше занятий',exact:true}).click();
      const freshWeeks = page.getByLabel('Распределение по неделям').locator('.ws-rhythm-preview');
      assert.deepEqual((await freshWeeks.nth(0).locator('li').allTextContents()).map(s=>s.split(' — ')[1]), ['Низ']);
      assert.deepEqual((await freshWeeks.nth(1).locator('li').allTextContents()).map(s=>s.split(' — ')[1]), ['Верх','Низ','Верх']);
      await page.getByRole('button',{name:'Сохранить',exact:true}).click();
      assert.deepEqual(await page.evaluate(()=>window.saved.weeks.rhythm),[1,3]);
      assert.equal(await page.evaluate(()=>window.saved.weeks.firstSessionId),'b1');
      await page.goto(`http://127.0.0.1:${server.address().port}/?assign=1`);
      await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
      await page.getByRole('radio', {name: 'Верх · занятие 3', exact: true}).check();
      await page.getByRole('button', {name:'Чередовать недели',exact:true}).click();
      await page.getByRole('radiogroup', {name:'Занятий в неделю 2',exact:true}).getByRole('radio',{name:'3',exact:true}).click();
      assert.equal(await page.getByRole('radio', {name: 'Верх · занятие 3', exact: true}).isChecked(), true);
      assert.equal(await page.getByText(/Выбранного занятия больше нет/).count(), 0);
      await page.getByRole('button', {name: 'Назначить программу', exact: true}).click();
      await page.waitForFunction(() => window.assigned === true);
      assert.equal(await page.evaluate(() => window.savedMutation.params.weeks.firstSessionAt), 2);
      assert.deepEqual(await page.evaluate(() => window.savedMutation.params.weeks.rhythm), [2,3]);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.goto(`http://127.0.0.1:${server.address().port}/?deleted=1`);
      assert.equal(await page.getByText(/Выбранного занятия больше нет/).count(), 1);
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
