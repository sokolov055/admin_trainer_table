// Локальная демо-сборка VITE_MOCK=1, адрес vite preview в первом аргументе.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const url = new URL(process.argv[2]);
const shots = process.argv[3] || '/tmp';
assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname));
url.searchParams.set('mockRole', 'trainer');
const browser = await chromium.launch();
try {
  for (const width of [320, 390]) for (const theme of ['light', 'dark']) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true,
      locale: 'ru-RU', timezoneId: 'UTC', colorScheme: theme, reducedMotion: width === 320 ? 'reduce' : 'no-preference' });
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    const dialog = page.getByRole('dialog');
    const button = (name, area = page) => area.getByRole('button', { name, exact: true }).first();
    // Лист снимает свою запись «назад» чуть позже ухода с экрана
    const leave = async () => {
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'detached' });
      await page.waitForTimeout(300);
    };
    const paint = () => page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    const check = async (step) => {
      await page.waitForTimeout(450);
      await page.screenshot({ path: shots + '/ft831-5-' + width + '-' + theme + '-' + step + '.png' });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), step);
      const bad = await page.locator('.split-end button, .split-end summary, .split-link').evaluateAll((els) => els.filter((b) => {
        const box = b.getBoundingClientRect();
        if (!box.width) return false;
        if (box.height < 44 || b.scrollWidth > b.clientWidth) return true;
        if (!b.classList.contains('button')) return false;
        const range = document.createRange();
        range.selectNodeContents(b);
        const text = range.getBoundingClientRect();
        return Math.abs(text.left + text.right - box.left - box.right) > 4 || Math.abs(text.top + text.bottom - box.top - box.bottom) > 4;
      }).map((b) => b.textContent));
      assert.deepEqual(bad, [], step);
    };
    try {
      await page.goto(url.href);
      await page.clock.setFixedTime(new Date('2026-11-21T12:22:00Z'));
      await page.evaluate(() => localStorage.setItem('auth_token_v1', 'demo-session'));
      await page.goto(url.href);
      await page.getByRole('tab', { name: /^Сплиты · / }).click();
      await paint();
      await page.locator('.split-group .item').filter({ hasText: 'Светлана' }).first().click();
      // Будущая запись не даёт закрыть пару: отмена открывается отсюда же
      await page.locator('.home-next .split-actions').getByText('Записать', { exact: true }).click();
      await dialog.getByRole('button', { name: 'Записать', exact: true }).click();
      await button('Завершить сплит').scrollIntoViewIfNeeded();
      await check('card');
      await button('История пары').click();
      await dialog.locator('summary').first().click();
      await dialog.getByText('Только Светлана', { exact: true }).waitFor();
      await check('history');
      await leave();
      await button('Завершить сплит').click();
      await button('К отмене записи', dialog).waitFor();
      assert.equal(await dialog.getByRole('button', { name: 'Завершить сплит', exact: true }).count(), 0);
      await check('booking');
      await button('К отмене записи', dialog).click();
      await page.getByRole('radio', { name: 'Тренер', exact: true }).click();
      await button('Отменить занятие').click();
      await button('Завершить сплит', dialog).waitFor();
      await check('confirm');
      await button('Завершить сплит', dialog).click();
      await dialog.getByText(/^Сплит завершён/).waitFor();
      // Лист с архивом переживает перечитывание карточки без splitOf
      await page.locator('.split-end__actions').waitFor({ state: 'detached' });
      await check('archive');
      await button('Олег', dialog).click();
      await dialog.waitFor({ state: 'detached' });
      await page.getByRole('heading', { name: 'Олег', exact: true }).waitFor();
      await button('Результаты в сплите').click();
      await dialog.locator('summary').first().click();
      await dialog.getByText('Жим ногами').waitFor();
      assert.equal(await dialog.getByText(/Светлана|Тяга верхнего/).count(), 0);
      await check('results');
      await leave();
      await button('К списку').click();
      await page.getByRole('tab', { name: /^Сплиты/ }).click();
      await button('Архив сплитов · 1').click();
      await dialog.getByRole('button', { name: /^Олег \+ Светлана/ }).click();
      await dialog.getByText(/^Сплит завершён/).waitFor();
      await check('list');
      assert.deepEqual(errors, []);
      console.log(width, theme, 'OK');
    } catch (err) {
      await page.screenshot({ path: '/tmp/831-5-error.png' });
      console.error(errors, (await page.locator('body').innerText()).slice(-700));
      throw err;
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
