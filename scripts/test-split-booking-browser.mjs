// Локальная демо-сборка VITE_MOCK=1, адрес vite preview в первом аргументе.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const url = new URL(process.argv[2]);
assert.ok(['127.0.0.1','localhost'].includes(url.hostname));
url.searchParams.set('mockRole','trainer');
const browser = await chromium.launch();
try {
  for (const width of [320,390]) for (const theme of ['light','dark']) {
    const page = await browser.newPage({ viewport:{width,height:844}, isMobile:true, hasTouch:true, locale:'ru-RU', timezoneId:'UTC', colorScheme:theme });
    page.setDefaultTimeout(20000);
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
      await snapshot('booking');
      await button('Записать · Олег + Светлана').click();
      const event = page.locator('.cal-agenda__item').filter({hasText:'Олег + Светлана'}).first();
      await event.click();
      await radio('Светлана').click();
      await snapshot('arrival');
      await button('Изменить').click();
      await page.getByLabel('Время',{exact:true}).fill('12:15');
      await button('Перенести…').click();
      await page.getByText('Исправление — неверно записал',{exact:true}).click();
      await button('Сохранить').click();
      const moved = page.locator('.cal-agenda__item').filter({hasText:'Олег + Светлана'}).filter({hasText:'12:15'});
      await moved.click();
      await button('Отменить').click();
      await page.getByText('Я (тренер)',{exact:true}).click();
      await button('Отменить занятие').click();
      await moved.waitFor({state:'detached'});
      // После отмены создаём новую запись и действительно запускаем журнал.
      await page.locator('.cal-agenda__gap:not([disabled])').first().click();
      await button('Все · Поиск').click();
      await button('Олег + Светлана').click();
      await button('Записать · Олег + Светлана').click();
      await event.click();
      await radio('Светлана').click();
      await button('Начать тренировку').click();
      await page.getByText('Светлана · 1', { exact: true }).first().waitFor();
      assert.equal(await page.getByText(/^Олег · [123]$/).count(), 0);
      assert.deepEqual(errors,[]);
      console.log(width,theme,'OK');
    } catch (err) {
      await page.screenshot({path:'/tmp/831-error.png'});
      console.error(errors, (await page.locator('body').innerText()).slice(-500));
      throw err;
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
