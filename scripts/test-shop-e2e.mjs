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
  await page.route('**/shop/img?*', route => route.fulfill({ path: join(root, decodeURIComponent(route.request().url()).includes('186f701b') ? 'scripts/fixtures/shop-product-2.webp' : 'scripts/fixtures/shop-product.webp'), contentType: 'image/webp' }));
  await page.context().route('https://vkusvill.ru/**', route => route.fulfill({ body: '<html>Корзина магазина</html>', contentType: 'text/html' }));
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
    assert.equal(await sheet.getByRole('button', { pressed: true }).count(), 3);
    const oldPhoto = await sheet.locator('img').getAttribute('src');
    await sheet.getByRole('button', { name: 'Следующее фото товара' }).click();
    await page.waitForFunction(old => { const img = document.querySelector('.nt-product-photo img'); return img && img.src !== old && img.complete && img.naturalWidth > 0; }, oldPhoto);
    const nextPhoto = await sheet.locator('img').getAttribute('src');
    await sheet.getByRole('button', { name: 'Увеличить количество' }).click();
    assert.match(await sheet.innerText(), /968/);
    await sheet.getByRole('button', { name: 'Уменьшить количество' }).click();
    await sheet.getByRole('button', { name: /МОЖАЙСКИЙ/ }).click();
    assert.match(await sheet.innerText(), /470/);
    assert.equal(await sheet.locator('img').getAttribute('src'), nextPhoto);
    await sheet.getByRole('button', { name: /НИКОН/ }).click();
    assert.equal(await sheet.locator('img').evaluate(img => img.complete && img.naturalWidth > 0), true);
    await sheet.getByRole('button', { name: 'Поправить цифры' }).click();
    assert.equal(await sheet.getByLabel('Ккал', { exact: true }).inputValue(), '121');
    assert.match(await sheet.innerText(), /Сверьте с упаковкой/);
    assert.ok(await noOverflow(page));
    await sheet.getByRole('button', { name: 'Поправить цифры' }).click();
    await page.screenshot({ animations: 'disabled', path: join(shots, `ft842-product-${width}-${scheme}.png`) });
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
    if (width === 390 && scheme === 'dark') await page.emulateMedia({ reducedMotion: 'no-preference' });
    try {
    await page.getByText('Меню', { exact: true }).first().click();
    await page.getByText('Неделя', { exact: true }).first().click();
    await page.getByRole('button', { name: /Список покупок/ }).click();
    await page.setViewportSize({ width, height: 568 });
    const shoppingAction = page.getByRole('button', { name: 'Собрать корзину во ВкусВилле', exact: true });
    await shoppingAction.click({ trial: true });
    const shoppingBox = await shoppingAction.boundingBox();
    assert.ok(shoppingBox.y >= 0 && shoppingBox.y + shoppingBox.height <= 568);
    await page.screenshot({ animations: 'disabled', path: join(shots, `ft842-shopping-${width}-${scheme}.png`) });
    await shoppingAction.click();
    const cart = page.getByRole('dialog', { name: 'Корзина ВкусВилла' });
    await cart.locator('.nt-cart-row').first().waitFor();
    await page.waitForFunction(() => ![...document.querySelectorAll('.nt-cart-missing')].some(x => x.textContent.includes('Ищем…')));
    assert.match(await cart.innerText(), /Передаём только список товаров/);
    const initialRow = cart.locator('.nt-cart-row').first();
    await initialRow.getByRole('button', { name: /^Увеличить:/ }).click();
    const expectedQuantity = Number(await initialRow.locator('.nt-cart-step>b').innerText()) * 2;
    await cart.getByRole('button', { name: /^Заменить: / }).first().click();
    const alternatives = page.getByRole('dialog', { name: /^Заменить: / });
    await alternatives.getByRole('button', { name: 'Выбрать: Творог зернёный, 200 г', exact: true }).waitFor();
    await page.screenshot({ animations: 'disabled', path: join(shots, `ft842-alternatives-${width}-${scheme}.png`) });
    await alternatives.getByRole('button', { name: 'Выбрать: Творог зернёный, 200 г', exact: true }).click();
    await alternatives.waitFor({ state: 'hidden' });
    const row = cart.locator('.nt-cart-row').first();
    assert.equal(Number(await row.locator('.nt-cart-step>b').innerText()), expectedQuantity);
    const box = await row.locator('.nt-cart-main').boundingBox();
    await page.mouse.move(box.x + box.width - 8, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 8, box.y + box.height / 2, { steps: 12 });
    await page.mouse.up();
    await cart.getByRole('button', { name: 'Вернуть', exact: true }).click();
    assert.match(await row.innerText(), /Творог зернёный/);
    const summary = await cart.locator('.nt-cart-summary>strong').innerText();
    await row.getByRole('button', { name: /^Увеличить:/ }).click();
    assert.notEqual(await cart.locator('.nt-cart-summary>strong').innerText(), summary);
    await row.getByRole('button', { name: /^Уменьшить:/ }).click();
    assert.equal(await cart.locator('.nt-cart-summary>strong').innerText(), summary);
    await row.dispatchEvent('contextmenu');
    await page.getByRole('dialog', { name: 'Творог зернёный, 200 г', exact: true }).getByRole('button', { name: 'Убрать', exact: true }).click();
    await cart.getByRole('button', { name: 'Вернуть', exact: true }).click();
    await page.setViewportSize({ width, height: 568 });
    const openCart = cart.getByRole('button', { name: /^Открыть во ВкусВилле/ });
    const actionBox = await openCart.boundingBox();
    assert.ok(actionBox.y >= 0 && actionBox.y + actionBox.height <= 568);
    assert.ok(await noOverflow(page));
    await page.screenshot({ animations: 'disabled', path: join(shots, `ft842-cart-${width}-${scheme}.png`) });
    const popupPromise = page.waitForEvent('popup');
    await openCart.click();
    const popup = await popupPromise;
    await popup.waitForURL('https://vkusvill.ru/mobile?basket&share=1');
    await popup.close();
    // Блокировка всплывающего окна: ссылка остаётся в запасном листе.
    await page.evaluate(() => { window.__shopOpen = window.open; window.open = () => null; });
    await openCart.click();
    const fallback = page.getByRole('dialog', { name: 'Корзина готова', exact: true });
    await fallback.waitFor();
    assert.equal(await fallback.getByRole('button', { name: 'Открыть в приложении ВкусВилл', exact: true }).count(), 0, 'веб не обещает открыть приложение');
    assert.equal(await fallback.getByRole('button', { name: 'Открыть в браузере', exact: true }).count(), 1);
    assert.equal(await fallback.getByText('Разрешите открытие новой вкладки и повторите.', { exact: true }).count(), 1, 'ошибка показана в запасном листе');
    assert.equal(await cart.locator('.nt-cart-content').getByText('Разрешите открытие новой вкладки и повторите.', { exact: true }).count(), 0, 'ошибка не дублируется в основной корзине');
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await fallback.getByRole('button', { name: 'Скопировать ссылку', exact: true }).click();
    await fallback.getByRole('status').filter({ hasText: 'Скопировано' }).waitFor();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'https://vkusvill.ru/mobile?basket&share=1');
    assert.ok(await noOverflow(page));
    await page.screenshot({ animations: 'disabled', path: join(shots, `ft842-open-${width}-${scheme}.png`) });
    await page.evaluate(() => { window.open = window.__shopOpen; });
    const browserPopupPromise = page.context().waitForEvent('page');
    await fallback.getByRole('button', { name: 'Открыть в браузере', exact: true }).click();
    const browserPopup = await browserPopupPromise;
    await browserPopup.waitForURL('https://vkusvill.ru/mobile?basket&share=1');
    assert.equal(await browserPopup.evaluate(() => window.opener), null);
    await browserPopup.close();
    await fallback.getByRole('button', { name: 'Закрыть', exact: true }).click();
    await fallback.waitFor({ state: 'hidden' });
    assert.equal(await cart.getByText('Разрешите открытие новой вкладки и повторите.', { exact: true }).count(), 0, 'ошибка открытия не остаётся в основной корзине после закрытия запасного листа');
    if (width === 390 && scheme === 'light') {
      // Имитация ответа оболочки проверяет UI и параметры моста, не системный переход.
      await page.evaluate(() => {
        window.__shopCalls = [];
        window.__previousCapacitor = window.Capacitor;
        window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { AppReview: { openShop: async args => { window.__shopCalls.push(args); return { opened: false }; } } } };
      });
      await openCart.click();
      const nativeFallback = page.getByRole('dialog', { name: 'Корзина готова', exact: true });
      await nativeFallback.waitFor();
      for (const name of ['Открыть в приложении ВкусВилл', 'Скачать ВкусВилл', 'Открыть в браузере']) await nativeFallback.getByRole('button', { name, exact: true }).click();
      assert.deepEqual(await page.evaluate(() => window.__shopCalls.map(x => x.mode)), ['app', 'app', 'store', 'browser']);
      assert.ok(await page.evaluate(() => window.__shopCalls.every(x => x.url === 'https://vkusvill.ru/mobile?basket&share=1')));
      await nativeFallback.getByText('Не удалось открыть ВкусВилл. Выберите другой способ.', { exact: true }).waitFor();
      assert.equal(await cart.locator('.nt-cart-content').getByText('Не удалось открыть ВкусВилл. Выберите другой способ.', { exact: true }).count(), 0);
      await page.evaluate(() => { window.Capacitor = window.__previousCapacitor; });
      await nativeFallback.getByRole('button', { name: 'Закрыть', exact: true }).click();
      await nativeFallback.waitFor({ state: 'hidden' });
      assert.equal(await cart.getByText('Не удалось открыть ВкусВилл. Выберите другой способ.', { exact: true }).count(), 0);
    }

    assert.deepEqual(page.errors, []);
    } catch (e) { console.error(e); throw e; } finally { await page.close(); }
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
    await page.screenshot({ animations: 'disabled', path: join(shots, `ft842-review-recipe-${width}.png`) });
    await page.close();
  });
}

