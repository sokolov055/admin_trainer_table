import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
const root = fileURLToPath(new URL('..', import.meta.url)), out = join(root, 'dist-shop'), shots = join(root, '.impeccable/review');
let browser, server, origin;
before(async () => {
  execFileSync(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', out], { cwd: root, env: { ...process.env, VITE_MOCK: '1' }, stdio: 'ignore' });
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
  server = createServer((req, res) => { const name = decodeURIComponent(req.url.split('?')[0]); const file = join(out, name === '/' ? 'index.html' : name); const target = existsSync(file) && extname(file) ? file : join(out, 'index.html'); res.writeHead(200, { 'Content-Type': types[extname(target)] || 'application/octet-stream' }); res.end(readFileSync(target)); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); origin = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch();
  mkdirSync(shots, { recursive: true });
}, { timeout: 180000 });
after(async () => { await browser?.close(); if (server) await new Promise(resolve => server.close(resolve)); });

async function open(width) {
  const page = await browser.newPage({ viewport: { width, height: 844 }, locale: 'ru-RU', reducedMotion: 'reduce' });
  page.errors = [];
  page.on('pageerror', e => page.errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem('auth_token_v1', 'demo-session'));
  await page.goto(origin);
  await page.getByRole('button', { name: 'Питание', exact: true }).click();
  return page;
}
const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

for (const width of [320, 390]) {
  test(`FT-842: товар ВкусВилла находится, подтверждается и попадает в дневник · ${width}px`, { timeout: 120000 }, async () => {
    const page = await open(width);
    await page.getByRole('button', { name: 'Добавить в обед', exact: true }).click();
    await page.getByLabel('Поиск продуктов и блюд').fill('творог');
    await page.getByRole('button', { name: 'Искать во ВкусВилле', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Продукты ВкусВилла' });
    await sheet.getByRole('button', { name: 'Найти', exact: true }).click();
    await sheet.getByText('Творог 5%, 400 г · ВкусВилл').click();
    // Цифры магазина подставлены, но запись требует подтверждения клиента
    assert.equal(await sheet.getByLabel('Ккал').inputValue(), '121');
    assert.match(await sheet.innerText(), /Сверьте все цифры с упаковкой/);
    assert.ok(await noOverflow(page));
    await page.screenshot({ path: join(shots, `ft842-product-${width}.png`) });
    await sheet.getByRole('button', { name: 'Использовать продукт', exact: true }).click();
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test(`FT-842: список покупок собирается в корзину ВкусВилла · ${width}px`, { timeout: 120000 }, async () => {
    const page = await open(width);
    await page.getByText('Меню', { exact: true }).first().click();
    await page.getByText('На неделю', { exact: true }).first().click();
    await page.getByRole('button', { name: /Список покупок/ }).click();
    await page.getByRole('button', { name: 'Собрать корзину во ВкусВилле', exact: true }).click();
    const cart = page.getByRole('dialog', { name: 'Корзина ВкусВилла' });
    assert.match(await cart.innerText(), /передаются названия для поиска/);
    assert.equal(await cart.getByRole('button', { name: 'Создать ссылку на корзину' }).isDisabled(), true);
    await cart.getByRole('button', { name: 'Найти во ВкусВилле', exact: true }).click();
    await cart.getByRole('button', { name: 'Выбрать: Творог 5%, 400 г', exact: true }).click();
    await cart.getByRole('button', { name: 'Создать ссылку на корзину', exact: true }).click();
    const link = cart.getByRole('link', { name: 'Открыть корзину во ВкусВилле' });
    assert.equal(await link.getAttribute('href'), 'https://vkusvill.ru/mobile?basket&share=1');
    assert.equal(await link.getAttribute('rel'), 'noopener noreferrer');
    assert.ok(await noOverflow(page));
    await page.screenshot({ path: join(shots, `ft842-cart-${width}.png`) });
    assert.deepEqual(page.errors, []);
    await page.close();
  });
}
