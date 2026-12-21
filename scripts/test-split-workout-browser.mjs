// Локальная демо-сборка VITE_MOCK=1, адрес vite preview в первом аргументе.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const url = new URL(process.argv[2]);
assert.ok(['127.0.0.1','localhost'].includes(url.hostname));
url.searchParams.set('mockRole','trainer');
const browser = await chromium.launch();
try {
  for (const width of [320,390]) for (const theme of ["dark","light"]) {
    const page = await browser.newPage({ viewport:{width,height:844}, isMobile:true, hasTouch:true, locale:'ru-RU', timezoneId:'UTC', colorScheme:theme, reducedMotion:width === 320 ? 'reduce' : 'no-preference' });
    page.setDefaultTimeout(45000);
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    const button = name => page.getByRole('button',{name,exact:true}).first();
    const radio = name => page.getByRole('radio',{name,exact:true});
    const snapshot = async step => {
      await page.waitForTimeout(300);
      await page.screenshot({path:'/tmp/ft831-'+width+'-'+theme+'-'+step+'.png'});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    };
    try {
      await page.goto(url.href);
      await page.clock.setFixedTime(new Date('2026-11-21T12:22:00Z'));
      await page.evaluate(()=>localStorage.setItem('auth_token_v1','demo-session'));
      await page.goto(url.href);
      await button('Расписание').click();
      await page.locator('.cal-viewpick__button').click();
      await page.getByRole('menuitemradio',{name:'Список'}).click();
      await page.evaluate(theme=>{document.documentElement.dataset.theme=theme;},theme);
      await page.locator('.cal-agenda__gap:not([disabled])').first().click();
      await button('Все · Поиск').click();
      await button('Олег + Светлана').click();
      await radio('Светлана').click();
      await radio('Вместе').click();

      await button('Записать · Олег + Светлана').click();
      const event = page.locator('.cal-agenda__item').filter({hasText:'Олег + Светлана'}).first();
      await event.click();
      await radio('Оба').click();
      await button('Начать тренировку').click();
      const people = page.locator('.split-turns__people').first();
      await people.waitFor();
      const inputs = page.locator('.split-turns .wk-set input:not([type=checkbox])');
      for (const weight of ['60','35']) {
        await inputs.nth(0).fill(weight);
        await inputs.nth(1).fill('10');
        await page.locator('.split-turns .workout__effort-btn--ok').first().click();
        await page.waitForTimeout(400);
        assert.match(await people.locator("[aria-pressed=true]").innerText(), weight === "60" ? /Светлана/ : /Олег/);
      }
      await page.evaluate(() => window.scrollTo(0,0));
      await snapshot('turns');
      assert.equal(await inputs.first().inputValue(),'60');
      await people.locator('button').nth(1).click();
      assert.equal(await inputs.first().inputValue(),'35');
      if (width === 320) assert.equal(await people.locator('button').first().evaluate(b => getComputedStyle(b).transitionDuration),'0s');
      const geometry = await people.locator('button').evaluateAll(bs => bs.map(b => { const r=b.getBoundingClientRect(); const c=b.firstChild.getBoundingClientRect(), d=b.lastChild.getBoundingClientRect(); return [r.width,r.height,Math.abs(c.left+c.right-r.left-r.right),Math.abs(c.top+d.bottom-r.top-r.bottom)]; }));
      assert.ok(geometry.every(([w,h,x,y]) => Math.abs(w-geometry[0][0])<1 && h===geometry[0][1] && h>=44 && x<2 && y<2),JSON.stringify(geometry));
      console.log(width,theme,geometry);
      assert.equal(await people.getByText(/Отдых/).count(),2);
      assert.deepEqual(errors,[]);
    } catch (err) {
      await page.screenshot({path:'/tmp/ft3err.png'});
      console.error(errors, (await page.locator('body').innerText()).slice(-500));
      throw err;
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