test('FT-842: поиск не скачет при изменении запроса и загрузке результатов', { timeout: 120000 }, async () => {
  const page = await open(390);
  await page.getByRole('button', { name: 'Добавить в обед', exact: true }).click();
  await page.setViewportSize({ width: 390, height: 560 });
  const input = page.getByLabel('Поиск продуктов и блюд');
  await input.focus();
  const start = await input.boundingBox();
  for (const q of ['т', 'тво', 'творог', '', 'рис']) {
    await input.fill(q);
    for (const wait of [100, 250, 400]) {
      await page.waitForTimeout(wait);
      const box = await input.boundingBox();
      assert.ok(Math.abs(box.y - start.y) <= 1, `Поле сдвинулось: ${start.y} → ${box.y}`);
    }
  }
  assert.ok(await noOverflow(page));
  await page.screenshot({ animations: 'disabled', path: join(shots, 'ft842-stable-search-390.png') });
  assert.deepEqual(page.errors, []);
  await page.close();
});
test('FT-842: сохранённый товар из общего поиска открывает ту же карточку и выбранные КБЖУ', { timeout: 120000 }, async () => {
  const page = await open(390);
  await page.getByRole('button', { name: 'Добавить в обед', exact: true }).click();
  await page.getByLabel('Поиск продуктов и блюд').fill('творог');
  await page.getByRole('button', { name: 'Проверить: Творог 5%, 400 г · ВкусВилл', exact: true }).click();
  let card = page.getByRole('dialog', { name: 'Товар', exact: true });
  await card.getByRole('button', { name: /МИЛКЭКСПРЕСС/ }).click();
  await card.getByRole('button', { name: 'Добавить в обед · 468 ккал', exact: true }).click();
  await card.waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'Добавить еду AI', exact: true }).click();
  await page.getByLabel('Поиск продуктов и блюд').fill('творог');
  await page.getByRole('button', { name: 'Добавить Творог 5%, 400 г', exact: true }).click();
  card = page.getByRole('dialog', { name: 'Товар', exact: true });
  await card.getByRole('button', { name: 'Поправить цифры' }).click();
  assert.equal(await card.getByLabel('Ккал', { exact: true }).inputValue(), '117');
  await card.getByRole('button', { name: 'Ужин', exact: true }).click();
  await card.getByLabel('Дата записи').fill('');
  assert.equal(await card.getByRole('button', { name: /Добавить в ужин/ }).isDisabled(), true);
  await card.getByLabel('Дата записи').fill('2026-12-02');
  await card.getByRole('button', { name: 'Граммы', exact: true }).click();
  await card.getByRole('button', { name: 'Поправить цифры' }).click();
  await page.screenshot({ animations: 'disabled', path: join(shots, 'ft842-unified-card-390.png') });
  await card.getByRole('button', { name: 'Добавить в ужин · 468 ккал', exact: true }).click();
  await card.waitFor({ state: 'hidden' });
  assert.deepEqual(page.errors, []);
  assert.ok(await noOverflow(page));
  await page.close();
});

