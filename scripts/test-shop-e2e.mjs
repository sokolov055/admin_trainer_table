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

async function open(width, scheme = 'light') {
  const page = await browser.newPage({ viewport: { width, height: 844 }, locale: 'ru-RU', reducedMotion: 'reduce' });
  page.errors = [];
  page.on('pageerror', e => page.errors.push(e.message));
  await page.addInitScript(scheme => { localStorage.setItem('auth_token_v1', 'demo-session'); localStorage.setItem('app_theme_v1', scheme); }, scheme);
  await page.route('**/shop/img?*', route => route.fulfill({ path: join(root, 'scripts/fixtures/shop-product.webp'), contentType: 'image/webp' }));
  await page.goto(origin);
  await page.getByRole('button', { name: 'Питание', exact: true }).click();
  return page;
}
const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

for (const scheme of ['light', 'dark']) for (const width of [320, 390]) {
  test(`FT-842: товар ВкусВилла находится, подтверждается и попадает в дневник · ${width}px ${scheme}`, { timeout: 120000 }, async () => {
    const page = await open(width, scheme);
    await page.getByRole('button', { name: 'Добавить в обед', exact: true }).click();
    await page.getByLabel('Поиск продуктов и блюд').fill('творог');
    await page.getByRole('button', { name: 'Проверить: Творог 5%, 400 г · ВкусВилл', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Товар' });
    // Цифры магазина подставлены, но запись требует подтверждения клиента
    assert.match(await sheet.innerText(), /484/);
    assert.equal(await sheet.getByRole('button', { pressed: true }).count(), 2);
    await sheet.getByRole('button', { name: 'Увеличить количество' }).click();
    assert.match(await sheet.innerText(), /968/);
    await sheet.getByRole('button', { name: 'Уменьшить количество' }).click();
    await sheet.getByRole('button', { name: /МОЖАЙСКИЙ/ }).click();
    assert.match(await sheet.innerText(), /470/);
    await sheet.getByRole('button', { name: /НИКОН/ }).click();
    assert.equal(await sheet.locator('img').evaluate(img => img.complete && img.naturalWidth > 0), true);
    await sheet.getByRole('button', { name: 'Поправить цифры' }).click();
    assert.equal(await sheet.getByLabel('Ккал', { exact: true }).inputValue(), '121');
    assert.match(await sheet.innerText(), /Сверьте с упаковкой/);
    assert.ok(await noOverflow(page));
    await sheet.getByRole('button', { name: 'Поправить цифры' }).click();
    await page.screenshot({ path: join(shots, `ft842-product-${width}-${scheme}.png`) });
    await sheet.getByRole('button', { name: 'Добавить в обед · 484 ккал', exact: true }).click();
    await sheet.waitFor({ state: 'hidden' });
    assert.match(await page.locator('.nt-meal--lunch').innerText(), /Творог 5%, 400 г/);
    await page.reload();
    await page.getByRole('button', { name: 'Питание', exact: true }).click();
    await page.locator('.nt-meal--lunch').getByText(/Творог 5%, 400 г/).waitFor();
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test(`FT-842: список покупок собирается в корзину ВкусВилла · ${width}px ${scheme}`, { timeout: 120000 }, async () => {
    const page = await open(width, scheme);
    await page.getByText('Меню', { exact: true }).first().click();
    await page.getByText('На неделю', { exact: true }).first().click();
    await page.getByRole('button', { name: /Список покупок/ }).click();
    await page.getByRole('button', { name: 'Собрать корзину во ВкусВилле', exact: true }).click();
    const cart = page.getByRole('dialog', { name: 'Корзина ВкусВилла' });
    assert.match(await cart.innerText(), /передаются названия продуктов/);
    // Товары подобраны сами: есть цена и итог
    await cart.getByText(/Итого ≈/).waitFor();
    assert.match(await cart.innerText(), /₽/);
    await cart.getByRole('button', { name: /^Заменить: / }).first().click();
    await cart.getByRole('button', { name: /^Выбрать: / }).first().click();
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

for (const width of [320, 390]) {
  test(`FT-842 ревью #2: штрихкод в своём рецепте сохраняет 110 г · ${width}px`, { timeout: 120000 }, async () => {
    const page = await open(width);
    await page.getByText('Меню', { exact: true }).first().click();
    await page.getByRole('tab', { name: 'Мои блюда', exact: true }).click();
    await page.getByRole('button', { name: /Создать своё блюдо/ }).click();
    const recipe = page.getByRole('dialog', { name: 'Свой рецепт', exact: true });
    await recipe.getByRole('button', { name: 'Добавить ингредиент', exact: true }).click();
    await page.getByRole('button', { name: 'Штрихкод', exact: true }).click();
    await page.getByLabel('Цифры штрихкода').fill('4601234567893');
    await page.getByRole('button', { name: 'Найти по штрихкоду', exact: true }).click();
    await page.getByRole('button', { name: 'Проверить продукт', exact: true }).click();
    const card = page.getByRole('dialog', { name: 'Товар', exact: true });
    await card.getByRole('button', { name: 'Увеличить количество', exact: true }).click();
    await card.getByRole('button', { name: 'Использовать продукт · 110 г', exact: true }).click();
    assert.equal(await recipe.getByLabel('Граммы: Творог 5%, 400 г', { exact: true }).inputValue(), '110');
    assert.ok(await noOverflow(page));
    assert.deepEqual(page.errors, []);
    await page.screenshot({ path: join(shots, `ft842-review-recipe-${width}.png`) });
    await page.close();
  });
}
