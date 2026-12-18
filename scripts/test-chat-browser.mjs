import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join, extname, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
import { build } from 'esbuild';

test('FT-586: черновик, восстановленная очередь и разделение ролей в настоящем чате', async () => {
  const root = resolve(import.meta.dirname, '..');
  const out = join(root, 'dist-chat-test');
  execFileSync(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', out], {
    cwd: root, env: { ...process.env, VITE_MOCK: '1' }, stdio: 'pipe',
  });
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
  const server = createServer((req, res) => {
    const file = join(out, decodeURIComponent(req.url.split('?')[0]));
    const target = existsSync(file) && extname(file) ? file : join(out, 'index.html');
    res.writeHead(200, { 'Content-Type': types[extname(target)] || 'application/octet-stream' });
    res.end(readFileSync(target));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    await page.goto(origin);
    await page.evaluate(() => {
      localStorage.setItem('auth_token_v1', 'demo-session');
      localStorage.setItem('fit:chat-draft:mine', 'Чужой старый черновик');
      localStorage.setItem('fit:chat-outbox:mine', JSON.stringify([{ localId: 'old', text: 'Чужая старая очередь' }]));
    });
    await page.reload();
    await page.locator('.chat-card').waitFor();
    assert.equal(await page.locator('.chat-entry').count(), 0);
    for (const tab of ['Тренировки', 'Прогресс']) {
      await page.locator('.tabbar').getByText(tab,{exact:true}).click();
      assert.equal(await page.locator('.tabbar__action .tabbar__badge').innerText(), '1');
    }
    await page.locator('.tabbar__action').click();
    assert.equal(await page.locator('.quick-tile .tabbar__badge').innerText(), '1');
    await page.locator('.quick-tile').filter({hasText:'Написать тренеру'}).click();
    const field = page.getByRole('textbox', { name: 'Сообщение', exact: true });
    await field.waitFor();
    assert.equal(await field.inputValue(), '');
    await field.fill('Личный черновик FT-586');
    await page.waitForFunction(() => Object.keys(localStorage).some(k => k.startsWith('fit:chat-draft:[')));
    const id = await page.evaluate(() => Object.keys(localStorage).find(k => k.startsWith('fit:chat-draft:[')).slice('fit:chat-draft:'.length));
    await page.reload();
    await page.locator('.chat-card .chat-line').click();
    await field.waitFor();
    assert.equal(await field.inputValue(), 'Личный черновик FT-586');
    await page.evaluate(id => localStorage.setItem('fit:chat-outbox:' + id, JSON.stringify([
      { localId: 'recover-586', text: 'Очередь после перезапуска FT-586', at: new Date().toISOString(), from: 'me' },
    ])), id);
    await page.reload();
    await page.locator('.chat-card .chat-line').click();
    await page.waitForFunction(id => !localStorage.getItem('fit:chat-outbox:' + id), id);
    assert.equal(await page.locator('.chat-bubble__text').filter({ hasText: 'Очередь после перезапуска FT-586' }).count(), 1);
    assert.equal(await page.getByText('Чужая старая очередь', { exact: true }).count(), 0);
    await page.goto(origin + '/?mockRole=trainer');
    await page.getByRole('button', { name: /Чаты/ }).last().click();
    await page.locator('.chat-line').first().click();
    await field.waitFor();
    assert.equal(await field.inputValue(), '', 'тренер не видит черновик клиента');
    // У клиента и коллеги может совпадать числовой ID. История и черновики разные.
    const settings = page.locator('button[aria-label="Настройки чата"]');
    await settings.click();
    await page.getByText('Правила и помощь', {exact:true}).click();
    await page.getByText('Как подать жалобу', {exact:true}).click();
    await page.getByText('Назад к настройкам').click();
    await page.getByText('Ограничить сообщения клиента',{exact:true}).click();
    await page.getByRole('button',{name:'Ограничить',exact:true}).click();
    await page.getByText('Входящие сообщения ограничены.').waitFor();
    await settings.click();
    await page.getByText('Снять ограничение',{exact:true}).click();
    await page.getByText('Снова получать сообщения?').waitFor();
    await page.getByRole('button',{name:'Снять ограничение',exact:true}).click();
    await page.getByText('Входящие сообщения снова доставляются.').waitFor();
    await field.fill('Только для клиента');
    await page.locator('.chat__head [aria-label="Назад"]').click();
    await page.locator('.chat-list').getByText('Тренеры', {exact:true}).click();
    await page.getByPlaceholder('Поиск тренера по имени').fill('орлов');
    await page.locator('.chat-line').filter({hasText:'Алина Орлова'}).click();
    await page.getByText('Начните личную переписку.', {exact:false}).waitFor();
    assert.equal(await field.inputValue(), '');
    assert.equal(await page.locator('.chat-bubble').count(), 0);
    await field.fill('Привет коллеге');
    await page.locator('.chat__send').click();
    await page.locator('.chat-bubble__text').filter({hasText:'Привет коллеге'}).waitFor();
    await page.locator('.chat__head [aria-label="Назад"]').click();
    await page.locator('.chat-line').filter({hasText:'Привет коллеге'}).click();
    await page.locator('.chat-bubble__text').filter({hasText:'Привет коллеге'}).waitFor();
    await page.locator('.chat__head [aria-label="Назад"]').click();
    await page.locator('.chat-list').getByText('Клиенты', {exact:true}).click();
    await page.locator('.chat-line').filter({hasText:'Анна К.'}).click();
    assert.equal(await field.inputValue(), 'Только для клиента');
    await page.goto(origin + '/?mockRole=trainer&tab=chats&peer=2');
    await page.locator('.chat__who strong').filter({hasText:'Алина Орлова'}).waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await new Promise(r => server.close(r));
  }
});