for (const scheme of ['light', 'dark']) for (const width of [320, 390]) {
  test(`FT-842 5.2: общий список и отдельные блюда · ${width} ${scheme}`, { timeout: 120000 }, async () => {
    const page = await open(width, scheme);
    await page.getByRole('button', { name: 'Добавить в обед', exact: true }).click();
    await page.getByLabel('Поиск продуктов и блюд').fill('тво');
    const picker = page.locator('.nt-product-picker');
    await picker.locator('.nt-search-row').first().waitFor();
    assert.ok(await picker.locator('.diary-catalog-row').count() > 0);
    assert.equal(await picker.evaluate(el => { const own = el.querySelector('.diary-catalog-row'), shop = el.querySelector('.nt-search-row'); return !!(own.compareDocumentPosition(shop) & Node.DOCUMENT_POSITION_FOLLOWING); }), true);
    assert.equal(await picker.locator('.nt-search-photo').first().boundingBox().then(b => b.width), 44);
    assert.ok(await noOverflow(page));
    await page.screenshot({ animations: 'disabled', path: join(shots, `ft842-search-${width}-${scheme}.png`) });
    await page.getByRole('radio', { name: /Блюда/ }).click();
    await picker.locator('.diary-catalog-row').filter({ hasText: 'Творог с ягодами и мёдом' }).waitFor();
    const dishNames = await picker.locator('.diary-catalog-row strong').allTextContents();
    assert.ok(dishNames.length > 0 && dishNames.every(name => name.trim() && !name.includes('undefined')));
    await page.screenshot({ animations: 'disabled', path: join(shots, `ft842-dishes-review-${width}-${scheme}.png`) });
    assert.equal(await picker.locator('.nt-search-row').count(), 0);
    assert.equal(await picker.getByRole('region', { name: 'ВкусВилл' }).count(), 0);
    await page.getByRole('radio', { name: 'Продукты', exact: true }).click();
    await picker.locator('.nt-search-row').first().waitFor();
    await picker.locator('.nt-search-row .nt-search-add').first().click();
    await page.getByRole('dialog', { name: 'Товар', exact: true }).waitFor();
    assert.deepEqual(page.errors, []);
    await page.close();
  });
}

