import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { chromium } from 'playwright';

const ROOT = resolve(import.meta.dirname, '..');
const OUT = join(ROOT, 'dist-dishes-e2e');
const SCREENSHOTS = process.env.FT822_SCREENSHOTS_DIR ? resolve(process.env.FT822_SCREENSHOTS_DIR) : '';
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.webp': 'image/webp', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
};

let server;
let browser;
let origin;

before(async () => {
  execFileSync(process.execPath, [join(ROOT, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', OUT], {
    cwd: ROOT, env: { ...process.env, VITE_MOCK: '1' }, stdio: 'ignore',
  });
  server = createServer((req, res) => {
    const path = decodeURIComponent(req.url.split('?')[0]);
    const file = path === '/' ? join(OUT, 'index.html') : join(OUT, path);
    const target = existsSync(file) && extname(file) ? file : join(OUT, 'index.html');
    res.writeHead(200, { 'Content-Type': TYPES[extname(target)] || 'application/octet-stream' });
    res.end(readFileSync(target));
  });
  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
}, { timeout: 180000 });

after(async () => {
  if (browser) await browser.close();
  if (server) await new Promise((resolveClose) => server.close(resolveClose));
  rmSync(OUT, { recursive: true, force: true });
});

test('FT-822: список, рецепт, редактор и фото работают в мобильном браузере', async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'ru-RU', hasTouch: true, isMobile: true });
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  try {
    await page.goto(origin + '/?mockRole=trainer&mockOwnExercise=1');
    await page.evaluate(() => localStorage.setItem('auth_token_v1', 'demo-session'));
    await page.reload();
    await page.getByRole('button', { name: 'Библиотека', exact: true }).waitFor({ timeout: 15000 });
    await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
    await page.getByRole('tab', { name: 'Питание' }).click();

    await page.getByRole('radiogroup', { name: 'Блюда или продукты' }).waitFor();
    await page.locator('.plib-card').first().waitFor();
    assert.equal(await page.locator('.plib-card').count(), 3);
    assert.equal(await page.locator('.dish-levelbar').count(), 1, 'верхняя строка Блюда/Продукты');
    assert.equal(await page.locator('.dish-levelbar .plib-ib').count(), 2, 'поиск и плюс в верхней строке');
    assert.equal(await page.locator('.dish-levelbar [aria-label="Чьи записи"]').count(), 0, 'Мои/Общие ниже Блюда/Продукты');
    await page.waitForFunction(() => {
      const body = document.querySelector('main.app__body:not([hidden])');
      return body && body.scrollWidth <= body.clientWidth + 1;
    });
    if (SCREENSHOTS) { mkdirSync(SCREENSHOTS, { recursive: true }); await page.screenshot({ path: join(SCREENSHOTS, 'ft822-final-list.png'), fullPage: true }); }

    assert.equal(await page.getByRole('radio', { name: 'Рецепты' }).count(), 0);
    await page.getByRole('radio', { name: 'Продукты' }).click();
    await page.getByRole('heading', { name: 'База продуктов' }).waitFor();
    await page.getByRole('radio', { name: 'Блюда' }).click();
    await page.getByRole('button', { name: 'Выбрать', exact: true }).click();
    await page.locator('.library-selection-mode').waitFor();
    assert.equal(await page.locator('.dish-levelbar').count(), 1, 'верхний уровень Блюда/Продукты остаётся');
    assert.equal(await page.locator('.dish-levelbar .plib-ib').count(), 0, 'поиск и плюс скрыты во время выбора блюд');
    assert.equal(await page.locator('[aria-label="Чьи записи"]').count(), 0, 'scope скрыт во время выбора блюд');
    assert.equal(await page.locator('.plib-chips').count(), 0, 'фильтры скрыты во время выбора блюд');
    if (SCREENSHOTS) await page.screenshot({ path: join(SCREENSHOTS, 'ft830-nutrition-selection.png'), fullPage: true });
    const selectedRows = page.locator('.library-selectbox');
    assert.equal(await selectedRows.count(), 3);
    await selectedRows.nth(0).click();
    await selectedRows.nth(1).click();
    await page.locator('.library-selection-dock').getByRole('button', { name: 'Доступ', exact: true }).click();
    await page.getByRole('heading', { name: 'Кому открыть' }).waitFor();
    await page.locator('.library-share__row input').first().waitFor();
    await page.locator('.library-share__row input').first().check({ force: true });
    await page.getByRole('button', { name: 'Сохранить доступ', exact: true }).click();
    await page.getByRole('heading', { name: 'Кому открыть' }).waitFor({ state: 'detached' });
    await page.locator('.library-access').first().waitFor();
    assert.equal(await page.locator('.library-access').count(), 2, 'на обеих выбранных карточках виден выданный доступ');

    await page.locator('.plib-card').first().click();
    assert.equal(await page.getByRole('radiogroup', { name: 'Карточка блюда или рецепт' }).count(), 0);
    await page.getByRole('button', { name: /^Рецепт/ }).click();
    await page.getByRole('heading', { name: 'Как готовить' }).waitFor();
    if (SCREENSHOTS) await page.screenshot({ path: join(SCREENSHOTS, 'ft822-final-recipe.png'), fullPage: true });

    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await page.getByRole('button', { name: 'Выбранным тренерам', exact: true }).click();
    await page.getByRole('heading', { name: 'Кому открыть' }).waitFor();
    const choices = page.locator('.library-share__row input');
    await choices.first().waitFor();
    assert.equal(await choices.count(), 3);
    await choices.nth(1).check({ force: true });
    await page.getByRole('button', { name: 'Сохранить доступ', exact: true }).click();
    await page.getByRole('heading', { name: 'Кому открыть' }).waitFor({ state: 'detached' });
    const sharedButtonBackground = await page.locator('.library-share__button').evaluate((node) => getComputedStyle(node).backgroundColor);
    assert.notEqual(sharedButtonBackground, 'rgb(255, 255, 255)');
    const widths = await page.locator('.app__body:not([hidden])').evaluate((node) => [node.clientWidth, node.scrollWidth]);
    assert.ok(widths[1] <= widths[0] + 1, `горизонтальный сдвиг: ${widths.join(' / ')}`);

    await page.getByRole('button', { name: 'Изменить рецепт', exact: true }).click();
    await page.getByRole('heading', { name: 'Блюдо', exact: true }).waitFor();
    await page.getByRole('heading', { name: 'Рецепт', exact: true }).waitFor();
    if (SCREENSHOTS) await page.screenshot({ path: join(SCREENSHOTS, 'ft822-final-editor.png'), fullPage: true });
    const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4b50000000049454e44ae426082', 'hex');
    await page.locator('input[type=file]').setInputFiles({ name: 'dish.png', mimeType: 'image/png', buffer: png });
    await page.locator('.dish-photo-edit__pick img').waitFor({ timeout: 10000 });
    await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
    await page.getByRole('heading', { name: 'Овсянка на молоке с бананом' }).waitFor({ timeout: 10000 });

    await page.getByText('Для дневника', { exact: true }).waitFor();
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    const background = await page.locator('body').evaluate((node) => getComputedStyle(node).backgroundColor);
    assert.notEqual(background, 'rgb(255, 255, 255)');
    if (SCREENSHOTS) await page.screenshot({ path: join(SCREENSHOTS, 'ft822-final-dark.png'), fullPage: true });
    await page.reload();
    await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
    for (const pane of ['Программы', 'Тренировки', 'Упражнения', 'Тренажёры']) {
      await page.getByRole('tab', { name: pane, exact: true }).click();
      await page.getByRole('radio', { name: /^Мои/ }).click();
      await page.getByRole('button', { name: 'Выбрать', exact: true }).waitFor();
      await page.getByRole('button', { name: 'Выбрать', exact: true }).click();
      await page.locator('.library-selection-mode').waitFor();
      assert.equal(await page.locator('.library-selection-entry').count(), 0, 'вход выбора скрыт после активации');
      assert.equal(await page.locator('.plib-bar, .elib-bar, .mlib-bar').count(), 0, 'обычная строка управления скрыта');
      const row = page.locator('.library-selectbox').first();
      await row.waitFor();
      await row.click();
      await page.locator('.library-selection-dock').getByRole('button', { name: 'Доступ', exact: true }).waitFor();
      if (SCREENSHOTS && pane === 'Программы') await page.screenshot({ path: join(SCREENSHOTS, 'ft830-program-selection.png'), fullPage: true });
      await page.locator('.library-selection-dock').getByRole('button', { name: 'Отмена', exact: true }).click();
    }
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}, { timeout: 180000 });