test('FT-586 ревью: f → u сохраняет чат; 408/401 повторяются, 403 не повторяется после reload/online', async () => {
  const root = resolve(import.meta.dirname, '..');
  // Подменяем только транспорт ChatThread/ChatList. Компоненты, метки и хранилище настоящие.
  const bundle = await build({
    entryPoints: [join(root, 'scripts/fixtures/chat-review.jsx')], bundle: true, write: false,
    outdir: 'fixture', format: 'esm', loader: { '.woff2': 'dataurl', '.svg': 'dataurl', '.png': 'dataurl' },
    define: { 'import.meta.env.VITE_MOCK': '"0"' },
    plugins: [{ name: 'chat-review-transport', setup(b) {
      b.onResolve({ filter: /^\/fonts\// }, args => ({ path: join(root, 'public', args.path) }));
      b.onResolve({ filter: /api\.js$/ }, args => /Chat(Thread|List)\.jsx$/.test(args.importer) ? { path: 'transport', namespace: 'review' } : undefined);
      b.onLoad({ filter: /.*/, namespace: 'review' }, () => ({ contents: `
        const consent={revision:'test',direct:false,peers:false,directory:false,textOnly:true,displayName:'Антон'};
        export async function apiOnce(action,p) {
          if(location.search && action==='chat.list')return {enabled:true,chats:[],directory:true,unread:0,consent:{...consent}};
          if(action==='chat.consent'){
            if(p.version!=='test')throw Error('Редакция');
            consent[p.purpose]=p.on;
            if(p.purpose==='peers'&&!p.on)consent.directory=false;
            return {consent:{...consent}};
          }
          if(action==='chat.send') {
            localStorage.setItem('review:requests', String(Number(localStorage.getItem('review:requests')||0)+1));
            throw Object.assign(new Error('Сообщения ограничены.'), {code:Number(localStorage.getItem('review:code')||503)});
          }
          if(action==='chat.list')return {enabled:true,chats:[],unread:0};
          return {rev:1,messages:[],more:false,peer:{},myReadUpTo:0,readUpTo:0};
        }
        export async function apiWait(){return new Promise(()=>{});}
      ` }));
    } }],
  });
  const js = bundle.outputFiles.find(f => f.path.endsWith('.js')).text;
  const css = bundle.outputFiles.find(f => f.path.endsWith('.css'))?.text || '';
  const server = createServer((req,res) => {
    res.setHeader('Content-Type', req.url === '/fixture.js' ? 'text/javascript' : req.url === '/fixture.css' ? 'text/css' : 'text/html');
    res.end(req.url === '/fixture.js' ? js : req.url === '/fixture.css' ? css : '<link rel="stylesheet" href="/fixture.css"><div id="root"></div><script type="module" src="/fixture.js"></script>');
  });
  await new Promise(r => server.listen(0,'127.0.0.1',r));
  const browser = await chromium.launch();
  const p = await browser.newPage({ viewport: {width:390,height:844} });
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  try {
    await p.goto(`http://127.0.0.1:${server.address().port}`);
    await p.waitForFunction(()=>window.review);
    const oldId=await p.evaluate(()=>{
      const id=window.review.id();
      window.review.saveOutbox(id,[{localId:'keep-me',text:'Очередь временной метки',at:new Date().toISOString(),from:'me'}]);
      return id;
    });
    await p.getByRole('button',{name:'Открыть чат',exact:true}).click();
    const field=p.getByRole('textbox',{name:'Сообщение',exact:true});
    await field.fill('Черновик временной метки');
    await p.waitForFunction(()=>Number(localStorage.getItem('review:requests'))===1);
    await p.evaluate(()=>window.review.changeMe({role:'client',email:'old@example.test',name:'Анна',accountId:'account-one'}));
    await p.getByRole('button',{name:'Открыть чат',exact:true}).waitFor();
    const id=await p.evaluate(()=>window.review.id());
    assert.notEqual(id,oldId);
    assert.equal(await p.evaluate(id=>localStorage.getItem('fit:chat-draft:'+id),id),'Черновик временной метки');
    assert.equal(await p.evaluate(id=>JSON.parse(localStorage.getItem('fit:chat-outbox:'+id))[0].localId,id),'keep-me');
    await p.getByRole('button',{name:'Открыть чат',exact:true}).click();
    assert.equal(await field.inputValue(),'Черновик временной метки');
    await p.waitForFunction(()=>Number(localStorage.getItem('review:requests'))===2);
    for (const code of [408, 401]) {
      await p.evaluate(code=>localStorage.setItem('review:code',String(code)),code);
      let before=await p.evaluate(()=>Number(localStorage.getItem('review:requests')));
      await p.getByRole('button',{name:'Не отправлено · Повторить',exact:true}).click();
      await p.waitForFunction(({id,before})=>Number(localStorage.getItem('review:requests'))===before+1
        && JSON.parse(localStorage.getItem('fit:chat-outbox:'+id))[0].rejected===false,{id,before});
      before+=1;
      await p.evaluate(()=>window.dispatchEvent(new Event('online')));
      await p.waitForFunction(n=>Number(localStorage.getItem('review:requests'))===n+1,before);
      before+=1;
      await p.reload();
      await p.getByRole('button',{name:'Открыть чат',exact:true}).click();
      await p.waitForFunction(n=>Number(localStorage.getItem('review:requests'))===n+1,before);
      await p.getByRole('button',{name:'Не отправлено · Повторить',exact:true}).waitFor();
    }
    await p.evaluate(()=>localStorage.setItem('review:code','403'));
    await p.getByRole('button',{name:'Не отправлено · Повторить',exact:true}).click();
    await p.waitForFunction(id=>JSON.parse(localStorage.getItem('fit:chat-outbox:'+id))[0].rejected===true,id);
    const count=await p.evaluate(()=>Number(localStorage.getItem('review:requests')));
    await p.reload();
    await p.getByRole('button',{name:'Открыть чат',exact:true}).click();
    await p.getByText('Автоматического повтора не будет.',{exact:false}).waitFor();
    await p.evaluate(()=>window.dispatchEvent(new Event('online')));
    await p.waitForTimeout(200);
    assert.equal(await p.evaluate(()=>Number(localStorage.getItem('review:requests'))),count);
    await p.getByRole('button',{name:'Не отправлено · Повторить',exact:true}).click();
    await p.waitForFunction(n=>Number(localStorage.getItem('review:requests'))===n+1,count);
    await p.getByRole('button',{name:'Убрать из очереди',exact:true}).click();
    await p.waitForFunction(id=>!localStorage.getItem('fit:chat-outbox:'+id),id);
    await p.reload();
    await p.waitForFunction(()=>window.review);
    await p.evaluate(()=>{
      window.review.setToken('different-session');
      window.review.changeMe({role:'client',email:'other@example.test',name:'Борис',accountId:'account-two'});
    });
    await p.getByRole('button',{name:'Открыть чат',exact:true}).click();
    await field.waitFor();
    assert.equal(await field.inputValue(),'','чужой аккаунт не получает черновик');
    p.setDefaultTimeout(5000);
    const tap=name=>p.getByRole('button',{name,exact:true}).click();
    for(const width of [320,390]){
      await p.setViewportSize({width,height:760});
      await p.goto('http://127.0.0.1:'+server.address().port+'/?client');
      await p.evaluate(w=>document.documentElement.dataset.theme=w===320?'dark':'light',width);
      await tap('Открыть чат');
      await p.locator('.chat-consent').waitFor();
      assert.ok(await p.getByText('Продолжить',{exact:true}).isDisabled());
      await p.screenshot({path:'/tmp/consent-client-'+width+'.png',animations:'disabled',fullPage:true});
      await tap('Пока без чата');await tap('Открыть чат');
      await p.getByRole('checkbox').check();await tap('Продолжить');await field.waitFor();
      assert.equal(await p.locator('.chat__attach').count(),0);
      await tap('Настройки чата');await tap('Настройки переписки');await tap('Отозвать согласие');
      await tap('Отмена');await tap('Отозвать согласие');await tap('Отозвать согласие');
      await tap('Открыть чат');await p.locator('.chat-consent').waitFor();
      await p.goto('http://127.0.0.1:'+server.address().port+'/?trainer');
      await p.getByRole('checkbox').check();await tap('Продолжить');
      await p.getByText('Настройки переписки',{exact:true}).waitFor();
      await p.getByText('Тренеры',{exact:true}).click();
      await p.getByRole('checkbox').check();await tap('Продолжить');
      await p.getByText('Показать меня',{exact:true}).waitFor();
      assert.equal(await p.getByRole('checkbox').isChecked(),false);
      await p.screenshot({path:'/tmp/consent-directory-'+width+'.png',animations:'disabled',fullPage:true});
      await p.getByRole('checkbox').check();await tap('Показать меня');
      await tap('Вы в каталоге · Настройки');await tap('Имя в каталоге');await tap('Скрыть меня из каталога');
      await tap('Имя скрыто · Настройки');await tap('Отозвать согласие');await tap('Отозвать согласие');
      await p.getByRole('checkbox').waitFor();
    }
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); await new Promise(r=>server.close(r)); }
});