for (const scheme of ['light', 'dark']) for (const width of [320, 390]) {
  test(`FT-842: поиск над клавиатурой 300px · ${width} ${scheme}`, {timeout:120000}, async () => {
    const page = await open(width, scheme);
    await page.evaluate(()=>Object.defineProperty(navigator,'userAgent',{configurable:true,value:'iPhone'}));
    try {
      await page.getByRole('button', {name:'Добавить в обед',exact:true}).click();
      const hero=page.locator('.nt-product-picker .photo-hero');
      const camera=page.getByRole('button',{name:'Сканер еды · AI',exact:true});
      assert.ok(await hero.isVisible());assert.equal(await camera.isVisible(),false);
      const input = page.getByLabel('Поиск продуктов и блюд');
      await input.fill('творог');
      await page.getByRole('button', {name:'Проверить: Творог 5%, 400 г · ВкусВилл',exact:true}).waitFor();
      await page.screenshot({path:join(shots,`ft842-keyboard-before-${width}-${scheme}.png`)});
      await page.evaluate(() => {
        // Существующий слушатель остаётся на настоящем visualViewport.
        const actual=window.visualViewport;
        Object.defineProperties(actual,{height:{configurable:true,get:()=>544},offsetTop:{configurable:true,get:()=>0}});
        actual.dispatchEvent(new Event('resize'));
      });
      await page.waitForTimeout(250);
      assert.equal(await hero.isVisible(),false);assert.ok(await camera.isVisible());
      const bounds = await input.boundingBox();assert.ok(bounds.y>=0 && bounds.y+bounds.height<=500);
      const panel = page.getByRole('dialog').last();
      const box = await panel.boundingBox();assert.ok(box.y>=0 && box.y+box.height<=501);
      const first=panel.locator('.diary-catalog-row').first();
      const firstBox=await first.boundingBox();assert.ok(firstBox.y>=0 && firstBox.y+firstBox.height<=500);
      await page.screenshot({path:join(shots,`ft842-keyboard-${width}-${scheme}.png`)});
      const body=panel.locator('.diary-picker-results');
      assert.ok((await body.boundingBox()).height>=136,'места минимум для двух строк');
      await body.evaluate(el=>{el.scrollTop=el.scrollHeight;});
      const afterScroll=await input.boundingBox();assert.equal(afterScroll.y,bounds.y);
      const last=await body.locator('.nt-search-row').last().boundingBox();
      const footer=await panel.locator('.diary-pickbar').boundingBox();assert.ok(last.y+last.height<=footer.y);
      assert.ok(await noOverflow(page));
      await page.screenshot({path:join(shots,`ft842-keyboard-bottom-${width}-${scheme}.png`)});
      await page.evaluate(()=>{delete visualViewport.height;delete visualViewport.offsetTop;visualViewport.dispatchEvent(new Event('resize'));});
      await page.waitForTimeout(250);
      assert.ok(await hero.isVisible());assert.equal(await camera.isVisible(),false);
      const restored=await panel.boundingBox();assert.ok(restored.y+restored.height>800);
      assert.deepEqual(page.errors,[]);
    } finally {await page.close();}
  });
}

test('FT-842: количество и сохранение над клавиатурой', {timeout:120000}, async () => {
  const page=await open(390);
  await page.evaluate(()=>Object.defineProperty(navigator,'userAgent',{configurable:true,value:'iPhone'}));
  try {
    await page.getByRole('button',{name:'Добавить в обед',exact:true}).click();
    await page.getByLabel('Поиск продуктов и блюд').fill('творог');
    await page.getByRole('button',{name:/^Добавить творог 2%$/i}).click();
    const field=page.getByLabel('Количество, г',{exact:true});
    await field.fill('150');
    await page.evaluate(()=>{
      const vv=visualViewport;
      Object.defineProperties(vv,{height:{configurable:true,get:()=>544},offsetTop:{configurable:true,get:()=>0}});
      vv.dispatchEvent(new Event('resize'));
    });
    await page.waitForTimeout(250);
    const box=await field.boundingBox();assert.ok(box.y>=0 && box.y+box.height<=500);
    await page.screenshot({path:join(shots,'ft842-keyboard-amount-390.png')});
    const save=page.getByRole('button',{name:'Записать в дневник',exact:true});
    const action=await save.boundingBox();assert.ok(action.y>=0 && action.y+action.height<=500);
    await save.click();
    await field.waitFor({state:'hidden'});
    await page.waitForFunction(()=>document.querySelector('.nt-meal--lunch')?.innerText.toLowerCase().includes('творог 2%'));
    assert.match(await page.locator('.nt-meal--lunch').innerText(), /150/);
    assert.deepEqual(page.errors,[]);
  }finally {await page.close();}
});
