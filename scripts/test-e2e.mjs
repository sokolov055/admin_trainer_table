import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, existsSync, rmSync, mkdirSync } from 'node:fs';
import { join, extname } from 'node:path';
import { chromium } from 'playwright';
import { fromPlan } from '../src/workout-model.js';

test('замер удаляется после явного подтверждения на 320/390 px в обеих темах', { timeout: 180000 }, async () => {
  for (const width of [320, 390]) for (const colorScheme of ['light', 'dark']) {
    const context = await browser.newContext({
      viewport: { width, height: 844 }, locale: 'ru-RU', colorScheme,
      reducedMotion: 'reduce', hasTouch: true, isMobile: true,
    });
    try {
      const phone = await context.newPage();
      const errors = [];
      phone.on('pageerror', error => errors.push(String(error)));
      await phone.addInitScript(scheme => {
        localStorage.setItem('auth_token_v1', 'demo-session');
        localStorage.setItem('app_theme_v1', scheme);
      }, colorScheme);
      await phone.goto(origin + '/?mockRole=client');
      await phone.getByRole('button', { name: 'Прогресс', exact: true }).click();
      await phone.getByRole('button', { name: /Все замеры/ }).click();

      const dates = phone.locator('.progress__pane.is-active table button.link-button');
      const beforeDelete = await dates.count();
      assert.ok(beforeDelete > 0);
      const deletedDate = (await dates.first().innerText()).trim();
      await dates.first().click();

      const sheet = phone.getByRole('dialog', { name: `Замер за ${deletedDate}` });
      await sheet.getByRole('button', { name: 'Удалить замер' }).click();
      await phone.screenshot({ path: `/tmp/measure-delete-${width}-${colorScheme}.png`, fullPage: true });
      await sheet.getByRole('button', { name: 'Удалить', exact: true }).click();
      await sheet.waitFor({ state: 'detached' });

      await dates.first().waitFor({ state: 'visible', timeout: 20000 });
      assert.equal(await dates.count(), beforeDelete - 1);
      assert.equal(await dates.filter({ hasText: deletedDate }).count(), 0);
      assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});

test('FT-839: питание на 320/390 px в обеих темах', { timeout: 180000 }, async () => {
  for (const width of [320, 390]) for (const colorScheme of ['light', 'dark']) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, locale: 'ru-RU', colorScheme, hasTouch: true, isMobile: true });
    try {
      const phone = await context.newPage();
      const errors = [];
      phone.on('pageerror', error => errors.push(String(error)));
      await phone.addInitScript(scheme => {
        localStorage.setItem('auth_token_v1', 'demo-session');
        localStorage.setItem('app_theme_v1', scheme);
      }, colorScheme);
      await phone.goto(origin + '/?mockRole=trainer');
      await phone.getByRole('button', { name: 'Меню', exact: true }).click();
      await phone.getByRole('button', { name: /Мои тренировки/ }).click();
      const main = phone.locator('#root main:not([hidden])');
      await main.getByRole('tab', { name: 'Питание', exact: true }).click();
      const diary = main.getByTestId('nutrition-diary');
      await diary.locator('.nt-day-summary').waitFor();
      assert.deepEqual(await diary.getByRole('tab').allTextContents(), ['Дневник', 'Меню', 'Итоги']);
      assert.equal(await diary.getByRole('button', { name: /Завершить день|Как считать еду/ }).count(), 0);
      assert.equal(await diary.locator('.nt-days,.nt-glasses,.palm-approach').count(), 0);
      await diary.getByRole('button', { name: 'Добавить 250 мл воды' }).click();
      await phone.waitForFunction(() => Object.keys(localStorage).filter(k => k.startsWith('nutrition_demo_server:')).some(k => Object.values(JSON.parse(localStorage[k]).days).some(d => d.waterMl === 250)));
      await phone.screenshot({ path: `/tmp/ft839-diary-${colorScheme}-${width}.png`, fullPage: true });
      await diary.getByRole('button', { name: 'Предыдущий день' }).click();
      await diary.getByRole('button', { name: 'Следующий день' }).click();
      await diary.getByRole('tab', { name: 'Итоги', exact: true }).click();
      await diary.getByRole('group', { name: 'Калории по дням' }).waitFor();
      await diary.getByRole('heading', { name: 'Советы по питанию' }).waitFor();
      assert.doesNotMatch(await diary.textContent(), /полных дней|Завершите день/);
      await phone.screenshot({ path: `/tmp/ft839-week-${colorScheme}-${width}.png`, fullPage: true });
      await diary.getByRole('tab', { name: 'Меню', exact: true }).click();
      assert.equal(await diary.locator('.nt-tips').count(), 0);
      await diary.locator('.nt-menu-list').waitFor();
      await phone.screenshot({ path: `/tmp/ft839-menu-${colorScheme}-${width}.png`, fullPage: true });
      // Поворот нижней карты выходит за внутреннюю ширину, но не должен расширять страницу.
      assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'страница не прокручивается по горизонтали');
      await diary.getByRole('tab', { name: 'Дневник', exact: true }).click();
      await diary.getByRole('button', { name: 'Настройки питания', exact: true }).click();
      await diary.getByRole('button', { name: 'Норма и углеводный цикл', exact: true }).click();
      const goal = phone.getByRole('dialog', { name: 'Норма и углеводный цикл', exact: true });
      await goal.getByLabel('Калории', { exact: true }).fill('1800');
      await goal.getByLabel('Углеводы по дням тренировок').uncheck();
      await goal.getByRole('button', { name: 'Сохранить цель', exact: true }).click();
      await goal.waitFor({ state: 'hidden' });
      await phone.waitForFunction(() => [...document.querySelectorAll('.nt-mi')].some(el => /Норма и углеводный цикл/.test(el.textContent) && /1\s*800/.test(el.textContent)));
      await diary.getByRole('button', { name: 'Норма и углеводный цикл', exact: true }).click();
      assert.equal(await goal.getByLabel('Калории', { exact: true }).inputValue(), '1800');
      assert.equal(await goal.getByLabel('Углеводы по дням тренировок').isChecked(), false);
      await phone.keyboard.press('Escape');
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  }
});

test('FT-840: повтор вчера и описание AI через единый лист в обеих темах', { timeout: 180000 }, async () => {
  for (const width of [320, 390]) for (const colorScheme of ['light', 'dark']) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, locale: 'ru-RU', colorScheme, hasTouch: true, isMobile: true });
    try {
      const phone = await context.newPage();
      const errors = [];
      phone.on('pageerror', e => errors.push(String(e)));
      await phone.addInitScript(scheme => { localStorage.setItem('auth_token_v1', 'demo-session'); localStorage.setItem('app_theme_v1', scheme); }, colorScheme);
      const open = async () => {
        await phone.goto(origin + '/?mockRole=trainer');
        await phone.getByRole('button', { name: 'Меню', exact: true }).click();
        await phone.getByRole('button', { name: /Мои тренировки/ }).click();
        await phone.locator('#root main:not([hidden])').getByRole('tab', { name: 'Питание', exact: true }).click();
        await phone.getByTestId('nutrition-diary').locator('.nt-day-summary').waitFor();
      };
      await open();
      await phone.evaluate(() => {
        const key = 'nutrition_demo_server:99', state = JSON.parse(localStorage.getItem(key));
        const yesterday = new Date(Date.now() + 3 * 3600000 - 86400000).toISOString().slice(0, 10);
        state.days[yesterday] = { day: yesterday, entries: [{ id: 'yesterday-840', revision: 1, day: yesterday, meal: 'breakfast', product: state.foods[0], amount: 150 }], waterMl: 0, complete: false, comment: '', revision: 1 };
        localStorage.setItem(key, JSON.stringify(state));
      });
      await open();
      const diary = phone.getByTestId('nutrition-diary');
      await diary.locator('.nt-meal--breakfast').getByRole('button', { name: 'Как вчера?', exact: true }).click();
      await phone.waitForFunction(() => Object.values(JSON.parse(localStorage.getItem('nutrition_demo_server:99')).days).filter(d => d.entries.some(e => String(e.id).startsWith('yesterday-840'))).length === 1 && Object.values(JSON.parse(localStorage.getItem('nutrition_demo_server:99')).days).some(d => d.entries.some(e => String(e.id).includes('-0'))));
      assert.equal(await phone.getByRole('dialog').count(), 0);
      await diary.locator('.nt-add').getByRole('button').click();
      let picker = phone.getByRole('dialog', { name: /^Добавить еду/ });
      await picker.getByRole('button', { name: /Сканер еды/ }).waitFor();
      await picker.getByRole('button', { name: 'Мои блюда', exact: true }).waitFor();
      await picker.getByLabel('Поиск продуктов и блюд').fill('Йогурт');
      await phone.waitForTimeout(250); // даём сработать паузе поиска 200 мс, затем ждём ответ
      await picker.getByRole('button', { name: 'Добавить Йогурт 2%', exact: true }).waitFor();
      await phone.screenshot({ path: `/tmp/ft840-add-${colorScheme}-${width}.png`, fullPage: true });
      await phone.keyboard.press('Escape');
      await phone.locator('.sheet').waitFor({ state: 'detached' });
      await diary.getByRole('button', { name: 'Добавить в ужин', exact: true }).click();
      picker = phone.getByRole('dialog', { name: /^Добавить еду/ });
      await picker.getByRole('button', { name: 'Описать словами', exact: true }).click();
      const consent = phone.getByRole('dialog', { name: 'Описание еды · AI', exact: true });
      assert.equal(await consent.getByRole('checkbox').isChecked(), false);
      assert.equal(await consent.getByRole('button', { name: 'Разрешить и описать' }).isDisabled(), true);
      await consent.getByRole('checkbox').check();
      await consent.getByRole('button', { name: 'Разрешить и описать' }).click();
      const description = phone.getByRole('dialog', { name: 'Описать еду', exact: true });
      await description.getByLabel('Еда и порции').fill('Гречка 200 г');
      await description.getByRole('button', { name: 'Разобрать с AI' }).click();
      const result = phone.getByRole('dialog', { name: /^AI-распознавание/ });
      await result.getByRole('button', { name: /^Записать в ужин/ }).waitFor();
      assert.equal(await result.getByRole('button', { name: /Сделать снимок|Выбрать фото/ }).count(), 0);
      assert.equal(await phone.evaluate(() => Object.values(JSON.parse(localStorage.getItem('nutrition_demo_server:99')).days).flatMap(d => d.entries).filter(e => e.meal === 'dinner').length), 0, 'AI не записывает сам');
      await phone.screenshot({ path: `/tmp/ft840-description-${colorScheme}-${width}.png`, fullPage: true });
      await result.getByRole('button', { name: /^Записать в ужин/ }).click();
      await result.waitFor({ state: 'hidden' });
      await phone.waitForFunction(() => Object.values(JSON.parse(localStorage.getItem('nutrition_demo_server:99')).days).some(d => d.entries.some(e => e.meal === 'dinner')));
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  }
});

test('FT-565: предложенное время статики принимается без ввода и сохраняется после reload', async () => {
  const context = await browser.newContext({ viewport: VIEWPORT, locale: 'ru-RU' });
  const phone = await context.newPage();
  phone.on('pageerror', error => consoleErrors.push(String(error)));
  const session = fromPlan({ title: 'Статика без ввода', exercises: ['Планка на локтях', 'Стульчик'].map(name => ({ name, sets: '2', track: { kind: 'timed' }, supersetGroup: 'g' })) }, 'Октябрь 2026');
  session.revision = 1;
  try {
    await phone.goto(origin);
    await phone.evaluate(s => {
      localStorage.setItem('auth_token_v1', 'demo-session');
      localStorage.setItem('workout_demo_server:3', JSON.stringify([s]));
    }, session);
    await phone.reload();
    await phone.getByRole('button', { name: 'Тренировки', exact: true }).click();
    await phone.getByRole('button', { name: /Вернуться к тренировке/ }).click();
    // FT-802: на виду один круг — поля остальных в разметке, но спрятаны
    const times = phone.locator('input[aria-label$="время, с"]');
    await times.first().waitFor();
    assert.equal(await times.count(), 4);
    for (let i = 0; i < 4; i++) assert.equal(await times.nth(i).inputValue(), '60');
    // После первого круга суперсета встаёт штатный экран отдыха — закрываем его
    for (let i = 0; i < 4; i++) {
      await phone.getByRole('button', { name: 'Норм', exact: true }).first().click();
      if (i === 1) await phone.getByRole('button', { name: 'Закончить отдых', exact: true }).click();
    }
    await phone.getByRole('button', { name: 'Завершить', exact: true }).click();
    await phone.getByRole('button', { name: 'Исправить результат', exact: true }).waitFor();
    // Сохранение уходит запросом — перезагрузка раньше него проверяла бы гонку теста
    await phone.waitForFunction(() => JSON.parse(localStorage.getItem('workout_demo_server:3'))[0].status === 'completed');
    await phone.reload();
    const saved = await phone.evaluate(() => JSON.parse(localStorage.getItem('workout_demo_server:3'))[0]);
    assert.equal(saved.status, 'completed');
    assert.ok(saved.exercises.every(e => e.sets.every(s => s.time === '60' && s.state === 'done')));
    assert.equal(consoleErrors.length, 0);
  } finally { await context.close(); }
});

/**
 * Проход по экранам настоящим браузером.
 *
 * Остальные проверки смотрят на функции и данные, и этого не хватило:
 * пропавшее первое упражнение тренировки, вес в программе, который никто
 * не обновляет, таймер отдыха, уехавший за край экрана, — всё это нашёл
 * человек с телефоном, а не тесты. Ошибка такого рода живёт не в разборе
 * листа, а на экране, и увидеть её можно только открыв экран.
 *
 * Идём по демо-сборке (VITE_MOCK=1), а не по живому приложению. Причин
 * две: данные в ней те же самые при каждом запуске, поэтому проверка не
 * мигает, и ни одного настоящего клиента она не трогает — проходить весь
 * путь, вплоть до завершения тренировки и записи замера, можно смело.
 *
 * Живое приложение проверяется отдельно, после выкладки: там вопрос не
 * «работает ли кнопка», а «доехало ли то, что выложили».
 */

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const OUT = join(ROOT, 'dist-demo');
const VIEWPORT = { width: 390, height: 844 };

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
};

let server;
let browser;
let page;
let origin;

/** Ошибки в консоли — такой же провал, как непрошедший сценарий */
const consoleErrors = [];

test('FT-834: название упражнения в занятии редактируется до «Готово»', async (t) => {
  const context = await browser.newContext({ viewport: VIEWPORT, locale: 'ru-RU', hasTouch: true, isMobile: true });
  t.after(() => context.close());
  const phone = await context.newPage();
  await phone.addInitScript(() => localStorage.setItem('auth_token_v1', 'demo-session'));
  await phone.goto(origin + '/?mockRole=trainer');
  await phone.getByRole('tab', { name: /^Все · / }).click();
  await phone.locator('#root main:not([hidden]) .item').first().click();
  await phone.locator('.card-bar').getByRole('tab', { name: 'Тренировки' }).click();
  await phone.getByRole('button', { name: 'Провести', exact: true }).first().click();
  const title = phone.locator('.workout__name-tap:visible').first();
  await title.waitFor();
  const original = await title.textContent();
  const sheet = phone.locator('.wk-name-sheet');
  const input = sheet.getByPlaceholder('Упражнение');
  const openName = async () => {
    await title.click();
    await sheet.getByRole('button', { name: 'Другое упражнение' }).click();
    await input.waitFor();
  };
  await openName();
  await input.press('End');
  await phone.keyboard.press('Backspace');
  assert.equal(await input.evaluate(el => el === document.activeElement), true);
  await phone.keyboard.press('Backspace');
  await phone.keyboard.type(' вариант');
  assert.equal(await input.inputValue(), original.slice(0, -2) + ' вариант');
  await phone.keyboard.press('Escape');
  await sheet.waitFor({ state: 'detached' });
  assert.equal(await title.textContent(), original);

  await openName();
  await input.selectText();
  const clipboard = 'Жим гантелей с паузой';
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await phone.evaluate(value => navigator.clipboard.writeText(value), clipboard);
  await phone.keyboard.press('Control+v');
  await phone.waitForFunction(value => document.activeElement?.value === value, clipboard);
  await phone.keyboard.press('ArrowLeft');
  assert.equal(await input.evaluate(el => el.selectionStart), clipboard.length - 1);
  await sheet.getByRole('button', { name: 'Готово' }).click();
  await sheet.waitFor({ state: 'detached' });
  assert.equal(await title.textContent(), clipboard);
  await phone.waitForFunction(value => Object.keys(localStorage)
    .filter(key => key.startsWith('workout_demo_server:'))
    .some(key => JSON.parse(localStorage.getItem(key)).some(session =>
      session.exercises.some(exercise => exercise.name === value))), clipboard);
  await openName();
  assert.equal(await input.inputValue(), clipboard);
});

test('FT-848: название остаётся видимым при удалении слова с открытой клавиатурой', async (t) => {
  const context = await browser.newContext({ viewport: VIEWPORT, locale: 'ru-RU', hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148' });
  t.after(() => context.close());
  const phone = await context.newPage();
  await phone.addInitScript(() => localStorage.setItem('auth_token_v1', 'demo-session'));
  await phone.goto(origin + '/?mockRole=trainer');
  await phone.getByRole('tab', { name: /^Все · / }).click();
  await phone.locator('#root main:not([hidden]) .item').first().click();
  await phone.locator('.card-bar').getByRole('tab', { name: 'Тренировки' }).click();
  await phone.getByRole('button', { name: 'Провести', exact: true }).first().click();
  await phone.locator('.workout__name-tap:visible').first().click();
  const sheet = phone.locator('.wk-name-sheet');
  await sheet.getByRole('button', { name: 'Другое упражнение' }).click();
  const input = sheet.getByPlaceholder('Упражнение');
  await input.waitFor();
  await input.evaluate(el => {
    window.__sheetPageReveals = 0;
    el.scrollIntoView = () => { window.__sheetPageReveals += 1; };
  });
  await phone.evaluate(() => {
    // В Chromium экранная клавиатура не появляется: задаём её высоту через visualViewport.
    Object.defineProperty(window.visualViewport, 'height', { configurable: true, get: () => 500 });
    Object.defineProperty(window.visualViewport, 'offsetTop', { configurable: true, get: () => 80 });
    window.visualViewport.dispatchEvent(new Event('resize'));
  });
  await phone.waitForTimeout(300);
  assert.equal(await phone.evaluate(() => window.__sheetPageReveals), 0, 'фокус не прокручивает внешний WebView');
  assert.ok(await sheet.locator('.sheet__head').evaluate(el => el.getBoundingClientRect().top >= 80 + 40),
    'заголовок остаётся ниже видимого верха iPhone');
  // Повторное касание поля воспроизводит отложенный подъём, который смещал его после удаления.
  await input.evaluate(el => { el.blur(); el.focus(); });
  const before = await input.evaluate(el => el.getBoundingClientRect().top);
  await input.press('End');
  await phone.keyboard.press('Control+Backspace');
  await phone.waitForTimeout(650);
  const position = await input.evaluate(el => {
    const field = el.getBoundingClientRect();
    const body = el.closest('.sheet__body').getBoundingClientRect();
    return { fieldTop: field.top, fieldBottom: field.bottom, bodyTop: body.top, bodyBottom: body.bottom, value: el.value };
  });
  assert.equal(position.value, 'Жим ');
  assert.equal(await input.evaluate(el => el === document.activeElement), true);
  assert.ok(position.fieldTop >= position.bodyTop && position.fieldBottom <= position.bodyBottom, 'поле полностью видно внутри листа');
  assert.ok(Math.abs(position.fieldTop - before) < 12, 'при удалении слова видимое поле не скачет');
  await phone.screenshot({ path: '/tmp/ft848-name-field.png' });
});

test('FT-848: крестик очищает название и оставляет поле готовым к вводу', async (t) => {
  const context = await browser.newContext({ viewport: { width: 320, height: 844 }, locale: 'ru-RU', colorScheme: 'dark', hasTouch: true, isMobile: true });
  t.after(() => context.close());
  const phone = await context.newPage();
  await phone.addInitScript(() => { localStorage.setItem('auth_token_v1', 'demo-session'); localStorage.setItem('app_theme_v1', 'dark'); });
  await phone.goto(origin + '/?mockRole=trainer');
  await phone.getByRole('tab', { name: /^Все · / }).click();
  await phone.locator('#root main:not([hidden]) .item').first().click();
  await phone.locator('.card-bar').getByRole('tab', { name: 'Тренировки' }).click();
  await phone.getByRole('button', { name: 'Провести', exact: true }).first().click();
  const title = phone.locator('.workout__name-tap:visible').first();
  await title.click();
  const sheet = phone.locator('.wk-name-sheet');
  await sheet.getByRole('button', { name: 'Другое упражнение' }).click();
  const input = sheet.getByPlaceholder('Упражнение');
  await input.fill('Молотковые сгибания рук с гантелями на наклонной скамье');
  const clear = sheet.getByRole('button', { name: 'Очистить название упражнения' });
  await clear.waitFor({ timeout: 2000 });
  const noOverlap = await input.evaluate(el => {
    const inputRight = el.getBoundingClientRect().right;
    const textRight = inputRight - parseFloat(getComputedStyle(el).paddingRight);
    const clearLeft = el.parentElement.querySelector('button').getBoundingClientRect().left;
    return textRight <= clearLeft - 8;
  });
  assert.equal(noOverlap, true, 'длинный текст не заходит под крестик');
  await phone.screenshot({ path: '/tmp/ft848-clear-320-dark.png' });
  await clear.tap();
  assert.equal(await input.inputValue(), '');
  assert.equal(await clear.isHidden(), true);
  assert.equal(await input.evaluate(el => el === document.activeElement), true);
  assert.equal(await sheet.getByRole('button', { name: 'Готово' }).isDisabled(), true);
  await input.fill('Новая тяга');
  assert.equal(await clear.isVisible(), true);
  await sheet.getByRole('button', { name: 'Готово' }).click();
  await sheet.waitFor({ state: 'detached' });
  assert.equal(await title.textContent(), 'Новая тяга');
});

test('FT-849: замена ищется как упражнение, очищается и прикрепляется к базе', async (t) => {
  const context = await browser.newContext({ viewport: { width: 320, height: 844 }, locale: 'ru-RU', colorScheme: 'dark', hasTouch: true, isMobile: true });
  t.after(() => context.close());
  const phone = await context.newPage();
  await phone.addInitScript(() => { localStorage.setItem('auth_token_v1', 'demo-session'); localStorage.setItem('app_theme_v1', 'dark'); });
  await phone.goto(origin + '/?mockRole=trainer');
  await phone.getByRole('tab', { name: /^Все · / }).click();
  await phone.locator('#root main:not([hidden]) .item').first().click();
  await phone.locator('.card-bar').getByRole('tab', { name: 'Тренировки' }).click();
  await phone.getByRole('button', { name: 'Провести', exact: true }).first().click();
  const title = phone.locator('.workout__name-tap:visible').first();
  await title.click();
  const sheet = phone.locator('.wk-name-sheet');
  // Демонстрационный план начинается названием без связи с базой: сначала
  // выбираем упражнение из неё, как тренер делает в настоящем занятии.
  await sheet.getByRole('button', { name: 'Другое упражнение' }).click();
  await sheet.getByPlaceholder('Упражнение').fill('жим');
  await sheet.locator('.picker__list [role="option"]').first().click();
  await sheet.getByRole('button', { name: 'Готово' }).click();
  await sheet.waitFor({ state: 'detached' });
  await title.click();
  await sheet.locator('.ab-pill').click();
  const input = sheet.getByRole('textbox', { name: 'Найти замену' });
  await input.focus();
  await input.evaluate(el => {
    window.__sheetPageReveals = 0;
    el.scrollIntoView = () => { window.__sheetPageReveals += 1; };
  });
  await phone.evaluate(() => {
    // Chromium не открывает экранную клавиатуру: воспроизводим её viewport.
    Object.defineProperty(window.visualViewport, 'height', { configurable: true, get: () => 500 });
    window.visualViewport.dispatchEvent(new Event('resize'));
  });
  assert.equal(await sheet.locator('.sheet__panel').getAttribute('data-keyboard-open'), '');
  await phone.waitForTimeout(100);
  assert.equal(await phone.evaluate(() => window.__sheetPageReveals), 0, 'поиск замены не прокручивает внешний WebView');
  assert.ok(await input.evaluate(el => {
    const field = el.getBoundingClientRect();
    const body = el.closest('.sheet__body').getBoundingClientRect();
    return field.top >= body.top && field.bottom <= body.bottom;
  }), 'поиск замены виден внутри листа с клавиатурой');
  await sheet.locator('.sheet__body').evaluate(el => { el.scrollTop = 0; });
  const bodyBox = await sheet.locator('.sheet__body').boundingBox();
  const touchY = bodyBox.y + 25;
  assert.equal(await phone.evaluate(y => !!document.elementFromPoint(160, y)?.closest('.sheet__body'), touchY), true);
  await swipe(phone, { x: 160, y: touchY }, { x: 160, y: touchY + 260 });
  await phone.waitForTimeout(500);
  assert.equal(await sheet.count(), 1, 'прокрутка от поля с открытой клавиатурой не закрывает панель');
  await input.fill('ж');
  const options = sheet.locator('.picker__list [role="option"]');
  assert.ok(await options.count() > 0, 'подсказки с первого символа');
  await input.fill('жим');
  assert.ok(await options.count() > 0);
  assert.ok(await options.first().locator('.picker__meta').count() > 0, 'метаданные как при смене упражнения');
  assert.equal(await options.first().evaluate(el => el.getBoundingClientRect().bottom <= el.closest('.sheet__body').getBoundingClientRect().bottom), true,
    'первый результат полностью виден над кнопкой «Готово»');
  const clear = sheet.getByRole('button', { name: 'Очистить поиск замены' });
  const noOverlap = await input.evaluate(el => {
    const textRight = el.getBoundingClientRect().right - parseFloat(getComputedStyle(el).paddingRight);
    return textRight <= el.parentElement.querySelector('.picker__clear').getBoundingClientRect().left - 8;
  });
  assert.equal(noOverlap, true, 'текст не заходит под крестик');
  await phone.screenshot({ path: '/tmp/ft849-search-320-dark.png' });
  await clear.tap();
  assert.equal(await input.inputValue(), '');
  assert.equal(await input.evaluate(el => el === document.activeElement), true);
  await input.fill('жим');
  const picked = await options.first().locator('.picker__name').textContent();
  await options.first().tap();
  await sheet.locator('.alt-chip', { hasText: picked }).waitFor();
});

test('FT-776: Настройки владельца с выбранными стартовыми программами, сохранение и повторное открытие', async () => {
  const context = await browser.newContext({ viewport: VIEWPORT, locale: 'ru-RU' });
  const phone = await context.newPage();
  const errors = [];
  phone.on('pageerror', e => errors.push(e.message));
  try {
    await phone.addInitScript(() => {
      localStorage.setItem('auth_token_v1', 'demo-session');
      if (!localStorage.getItem('fittrack_demo_onboarding_catalog')) localStorage.setItem('fittrack_demo_onboarding_catalog', JSON.stringify(
        [1, 2, 3].map(id => ({ id, goal: 'any', experience: 'beginner', place: 'gym', days: 2 }))));
    });
    const openSettings = async () => {
      await phone.getByRole('button', { name: 'Меню', exact: true }).click();
      await phone.getByRole('button', { name: /^Настройки Уведомления/ }).click();
      await phone.getByText('Анкета перед выбором программы', { exact: true }).waitFor();
      await phone.getByText('Стартовые программы и включение', { exact: true }).click();
    };
    await phone.goto(origin + '/?mockRole=trainer');
    await openSettings();
    assert.equal(await phone.locator('.onboarding-admin__fields select').count(), 12);
    await phone.locator('.onboarding-admin__fields select').first().selectOption('muscle');
    await phone.getByRole('button', { name: 'Сохранить стартовые программы', exact: true }).click();
    await phone.waitForFunction(() => JSON.parse(localStorage.getItem('fittrack_demo_onboarding_catalog'))[0].goal === 'muscle');
    if (process.env.SHOT_FT776_SETTINGS) await phone.screenshot({ path: process.env.SHOT_FT776_SETTINGS, fullPage: true });
    await phone.reload();
    await openSettings();
    assert.equal(await phone.locator('.onboarding-admin__fields select').first().inputValue(), 'muscle');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('пустой «Прогресс» (нет замеров и весов, как «Мои тренировки» тренера) — те же вкладки, 12.11.2026', async () => {
  const context = await browser.newContext({ viewport: VIEWPORT, locale: 'ru-RU' });
  const phone = await context.newPage();
  const errors = [];
  phone.on('pageerror', e => errors.push(e.message));
  try {
    await phone.addInitScript(() => localStorage.setItem('auth_token_v1', 'demo-session'));
    await phone.goto(origin + '/?mockEmpty=1');
    await phone.getByRole('button', { name: 'Прогресс', exact: true }).click();
    await phone.getByRole('radio', { name: 'Тело', exact: true }).waitFor();
    await phone.getByText('Замеров пока нет', { exact: true }).waitFor();
    await phone.getByRole('radio', { name: 'Сила', exact: true }).click();
    await phone.getByText('Рабочих весов пока нет', { exact: true }).waitFor();
    await phone.getByRole('radio', { name: 'Активность', exact: true }).click();
    assert.equal(await phone.getByText('Прогресс пока не из чего собрать').count(), 0);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('цель клиента в «Целях»: тренер ставит «Похудеть», анкета питания открывается с ней (FT-787)', async () => {
  const context = await browser.newContext({ viewport: VIEWPORT, locale: 'ru-RU' });
  const phone = await context.newPage();
  const errors = [];
  phone.on('pageerror', e => errors.push(e.message));
  const shown = () => phone.locator('#root main:not([hidden])');
  try {
    await phone.goto(origin + '/?mockRole=trainer');
    await phone.evaluate(() => localStorage.setItem('auth_token_v1', 'demo-session'));
    await phone.goto(origin + '/?mockRole=trainer');
    await phone.getByRole('tab', { name: /^Все · / }).click();
    await shown().locator('.item').first().click();
    await phone.getByRole('tab', { name: 'Прогресс', exact: true }).click();
    await phone.getByRole('radio', { name: 'Активность', exact: true }).click();
    // С 20.11.2026 «Цели» — карточкой в стиле «Прогресса» (.gl-card)
    await phone.getByText('Цель не выбрана', { exact: true }).waitFor();
    await phone.getByRole('button', { name: 'Изменить', exact: true }).click();
    const form = phone.locator('.goal-form');
    // Один список на всё приложение: «Стать сильнее» — то же, что набор
    assert.deepEqual(await form.getByRole('radiogroup', { name: 'Цель' }).getByRole('radio').allInnerTexts(), ['Похудеть', 'Быть в форме', 'Набрать мышцы']);
    await form.getByRole('radio', { name: 'Похудеть', exact: true }).click();
    await phone.getByRole('button', { name: 'Сохранить', exact: true }).click();
    const card = phone.locator('.gl-goal').first();
    await card.getByText('Похудеть', { exact: true }).waitFor();
    await phone.getByRole('tab', { name: 'Питание', exact: true }).click();
    await shown().getByRole('button', { name: 'Настройки питания', exact: true }).click();
    await phone.getByRole('button', { name: 'Анкета питания', exact: true }).click();
    // Анкета по одному вопросу (этап 5 питания): доходим до цели, ответы — как есть или свои
    const next = () => phone.getByRole('button', { name: 'Дальше →' }).click();
    for (const [ph, v] of [['лет', '30'], ['кг', '70'], ['см', '170']]) {
      const field = phone.getByPlaceholder(ph);
      if (!(await field.inputValue())) await field.fill(v);
      await next();
    }
    for (const [group, first] of [['Пол', 'Женский'], ['Образ жизни', /^Сидячий/], ['Тренировок в неделю', '3']]) {
      const g = phone.getByRole('radiogroup', { name: group, exact: true });
      await g.waitFor();
      if (await g.locator('[aria-checked=true]').count()) await next();
      else await g.getByRole('radio', { name: first, exact: typeof first === 'string' }).click();
    }
    await phone.getByRole('radiogroup', { name: 'Цель', exact: true }).waitFor();
    const picked = await phone.evaluate(() => [...document.querySelectorAll('[role=radio]')]
      .filter((e) => e.offsetParent && e.getAttribute('aria-checked') === 'true' && /Похудеть|Быть в форме|Набрать мышцы/.test(e.textContent))
      .map((e) => (e.querySelector('.nt-qz__pt') || e).textContent.trim()));
    assert.deepEqual(picked, ['Похудеть'], 'анкета питания — с целью из «Целей»');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('FT-818: обзор сводки — график, листы и клавиатура на 320 px', async () => {
  const context = await browser.newContext({
    viewport: { width: 320, height: 844 },
    locale: 'ru-RU',
    colorScheme: 'dark',
    reducedMotion: 'reduce',
    hasTouch: true,
  });
  const phone = await context.newPage();
  const errors = [];
  phone.on('pageerror', (error) => errors.push(error.message));
  try {
    await phone.addInitScript(() => localStorage.setItem('auth_token_v1', 'demo-session'));
    await phone.goto(origin + '/?mockRole=trainer');
    await phone.getByRole('button', { name: 'Сводка', exact: true }).waitFor();
    await phone.getByRole('button', { name: 'Сводка', exact: true }).click();
    await phone.locator('.overview-chart .bars__svg').waitFor();

    const width = await phone.locator('main:not([hidden])').evaluate((node) => ({
      client: node.clientWidth,
      scroll: node.scrollWidth,
    }));
    assert.deepEqual(width, { client: 320, scroll: 320 });

    const packages = phone.locator('[data-signal="packages"]');
    await packages.focus();
    await phone.keyboard.press('Enter');
    const signal = phone.getByRole('dialog');
    await signal.waitFor();
    assert.match(await signal.innerText(), /Пакет и долг/);
    await signal.getByRole('button', { name: 'Закрыть' }).click();

    const clients = phone.getByRole('radio', { name: 'Клиенты', exact: true });
    await clients.focus();
    await phone.keyboard.press('Space');
    assert.equal(await clients.getAttribute('aria-checked'), 'true');
    const clientReadout = (await phone.locator('.overview-chart .bars__value').innerText()).trim();
    assert.match(clientReadout, /\d/, 'демо-ответ trainer.metrics.series содержит process.activeClients');
    assert.notEqual(clientReadout, '—', 'график клиентов не пустой');

    const transitions = await phone.evaluate(() => ({
      chart: getComputedStyle(document.querySelector('.bars__bar')).transitionDuration,
      year: getComputedStyle(document.querySelector('.bar__fill')).transitionDuration,
    }));
    assert.deepEqual(transitions, { chart: '0s', year: '0s' });

    const partial = phone.locator('.overview-chart .bars__bar--partial');
    assert.equal(await partial.count(), 1);
    assert.equal(await partial.evaluate((node) => getComputedStyle(node).fillOpacity), '0.35');
    const partialNote = phone.locator('.overview-chart__note');
    await partialNote.waitFor();
    assert.match(await partialNote.innerText(), /ещё не закончился — пунктиром/);
    await phone.locator('.overview-chart .bars__svg rect[fill="transparent"]').last().click();
    const partialReadout = phone.locator('.overview-chart .bars__period');
    assert.match(await partialReadout.innerText(), /ещё идёт, данные неполные/);
    const [readoutBox, chartBox] = await Promise.all([
      partialReadout.boundingBox(),
      phone.locator('.overview-chart').boundingBox(),
    ]);
    assert.ok(readoutBox && chartBox && readoutBox.x >= chartBox.x
      && readoutBox.x + readoutBox.width <= chartBox.x + chartBox.width,
    'подпись неполного месяца помещается в карточке на 320 px');

    await phone.locator('[data-signal="measureDue"]').tap();
    await phone.getByRole('dialog').waitFor();
    await phone.getByRole('button', { name: 'Закрыть' }).click();

    const goals = phone.getByRole('button', { name: 'Цели · изменить' });
    await goals.focus();
    await phone.keyboard.press('Enter');
    await phone.getByRole('dialog', { name: 'Цели' }).waitFor();
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('FT-818: деньги и клиенты — компактные показатели, график и источники на 320/390 px', async () => {
  for (const width of [320, 390]) for (const colorScheme of ['light', 'dark']) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, locale: 'ru-RU', colorScheme, reducedMotion: 'reduce', hasTouch: true });
    const phone = await context.newPage();
    const errors = [];
    phone.on('pageerror', (error) => errors.push(error.message));
    try {
      await phone.addInitScript((scheme) => { localStorage.setItem('auth_token_v1', 'demo-session'); localStorage.setItem('app_theme_v1', scheme); }, colorScheme);
      await phone.goto(origin + '/?mockRole=trainer');
      await phone.getByRole('button', { name: 'Сводка', exact: true }).click();
      const nav = phone.getByRole('tablist', { name: 'Разделы сводки' });
      const content = phone.locator('.summary-content');
      assert.deepEqual(await nav.getByRole('tab').allTextContents(), ['Обзор', 'Деньги', 'Клиенты']);
      await content.locator('.overview-chart .bars__svg').waitFor();
      const tabBounds = await nav.getByRole('tab').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().width));
      assert.ok(Math.max(...tabBounds) - Math.min(...tabBounds) < 1);
      const edges = await Promise.all([nav.boundingBox(), content.locator('.summary-hero').boundingBox()]);
      assert.equal(edges[0].x, edges[1].x);
      assert.equal(edges[0].width, edges[1].width);
      if (process.env.SHOT_FT818_V3) await content.screenshot({ style: '.tabbar { visibility: hidden }', path: `${process.env.SHOT_FT818_V3}-${width}-${colorScheme}-overview.png` });
      await nav.getByRole('tab', { name: 'Деньги' }).tap();
      await content.locator('.metrics-tiles').waitFor();
      const tiles = await content.locator('.metrics-tile').evaluateAll(nodes => nodes.map(node => {
        const box = node.getBoundingClientRect();
        const amount = node.querySelector('strong').getBoundingClientRect();
        return { top: box.top, width: box.width, height: box.height, amountTop: amount.top, amountRight: amount.right, right: box.right };
      }));
      assert.equal(tiles.length, 4);
      for (const [left, right] of [tiles.slice(0, 2), tiles.slice(2)]) {
        assert.equal(left.top, right.top);
        assert.equal(left.width, right.width);
        assert.equal(left.height, right.height);
        assert.equal(left.amountTop, right.amountTop);
        assert.ok(left.amountRight < left.right && right.amountRight < right.right);
      }
      if (process.env.SHOT_FT818_V3) await content.screenshot({ style: '.tabbar { visibility: hidden }', path: `${process.env.SHOT_FT818_V3}-${width}-${colorScheme}-money.png` });
      assert.equal(await phone.getByText('Сверка денег').count(), 0, 'выключенная Google-таблица не показывается в сводке');
      await phone.locator('.metrics-period__choose').click();
      await phone.getByRole('dialog').locator('select').last().waitFor();
      await phone.getByRole('button', { name: 'Закрыть', exact: true }).click();
      assert.match(await phone.locator('.metrics-tiles').innerText(), /Выручка[\s\S]*за проведённое[\s\S]*Касса[\s\S]*Предоплаты/);
      const comparison = content.locator('.finance-comparison');
      assert.match(await comparison.innerText(), /Выручка · сравнение/);
      assert.equal(await comparison.locator('.finance-comparison__row').count(), 2);
      const previous = comparison.locator('.finance-comparison__row').last();
      const previousMonth = await previous.locator('.finance-comparison__label span').innerText();
      await phone.locator('.metrics-period__choose').click();
      await phone.getByRole('dialog').locator('select').last().selectOption('year');
      await phone.getByRole('button', { name: 'Применить', exact: true }).click();
      await phone.waitForFunction(month => document.querySelector('.finance-comparison__row:last-child .finance-comparison__label span')?.textContent !== month, previousMonth);
      await phone.locator('.metrics-period__choose').click();
      await phone.getByRole('dialog').locator('select').last().selectOption('month');
      await phone.getByRole('button', { name: 'Применить', exact: true }).click();
      await content.locator('.metrics-tile').filter({ hasText: 'Расходы' }).tap();
      assert.match(await comparison.innerText(), /Расходы · сравнение/);
      assert.equal(await content.locator('.metrics-tile--picked').getAttribute('aria-pressed'), 'true');
      await content.locator('.metrics-tile').filter({ hasText: 'Выручка' }).tap();
      await content.locator('.metrics-more > summary').click();
      assert.match(await phone.locator('.chart-card__title').innerText(), /Выручка/);
      assert.ok(await phone.locator('.bars--compact .bars__bar').count() <= 8);
      await phone.locator('.metrics-chart-options summary').click();
      await phone.locator('.metrics-chart-options').getByRole('radio', { name: 'Квартал' }).click();
      assert.ok(await phone.locator('.bars--compact .bars__bar').count() <= 8);
      await phone.locator('.metrics-chart-options').getByRole('radio', { name: 'Год' }).click();
      await phone.locator('.metrics-chart-options').getByRole('radio', { name: 'Месяц' }).click();
      await phone.locator('.metrics-chart-options summary').click();
      await phone.locator('.metrics-period__choose').click();
      await phone.getByRole('dialog').locator('select').first().selectOption('year');
      const yearField = phone.getByRole('dialog').locator('input[type=number]');
      const applyPeriod = phone.getByRole('button', { name: 'Применить', exact: true });
      for (const value of ['', '1', '1999', String(new Date().getFullYear() + 1), '2020.5']) {
        await yearField.fill(value);
        assert.equal(await yearField.inputValue(), value, 'год можно очистить и перепечатать');
        assert.equal(await applyPeriod.isDisabled(), true, 'невалидный год не применяется');
      }
      await yearField.fill('2000');
      await applyPeriod.click();
      await phone.getByRole('button', { name: 'Предыдущий год' }).waitFor();
      assert.equal(await phone.getByRole('button', { name: 'Предыдущий год' }).isDisabled(), true);
      await phone.locator('.metrics-period__choose').click();
      await phone.getByRole('dialog').locator('input[type=number]').fill(String(new Date().getFullYear()));
      await phone.getByRole('button', { name: 'Применить', exact: true }).click();
      await phone.getByRole('button', { name: 'Предыдущий год' }).waitFor();
      const selectedYear = (await phone.locator('.metrics-period__line strong').innerText()).replace(' ▾', '').trim();
      try {
        await phone.waitForFunction((year) => document.querySelector('.bars__period')?.textContent?.startsWith(year), selectedYear, { timeout: 10000 });
      } catch (error) {
        const chart = await phone.locator('.chart-card').innerText();
        throw new Error(`Год ${selectedYear}, график: ${chart.slice(0, 400)}; ${error.message}`);
      }
      assert.equal(await phone.locator('.bars__axis--current').textContent(), selectedYear);
      await phone.locator('.metrics-chart-options summary').click();
      await phone.locator('.metrics-chart-options').getByRole('radio', { name: 'Месяц' }).click();
      await phone.waitForFunction((year) => document.querySelector('.bars__period')?.textContent?.includes(year), selectedYear);
      const monthBars = await phone.locator('.bars--compact .bars__bar').count();
      assert.ok(monthBars <= 12);
      if (monthBars > 8) {
        await phone.locator('.bars__svg rect[fill="transparent"]').nth(monthBars - 2).click();
        const axis = await phone.locator('.bars__axis').evaluateAll((nodes) => nodes
          .map((node) => node.getBoundingClientRect())
          .sort((a, b) => a.left - b.left)
          .map((rect) => ({ left: rect.left, right: rect.right })));
        assert.ok(axis.every((rect, index) => index === 0 || rect.left >= axis[index - 1].right + 4),
          `подписи не слипаются на ${width} px: ${JSON.stringify(axis)}`);
      }
      await phone.locator('.metrics-chart-options summary').click();
      await phone.locator('.metrics-period__choose').click();
      await phone.getByRole('dialog').locator('select').first().selectOption('month');
      await phone.getByRole('button', { name: 'Применить', exact: true }).click();
      await phone.getByText('Отработать это займёт').waitFor();

      await nav.getByRole('tab', { name: 'Клиенты' }).tap();
      await phone.getByText('Удержание', { exact: true }).first().waitFor();
      if (process.env.SHOT_FT818_V3) await content.screenshot({ style: '.tabbar { visibility: hidden }', path: `${process.env.SHOT_FT818_V3}-${width}-${colorScheme}-clients.png` });
      const clientComparison = content.locator('.finance-comparison');
      for (const name of ['Занятия', 'Удержание', 'Клиенты']) {
        await clientComparison.getByRole('radio', { name, exact: true }).tap();
        assert.equal(await clientComparison.locator('.finance-comparison__row').count(), 2);
      }
      const fullLabel = clientComparison.getByRole('radio', { name: 'Удержание', exact: true });
      assert.ok(await fullLabel.evaluate(n => n.scrollWidth <= n.clientWidth), 'Удержание не сокращается');
      const applied = await phone.locator('.metrics-period__choose').innerText();
      await phone.locator('.metrics-period__choose').tap();
      await phone.getByRole('dialog').locator('select').first().selectOption('year');
      if (process.env.SHOT_FT818_V3) await phone.screenshot({ animations: 'disabled', path: `${process.env.SHOT_FT818_V3}-${width}-${colorScheme}-sheet.png` });
      await phone.keyboard.press('Escape');
      await phone.getByRole('dialog').waitFor({ state: 'detached' });
      assert.equal(await phone.locator('.metrics-period__choose').innerText(), applied);
      assert.ok(await phone.locator('.metrics-period__choose').evaluate(n => n === document.activeElement), 'фокус возвращается к выбору периода');
      await phone.locator('.summary-history > summary').click();
      await phone.getByText('По рекомендации', { exact: true }).waitFor();
      const dimensions = await phone.locator('main.app__body:not([hidden])').evaluate((node) => [node.clientWidth, node.scrollWidth]);
      assert.deepEqual(dimensions, [width, width], `нет горизонтальной прокрутки: ${width}, ${colorScheme}`);
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  }
});

test('FT-818: клиенты и занятия — отмены, ведение и история на узком экране', async () => {
  for (const width of [320, 390]) for (const colorScheme of ['light', 'dark']) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, locale: 'ru-RU', colorScheme, reducedMotion: 'reduce', hasTouch: true });
    const phone = await context.newPage();
    const errors = [];
    phone.on('pageerror', e => errors.push(e.message));
    try {
      await phone.addInitScript(scheme => { localStorage.setItem('auth_token_v1', 'demo-session'); localStorage.setItem('app_theme_v1', scheme); }, colorScheme);
      await phone.goto(origin + '/?mockRole=trainer');
      await phone.getByRole('button', { name: 'Сводка', exact: true }).click();
      await phone.getByText('Цели и годовой итог').click();
      await phone.locator('.overview-deviation').filter({ hasText: /замер|отмен/ }).first().click();
      const nav = phone.getByRole('tablist', { name: 'Разделы сводки' });
      assert.equal(await nav.getByRole('tab', { name: 'Клиенты' }).getAttribute('aria-selected'), 'true');
      await phone.getByRole('heading', { name: 'Ведение клиентов' }).waitFor();
      assert.equal(await phone.getByText('Моё развитие', { exact: true }).count(), 0);
      await phone.locator('button.summary-care[data-signal="measureDue"]').tap();
      await phone.getByRole('dialog', { name: /Пора снять замер/ }).waitFor();
      await phone.getByRole('button', { name: 'Закрыть' }).tap();
      await phone.getByRole('button', { name: /Кто отменял/ }).tap();
      const dialog = phone.getByRole('dialog', { name: 'Кто отменял' });
      await dialog.getByRole('heading', { name: 'Кто отменяет' }).waitFor();
      assert.equal(await dialog.getByText('Доля отмен', { exact: true }).count(), 0);
      await dialog.getByRole('button', { name: 'Закрыть' }).tap();
      await phone.locator('.summary-history > summary').click();
      await phone.locator('.summary-history').getByRole('button', { name: /Доля отмен/ }).click();
      assert.match(await phone.locator('.chart-card__title').innerText(), /Доля отмен/);
      await phone.getByRole('button', { name: 'Предыдущий месяц' }).tap();
      assert.equal(await phone.locator('button.summary-care').count(), 0);
      assert.equal(await phone.getByRole('heading', { name: 'Кого вернуть' }).count(), 0);
      await phone.locator('.metrics-period__choose').click();
      await phone.getByRole('dialog').locator('select').first().selectOption('year');
      const yearField = phone.getByRole('dialog').locator('input[type=number]');
      const applyPeriod = phone.getByRole('button', { name: 'Применить', exact: true });
      for (const value of ['', '1', '1999', String(new Date().getFullYear() + 1), '2020.5']) {
        await yearField.fill(value);
        assert.equal(await yearField.inputValue(), value, 'год можно очистить и перепечатать');
        assert.equal(await applyPeriod.isDisabled(), true, 'невалидный год не применяется');
      }
      await yearField.fill('2000');
      await applyPeriod.click();
      await phone.getByRole('button', { name: 'Предыдущий год' }).waitFor();
      assert.equal(await phone.getByRole('button', { name: 'Предыдущий год' }).isDisabled(), true);
      await phone.locator('.metrics-period__choose').click();
      await phone.getByRole('dialog').locator('input[type=number]').fill(String(new Date().getFullYear()));
      await phone.getByRole('button', { name: 'Применить', exact: true }).click();
      await phone.getByRole('button', { name: 'Предыдущий год' }).waitFor();
      await phone.getByRole('heading', { name: 'Ведение клиентов' }).waitFor();
      const dimensions = await phone.locator('main.app__body:not([hidden])').evaluate(n => [n.clientWidth, n.scrollWidth]);
      assert.deepEqual(dimensions, [width, width]);
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  }
});

before(async () => {
  execFileSync(process.execPath, [join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--outDir', 'dist-demo'], {
    cwd: ROOT,
    env: { ...process.env, VITE_MOCK: '1' },
    stdio: 'ignore',
  });

  server = createServer((req, res) => {
    const path = decodeURIComponent(req.url.split('?')[0]);
    const file = path === '/' ? join(OUT, 'index.html') : join(OUT, path);
    const target = existsSync(file) && extname(file) ? file : join(OUT, 'index.html');

    res.writeHead(200, { 'Content-Type': TYPES[extname(target)] || 'application/octet-stream' });
    res.end(readFileSync(target));
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;

  browser = await chromium.launch();
  page = await browser.newPage({ viewport: VIEWPORT, locale: 'ru-RU' });

  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => consoleErrors.push(String(error)));
}, { timeout: 180000 });

after(async () => {
  if (browser) await browser.close();
  if (server) await new Promise((resolve) => server.close(resolve));
  rmSync(OUT, { recursive: true, force: true });
});

/** Открыть вкладку нижней панели */
const openTab = async (label) => {
  await page.getByRole('button', { name: label, exact: true }).click();
};

const section = (title) => page.locator('.section', { has: page.getByRole('heading', { name: title }) });

test('вход в кабинет доходит до программы', async () => {
  await page.goto(origin);

  // Вход по почте — главный путь с 27.09.2026 (Telegram убран): адрес,
  // код из письма, имя и две отдельные отметки согласия (156-ФЗ). Ссылку
  // тренера в демо взять неоткуда, а пройти вход целиком надо.
  await page.fill('input[type=email]', 'demo@example.com');
  await page.getByRole('button', { name: 'Прислать код' }).click();
  await page.locator('input[autocomplete=one-time-code]').fill('123456');
  await page.fill('input[autocomplete=name]', 'Анна Морозова');
  await page.getByRole('button', { name: 'Далее' }).click();
  const checks = page.locator('.consent input[type=checkbox]');
  await checks.nth(0).check();
  await checks.nth(1).check();
  await page.getByRole('button', { name: 'Создать кабинет' }).click();

  await page.getByRole('button', { name: 'Тренировки', exact: true }).waitFor({ timeout: 60000 });

  await openTab('Тренировки');
  await page.getByRole('heading', { name: /Тренировка 1/ }).waitFor({ timeout: 20000 });
});

/**
 * FT-574: вход клиента и вход тренера — две страницы. Каждый сценарий —
 * в своём окне: основной `page` уже вошёл клиентом.
 */
const loginWindow = async () => {
  const context = await browser.newContext({ viewport: VIEWPORT, locale: 'ru-RU' });
  const p = await context.newPage();
  p.on('pageerror', (error) => consoleErrors.push(String(error)));
  return { context, p };
};

test('вернувшийся клиент: почта → код → сразу кабинет; «назад» между шагами — на этой же странице', async () => {
  const { context, p } = await loginWindow();
  try {
    await p.goto(origin);
    await p.getByRole('heading', { name: 'Войти или создать кабинет' }).waitFor({ timeout: 30000 });
    assert.equal(await p.locator('.signin__steps li').count(), 2, 'шаги входа видны сразу: почта и код');
    await p.fill('input[type=email]', 'back@example.com');
    await p.getByRole('button', { name: 'Прислать код' }).click();
    await p.getByText('Код отправлен на').waitFor();
    // Back браузера — к почте, а не со страницы
    await p.goBack();
    await p.locator('input[type=email]').waitFor({ timeout: 5000 });
    assert.equal(new URL(p.url()).pathname, '/', 'остались на странице клиента');
    assert.equal(await p.locator('input[type=email]').inputValue(), 'back@example.com', 'почта не стёрлась');
    await p.getByRole('button', { name: 'Прислать код' }).click();
    await p.locator('input[autocomplete=one-time-code]').fill('123456');
    await p.getByRole('button', { name: 'Тренировки', exact: true }).waitFor({ timeout: 60000 });
    assert.equal(await p.locator('input[autocomplete=name]').count(), 0, 'имя у вернувшегося не спрашивали');
  } finally { await context.close(); }
});

test('код — только цифры; «Вставить код» берёт код из фразы и сразу проверяет', async () => {
  const context = await browser.newContext({ viewport: VIEWPORT, locale: 'ru-RU', permissions: ['clipboard-read', 'clipboard-write'] });
  const p = await context.newPage();
  p.on('pageerror', (error) => consoleErrors.push(String(error)));
  try {
    await p.goto(origin);
    await p.fill('input[type=email]', 'back@example.com');
    await p.getByRole('button', { name: 'Прислать код' }).click();
    const cells = p.locator('input[autocomplete=one-time-code]');
    await cells.pressSequentially('AB12');
    assert.equal(await cells.inputValue(), '12', 'буквы в код не попадают');
    await p.evaluate(() => navigator.clipboard.writeText('Ваш код для входа: 123456'));
    await p.getByRole('button', { name: 'Вставить код' }).click();
    await p.locator('.otp--checking').waitFor({ timeout: 2000 });
    await p.getByRole('button', { name: 'Тренировки', exact: true }).waitFor({ timeout: 60000 });
  } finally { await context.close(); }
});
test('неверный код: круг краснеет, крестик, затем пустой ряд для новой попытки', async () => {
  const context = await browser.newContext({ viewport: VIEWPORT, locale: 'ru-RU' });
  const p = await context.newPage();
  p.on('pageerror', (error) => consoleErrors.push(String(error)));
  try {
    await p.goto(origin);
    await p.fill('input[type=email]', 'back@example.com');
    await p.getByRole('button', { name: 'Прислать код' }).click();
    const cells = p.locator('input[autocomplete=one-time-code]');
    await cells.fill('000000');
    await p.locator('.otp--checking').waitFor({ timeout: 2000 });
    await p.locator('.otp--failed').waitFor({ timeout: 8000 });
    await p.getByText('Код не подошёл.').waitFor();
    await p.locator('.otp--input').waitFor({ timeout: 5000 });
    assert.equal(await cells.inputValue(), '', 'ряд снова пустой');
  } finally { await context.close(); }
});
test('клавиатура iPhone не закрывает ячейки кода: страница сдвигается, ячейки по центру видимой части', async () => {
  const context = await browser.newContext({ viewport: VIEWPORT, locale: 'ru-RU', reducedMotion: 'reduce' });
  const p = await context.newPage();
  p.on('pageerror', (error) => consoleErrors.push(String(error)));
  // Как в Safari: окно той же высоты, а видимая часть над клавиатурой — меньше
  await p.addInitScript(() => {
    const listeners = new Set();
    const vv = { height: 844, offsetTop: 0, offsetLeft: 0, width: 390, scale: 1,
      addEventListener: (type, fn) => listeners.add(fn), removeEventListener: (type, fn) => listeners.delete(fn) };
    Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => vv });
    window.__keyboard = (h) => { vv.height = 844 - h; listeners.forEach((fn) => fn()); };
    window.__pan = (y) => { vv.offsetTop = y; listeners.forEach((fn) => fn()); };
  });
  try {
    await p.goto(origin);
    await p.fill('input[type=email]', 'back@example.com');
    await p.getByRole('button', { name: 'Прислать код' }).click();
    const cells = p.locator('input[autocomplete=one-time-code]');
    await cells.waitFor();
    await p.evaluate(() => window.__keyboard(336));
    // Касание ячеек — фокус в неподвижное поле вверху экрана (в body)
    await p.locator('.signin__otp .otp').click();
    assert.equal(await p.evaluate(() => document.activeElement.autocomplete), 'one-time-code');
    assert.equal(await p.evaluate(() => document.activeElement.parentElement === document.body), true, 'поле не двигают сдвиги страницы');
    const visible = () => p.waitForFunction(() => {
      const vv = window.visualViewport;
      const r = document.querySelector('.signin__otp .otp').getBoundingClientRect();
      return r.top - vv.offsetTop >= 0 && r.bottom - vv.offsetTop <= vv.height;
    }, null, { timeout: 3000 });
    await visible();
    assert.equal(await p.evaluate(() => window.scrollY), 0, 'без прокрутки — только сдвиг экрана');
    // Повторные касания при открытой клавиатуре — экран стоит (запись владельца 15.10.2026)
    const shifted = await p.evaluate(() => document.querySelector('main').style.transform);
    assert.ok(shifted, 'экран поднят над клавиатурой');
    for (let t = 0; t < 3; t += 1) {
      await p.locator('.signin__otp .otp').click();
      assert.equal(await p.evaluate(() => document.querySelector('main').style.transform), shifted, 'касание не сдвигает экран');
      assert.equal(await p.evaluate(() => document.activeElement.autocomplete), 'one-time-code', 'фокус остаётся в поле');
    }
    // Safari сдвинул видимую часть — ячейки всё равно на виду
    await p.evaluate(() => window.__pan(120));
    await visible();
    await cells.blur();
    await p.waitForFunction(() => !document.querySelector('main').style.transform, null, { timeout: 3000 });
  } finally { await context.close(); }
});
test('почта тренера на странице клиента ведёт на вход тренера с той же почтой; Back — обратно', async () => {
  const { context, p } = await loginWindow();
  try {
    await p.goto(origin);
    await p.fill('input[type=email]', 'owner@example.com');
    await p.getByRole('button', { name: 'Прислать код' }).click();
    await p.getByText('Это почта тренера.').waitFor();
    assert.equal(await p.getByRole('button', { name: 'Прислать код' }).count(), 0, 'главное действие — вход тренера');
    await p.getByRole('button', { name: 'Войти как тренер' }).click();
    await p.getByRole('heading', { name: 'Кабинет тренера' }).waitFor();
    assert.equal(new URL(p.url()).pathname, '/trainer');
    assert.equal(await p.locator('input[type=email]').inputValue(), 'owner@example.com');
    await p.goBack();
    await p.getByRole('heading', { name: 'Войти или создать кабинет' }).waitFor({ timeout: 5000 });
    assert.equal(new URL(p.url()).pathname, '/');
  } finally { await context.close(); }
});

test('тренер входит на /trainer; после выхода устройство открывает вход тренера', async () => {
  const { context, p } = await loginWindow();
  try {
    await p.goto(origin + '/trainer');
    await p.getByRole('heading', { name: 'Кабинет тренера' }).waitFor({ timeout: 30000 });
    assert.equal(await p.getByRole('button', { name: /Вход для клиентов/ }).count(), 1, 'путь к входу клиента есть');
    await p.fill('input[type=email]', 'owner@example.com');
    await p.getByRole('button', { name: 'Прислать код' }).click();
    await p.locator('input[autocomplete=one-time-code]').fill('123456');
    await p.getByRole('tab', { name: /^Все · / }).waitFor({ timeout: 60000 });
    assert.equal(new URL(p.url()).pathname, '/', 'кабинет — с адреса приложения');
    // Вход кончился — на корне снова вход тренера
    await p.evaluate(() => localStorage.removeItem('auth_token_v1'));
    await p.goto(origin);
    await p.getByRole('heading', { name: 'Кабинет тренера' }).waitFor({ timeout: 30000 });
    assert.equal(new URL(p.url()).pathname, '/trainer');
    await p.getByRole('button', { name: /Вход для клиентов/ }).click();
    await p.getByRole('heading', { name: 'Войти или создать кабинет' }).waitFor();
    assert.equal(new URL(p.url()).pathname, '/');
  } finally { await context.close(); }
});

test('не тренер на /trainer: после кода — заявка с условиями для тренеров', async () => {
  const { context, p } = await loginWindow();
  try {
    await p.goto(origin + '/trainer');
    await p.fill('input[type=email]', 'new@example.com');
    await p.getByRole('button', { name: 'Прислать код' }).click();
    await p.getByText(/только если адрес открывает кабинет тренера/).waitFor();
    await p.locator('input[autocomplete=one-time-code]').fill('123456');
    await p.fill('input[autocomplete=name]', 'Ольга');
    await p.getByRole('button', { name: 'Далее' }).click();
    await p.getByText('Шаг 2 из 2 · Условия').waitFor();
    const checks = p.locator('.consent input[type=checkbox]');
    await checks.nth(0).check();
    await checks.nth(1).check();
    assert.equal(await p.getByRole('link', { name: 'условия для тренеров' }).count(), 1);
    await p.getByRole('button', { name: 'Отправить заявку' }).click();
    await p.getByText('Заявка на кабинет тренера отправлена.', { exact: false }).waitFor();
  } finally { await context.close(); }
});

test('три игры доступны тестовому клиенту и скрыты без серверного разрешения', async () => {
  try {
  await page.getByRole('button', { name: 'Меню', exact: true }).click();
  await page.getByRole('button', { name: /^Игры/ }).click();
  await page.getByRole('button', { name: /Тренер в планке/ }).click();
  await page.getByRole('button', { name: 'Поставить тренера в планку' }).waitFor();
  await page.getByRole('button', { name: 'Свернуть игру', exact: true }).click();
  await page.getByRole('button', { name: 'Меню', exact: true }).click();
  await page.getByRole('button', { name: /^Игры/ }).click();
  await page.getByRole('button', { name: /На самокате до зала/ }).click();
  await page.locator('.app-menu__tile').first().waitFor({ state: 'hidden' });
  const shell = await page.locator('.game-shell--scooter').evaluate(el => {
    const box = el.getBoundingClientRect();
    const header = document.querySelector('.app__header');
    return { position: getComputedStyle(el).position, width: box.width, height: box.height, locked: document.documentElement.classList.contains('game-is-open'), backgroundInert: header?.inert, backgroundHidden: header?.getAttribute('aria-hidden') };
  });
  assert.deepEqual(shell, { position: 'fixed', width: VIEWPORT.width, height: VIEWPORT.height, locked: true, backgroundInert: true, backgroundHidden: 'true' });
  mkdirSync(join(ROOT, 'reports/scooter'), { recursive: true });
  await page.screenshot({ path: join(ROOT, 'reports/scooter/app-ready.png'), fullPage: true });
  await page.getByRole('button', { name: 'В путь', exact: true }).click();
    if (await page.getByRole('button', { name: 'Поехали', exact: true }).isVisible()) await page.getByRole('button', { name: 'Поехали', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('[data-scooter=viewport]')?.dataset.phase === 'playing');
  await page.locator('[data-scooter=scene]').click({ position: { x: 40, y: 420 } });
  await page.waitForFunction(() => document.querySelector('[data-scooter=viewport]')?.dataset.lane === '0', null, { timeout: 3000 });
  await page.waitForFunction(() => Number(document.querySelector('[data-scooter=distance]').textContent.replace(/\s/g, '')) > 30);
  await page.screenshot({ path: join(ROOT, 'reports/scooter/app-playing.png'), fullPage: true });
  await page.getByRole('button', { name: 'Меню игры', exact: true }).click();
  await page.getByRole('button', { name: 'Свернуть игру', exact: true }).click();
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains('game-is-open') || document.querySelector('.app__header').inert), false);
  await page.getByRole('button', { name: 'Тренировки', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Меню', exact: true }).click();
  await page.getByRole('button', { name: /^Игры/ }).click();
  await page.getByRole('button', { name: /Три в ряд/ }).click();
  await page.getByRole('button', { name: 'Играть', exact: true }).click();
  await page.getByRole('button', { name: 'Подсказка', exact: true }).click();
  await page.waitForFunction(() => document.querySelectorAll('.match-tile.is-hint').length === 2);
  const cells = await page.locator('.match-tile.is-hint').evaluateAll(els => els.map(el => el.dataset.cell));
  for (const at of cells) await page.locator(`[data-cell="${at}"]`).click();
  await page.waitForFunction(() => document.querySelector('.match-game')?.dataset.busy === 'false');
  assert.equal(await page.locator('[data-match=moves]').innerText(), '19');
  mkdirSync(join(ROOT, 'reports/match'), { recursive: true });
  await page.screenshot({ path: join(ROOT, 'reports/match/app-playing-390.png'), fullPage: true });
  await page.getByRole('button', { name: 'Закрыть игру', exact: true }).click();
  const normalContext = await browser.newContext({ storageState: await page.context().storageState(), viewport: VIEWPORT });
  const normal = await normalContext.newPage();
  try {
    await normal.goto(origin + '?mockPlank=0');
    await normal.getByRole('button', { name: 'Меню', exact: true }).click();
    await normal.waitForFunction(() => !Array.from(document.querySelectorAll('.app-menu__tile')).some(el => el.textContent.includes('Тренер в планке')));
    assert.equal(await normal.getByRole('button', { name: /Тренер в планке/ }).count(), 0);
    assert.equal(await normal.getByRole('button', { name: /На самокате до зала/ }).count(), 0);
    assert.equal(await normal.getByRole('button', { name: /Три в ряд/ }).count(), 0);
    assert.equal(await normal.getByRole('button', { name: /Карьера в фитнесе/ }).count(), 0);
    assert.equal(await normal.getByRole('button', { name: /^Игры/ }).count(), 0);
  } finally { await normalContext.close(); }
  } catch (error) {
    console.error('Game QA:', error, await page.locator('[data-scooter=viewport]').evaluateAll(els => els.map(el => ({ phase: el.dataset.phase, lane: el.dataset.lane }))));
    throw error;
  }
});

test('карьера в фитнесе: ступень, задание в игре с целью и возврат в карьеру', async () => {
  await page.getByRole('button', { name: 'Меню', exact: true }).click();
  await page.getByRole('button', { name: /^Игры/ }).click();
  await page.getByRole('button', { name: /Карьера в фитнесе/ }).click();
  await page.getByText('Ступень 1 из 10').waitFor();
  await page.getByRole('heading', { name: 'Тренировки на улице' }).waitFor();
  assert.equal(await page.locator('.career-ladder li').count(), 10);
  // Без зарплаты бонусы не купить
  assert.equal(await page.getByRole('button', { name: /^Купить Протеин/ }).isDisabled(), true);
  await page.locator('.career-mission', { hasText: 'Три в ряд' }).getByRole('button', { name: 'Играть' }).click();
  await page.locator('.career-note', { hasText: 'Глава 1: 24 хода' }).waitFor();
  assert.equal(await page.locator('[data-match=moves]').innerText(), '24', 'ходы из задания первой ступени');
  await page.getByRole('button', { name: 'Выйти из игры', exact: true }).click();
  await page.getByText('Ступень 1 из 10').waitFor();
  await page.locator('.career-mission', { hasText: 'На самокате до зала' }).getByRole('button', { name: 'Играть' }).click();
  await page.locator('.career-note', { hasText: 'Проехать 200 м' }).waitFor();
  assert.equal(await page.locator('.difficulty-picker').isVisible(), false, 'режим задан заданием');
  await page.getByRole('button', { name: 'К карьере', exact: true }).click();
  await page.getByRole('button', { name: 'Свернуть карьеру', exact: true }).click();
  await page.getByRole('button', { name: 'Тренировки', exact: true }).waitFor();
  // Обычная игра из меню — снова без задания
  await page.getByRole('button', { name: 'Меню', exact: true }).click();
  await page.getByRole('button', { name: /^Игры/ }).click();
  await page.getByRole('button', { name: /Три в ряд/ }).click();
  assert.equal(await page.locator('.career-note').count(), 0);
  assert.equal(await page.locator('[data-match=moves]').innerText(), '20');
  await page.getByRole('button', { name: 'Выйти из игры', exact: true }).click();
});

test('карьера: бонус в задании, пауза ведёт в карьеру, после финала бонусы не продаются', async () => {
  const context = await browser.newContext({ storageState: await page.context().storageState(), viewport: VIEWPORT, locale: 'ru-RU' });
  const p = await context.newPage();
  const errors = []; p.on('pageerror', error => errors.push(String(error)));
  const open = async state => {
    await p.goto(origin);
    // Ключ карьеры строится из кабинета так же, как в App.jsx
    await p.evaluate(state => {
      const me = JSON.parse(localStorage.getItem('api_cache_v1:me|{}')).data;
      localStorage.setItem('ft.career.v1:' + [me.identityType, me.chatId || me.email || '', me.member || ''].join(':'), JSON.stringify({ version: 1, rank: 3, done: { scooter: false, plank: false, match: false }, coins: 5000, items: { energy: 0, cheat: 0, protein: 1 }, finished: false, earned: 0, ...state }));
    }, state);
    await p.reload();
    await p.getByRole('button', { name: 'Меню', exact: true }).click({ timeout: 60000 });
    await p.getByRole('button', { name: /^Игры/ }).click();
    await p.getByRole('button', { name: /Карьера в фитнесе/ }).click();
    await p.locator('.career-step').first().waitFor();
  };
  try {
    await open({});
    const card = p.locator('.career-mission', { hasText: 'Три в ряд' });
    assert.match(await card.locator('.career-boost').innerText(), /Протеин \(1\): \+3 хода в задании «Три в ряд»/, 'название игры не теряет заглавную');
    assert.equal(await card.locator('small').innerText(), 'Зарплата +300 монет', '«монет» не отрывается от суммы на узком экране');
    assert.equal(await card.getByRole('button', { name: 'Играть' }).evaluate(el => getComputedStyle(el).fontWeight), '850', 'сброс шрифта не перебивает кнопку');
    await card.locator('input[type=checkbox]').check();
    await card.getByRole('button', { name: 'Играть' }).click();
    await p.locator('.career-note', { hasText: 'Протеин: +3 хода в задании «Три в ряд»' }).waitFor();
    await p.waitForFunction(() => !document.querySelector('.match-primary')?.disabled);
    await p.locator('.match-primary').click();
    assert.equal(await p.locator('[data-match=moves]').innerText(), '21', '18 ходов ступени и 3 от протеина');
    await p.getByRole('button', { name: 'Пауза', exact: true }).click();
    await p.getByRole('button', { name: 'Вернуться в карьеру', exact: true }).click();
    await p.getByText('Ступень 4 из 10').waitFor();
    assert.equal(await p.locator('.career-boost').count(), 0, 'протеин списан при запуске');
    // Пройденная карьера: заданий нет — и бонусы взять некуда
    await open({ rank: 9, done: { scooter: true, plank: true, match: true }, finished: true });
    await p.getByRole('heading', { name: 'Собственник сети' }).waitFor();
    assert.equal(await p.getByRole('heading', { name: 'Бонусы' }).count(), 0);
    assert.equal(await p.locator('.career-next').innerText(), 'Карьера пройдена');
    assert.equal(await p.getByRole('button', { name: 'Начать карьеру заново' }).count(), 1);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

/**
 * Первое упражнение блока терялось: строка с заголовком «Тренировка»
 * пропускалась целиком, а у части тренеров в ней же стоит первое
 * упражнение. Снаружи это выглядело так, что тренировка начинается со
 * второго.
 */
test('в блоке видны все упражнения, включая первое', async () => {
  const block = section('Тренировка 1 — верх');

  // Тренировка свёрнута: упражнения — по нажатию на «Упражнения»
  assert.equal(await block.locator('.exercise').count(), 0, 'по умолчанию свёрнута');
  await block.locator('.plan__toggle').click();
  await assert.doesNotReject(block.getByText('Жим лёжа', { exact: true }).waitFor({ timeout: 5000 }));
  assert.equal(await block.locator('.exercise').count(), 4, 'ни одно упражнение не потерялось');
});

/**
 * Вес со строк программы убран намеренно: в листе месяца это план
 * тренера, занятие его не переписывает, и число рядом с упражнением
 * читалось как «твой рабочий вес».
 */
test('в программе нет весов — только подходы и повторы', async () => {
  const block = section('Тренировка 1 — верх');

  assert.equal(await block.locator('.exercise__weight').count(), 0);
  await assert.doesNotReject(block.getByText('4 × 8').waitFor({ timeout: 5000 }));
});

/** Суперсет в таблице не подписан словом — он должен собраться в группу */
test('суперсет показан одной группой с числом кругов', async () => {
  await section('Тренировка 2 — низ').locator('.plan__toggle').click();
  const group = section('Тренировка 2 — низ').locator('.superset');

  assert.equal(await group.count(), 1);
  // Число кругов — у скобки справа, один раз на группу
  const count = group.locator('.superset__count');
  await assert.doesNotReject(count.waitFor({ timeout: 5000 }));
  assert.equal((await count.innerText()).replace(/\s+/g, ' ').trim(), '3 круга');
  assert.equal(await group.locator('.exercise').count(), 2, 'в группе оба упражнения');
});

/**
 * FT-570: один раздел «Тренажёр и техника»; внутри по порядку настройка
 * тренажёра (один источник), техника с ошибкой один раз, мышцы. С варианта
 * А2 (24.10.2026) — кнопкой «Техника», текст — листом снизу. Своя настройка
 * клиента — на виду, плашкой в карточке.
 */
test('в активной тренировке один раздел: настройка, техника, мышцы', async (t) => {
  // Своя сессия: ошибка справки не оставляет занятие открытым для следующих тестов.
  const context = await browser.newContext({ viewport: VIEWPORT, locale: 'ru-RU' });
  t.after(() => context.close());
  const page = await context.newPage();
  page.on('pageerror', error => consoleErrors.push(String(error)));
  await page.goto(origin);
  await page.evaluate(() => localStorage.setItem('auth_token_v1', 'demo-session'));
  await page.reload();
  await page.getByRole('button', { name: 'Тренировки', exact: true }).click();
  await page.locator('.section', { has: page.getByRole('heading', { name: 'Тренировка 2 — низ' }) }).getByRole('button', { name: 'Начать тренировку' }).click();
  await page.getByRole('heading', { name: 'Тренировка 2 — низ' }).first().waitFor({ timeout: 20000 });

  const squat = page.locator('.workout__exercise').filter({ hasText: 'Присед со штангой' });
  // 15.11.2026: развёрнуто только текущее (беговая дорожка) — присед раскрываем строкой-сводкой
  await squat.locator('.workout__ex-fold').click();
  const chip = squat.locator('.workout__about');
  await chip.first().waitFor({ timeout: 10000 });
  assert.equal(await chip.count(), 1, 'справка — одной кнопкой');
  await squat.getByRole('button', { name: /Крюки на 4-й · Упоры на 2-й/ }).waitFor({ timeout: 5000 });
  await chip.first().click();
  // Лист упражнения (15.11.2026): техника и тренажёр — вкладками одного листа
  const about = page.locator('.tech-sheet');
  await about.locator('.ts-steps, .ts-empty').first().waitFor({ timeout: 5000 });
  assert.equal(await about.locator('.ts-stat--mus .muscles__figure').count(), 1, 'мышцы — фигурой в плитке');
  assert.equal(await about.locator('.ts-now').count(), 1, 'какой подход сейчас');
  let text = await about.evaluate((d) => d.textContent);
  assert.ok(!text.includes('Силовая рама'), 'тренажёр — на своей вкладке');
  assert.equal(await squat.locator('.workout__machine-btn').count(), 0, 'отдельной кнопки «Тренажёр» нет');
  await about.getByRole('tab', { name: 'Тренажёр' }).click();
  text = await about.evaluate((d) => d.textContent);
  assert.ok(text.includes('Силовая рама у окна') && text.includes('Крюки на 4-й, упоры на 2-й'), 'тренажёр и настройка клиента');
  await page.keyboard.press('Escape');
  await about.waitFor({ state: 'detached', timeout: 5000 });
  assert.equal(await squat.getByRole('button', { name: /Крюки на 4-й · Упоры на 2-й/ }).isVisible(), true, 'своя настройка на виду');

  await page.getByRole('button', { name: 'Ещё', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Отменить занятие' }).click();
  await page.locator('.workout__confirm').getByRole('button', { name: 'Отменить занятие', exact: true }).click();
  await swipe(page, { x: 4, y: 420 }, { x: 340, y: 420 });
});

/**
 * Полный круг: провести тренировку и вернуться к программе. Проверяем
 * то, ради чего экран и сделан, — что проведённый блок помечен и ведёт к
 * настоящим весам.
 */
test('тренировку можно провести, и блок становится проведённым', async () => {
  await section('Тренировка 1 — верх').getByRole('button', { name: 'Начать тренировку' }).click();
  await page.getByRole('heading', { name: 'Тренировка 1 — верх' }).first().waitFor({ timeout: 20000 });

  // Отмечаем первый подход первого упражнения оценкой (галочки нет с 03.10.2026)
  await page.getByLabel('Таймер отдыха').selectOption('60');
  // Отдых, оставшийся от прошлых шагов, — закрыть: экран отдыха на весь экран
  const left = page.getByRole('button', { name: 'Закончить отдых' });
  if (await left.isVisible().catch(() => false)) await left.click();
  const first = page.locator('.workout__set').first();
  await first.getByRole('textbox').nth(1).fill('8');
  await page.locator('.workout__effort-btn--ok').first().click();

  // Отдых — на весь экран; закрыть можно только кнопкой
  const rest = page.locator('.rest-screen');
  await rest.waitFor({ timeout: 5000 });
  assert.ok(await rest.isVisible(), 'отдых на весь экран');
  await page.getByRole('button', { name: 'Закончить отдых' }).click();
  await rest.waitFor({ state: 'detached', timeout: 5000 });

  // Прошлый вес — подсказка рядом с планом: по ней в зале решают,
  // добавлять ли сегодня.
  // «Было» на всё упражнение убрано (03.10.2026): прошлый раз — у каждого
  // подхода своей строкой, и только когда есть история клиента
  assert.equal(await page.locator('.workout__exercise').first().getByText('было 70').count(), 0);


  // Клиент название и вид упражнения не меняет (владелец, 09.10.2026) —
  // название текстом, не кнопкой; меняет это тренер
  const firstExercise = page.locator('.workout__exercise').first();
  assert.equal(await firstExercise.locator('.workout__name-tap').count(), 0);

  // FT-565: повторы могут стереть уже после отметки подхода. Завершение
  // должно назвать проблемную строку и оставить занятие доступным для правки.
  // FT-802: на виду — следующий подход; отмеченный открывается своим столбиком
  await firstExercise.getByRole('button', { name: /^Подход 1, сделан/ }).click();
  await first.getByRole('textbox').nth(1).fill('');
  await page.getByRole('button', { name: 'Завершить', exact: true }).click();
  await page.locator('.workout__confirm').getByRole('button', { name: 'Завершить', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: 'Жим лёжа, подход 1: Введите число повторов.' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Продолжить тренировку', exact: true }).count(), 0);
  await first.getByRole('textbox').nth(1).fill('8');

  await page.getByRole('button', { name: 'Завершить', exact: true }).click();
  await page.locator('.workout__confirm').getByRole('button', { name: 'Завершить', exact: true }).click();

  // Журнал открыт ВНУТРИ экрана программы, поэтому назад ведёт «К
  // программе», а не вкладка внизу: вкладка уже выбрана, и нажатие на неё
  // ничего не закрывает.
  // «К программе» убрано (09.10.2026): назад — смахнуть вправо
  await swipe(page, { x: 4, y: 420 }, { x: 340, y: 420 });

  // Проведённая тренировка уезжает во вторую вкладку: наверху очереди
  // должна оставаться та, которую делать следующей.
  await page.getByRole('tab', { name: /^Сделано/ }).click({ timeout: 20000 });

  // FT-791: во «Сделано» — строка-итог: кольцо, дата, подходы, объём;
  // нажатие — веса занятия
  const done = section('Тренировка 1 — верх');
  await done.waitFor({ timeout: 20000 });
  await assert.doesNotReject(done.locator('.pc-ring').waitFor({ timeout: 5000 }), 'кольцо доли подходов');
  await assert.doesNotReject(done.getByText(/\d+ подход/).waitFor({ timeout: 5000 }), 'сколько сделано');

  await done.getByRole('button', { name: 'Посмотреть веса' }).click();
  await page.getByRole('heading', { name: 'Тренировка 1 — верх' }).first().waitFor({ timeout: 20000 });
});

/**
 * Замер вносят с телефона сразу после весов. Проверяем и отказ: пустая
 * форма должна объяснять, чего от человека ждут, а не молчать погасшей
 * кнопкой.
 */
/**
 * Наверху очереди — следующая невыполненная. К середине месяца
 * проведённых больше, чем оставшихся, и они отодвигали бы её вниз.
 */
test('проведённая тренировка уходит из очереди', async () => {
  // «К программе» убрано (09.10.2026): назад — смахнуть вправо
  await swipe(page, { x: 4, y: 420 }, { x: 340, y: 420 });
  await page.getByRole('tab', { name: /^В очереди/ }).click({ timeout: 20000 });

  // Только видимый раздел: посещённые остаются в разметке спрятанными
  const titles = await page.locator('#root main:not([hidden]) .section__title').allInnerTexts();

  assert.equal(titles.includes('Тренировка 1 — верх'), false, 'проведённой в очереди нет');
  assert.equal(titles[0], 'Тренировка 2 — низ', 'наверху следующая невыполненная');
});

test('замер записывается, а пустая форма объясняет отказ', async () => {
  await openTab('Прогресс');
  await page.getByRole('button', { name: 'Записать замер' }).click({ timeout: 20000 });

  await page.getByRole('button', { name: 'Записать' }).click();
  await assert.doesNotReject(
    page.getByText('Введите хотя бы один показатель.').waitFor({ timeout: 5000 }),
  );

  await page.getByRole('textbox', { name: 'Вес, кг' }).fill('75,4');
  await page.getByRole('button', { name: 'Записать' }).click();

  await assert.doesNotReject(page.getByText(/Замер за .* записан/).waitFor({ timeout: 20000 }));
});

/**
 * Профиль — пункт бокового меню, открывается отдельным экраном. Заполняют его между делом, поэтому проверяем
 * не «форма есть», а то, что незаполненное не мешает сохранить, а мусор
 * объясняет себя.
 */
test('профиль сохраняется и объясняет опечатку', async () => {
  await page.getByRole('button', { name: 'Меню', exact: true }).click();
  await page.getByRole('button', { name: /Мои данные/ }).click();
  await page.getByRole('textbox', { name: 'Рост, см' }).waitFor({ timeout: 10000 });

  await page.getByRole('textbox', { name: 'Рост, см' }).fill('17');
  await page.getByRole('button', { name: 'Сохранить' }).click();

  await assert.doesNotReject(
    page.getByText(/от 100 до 250/).waitFor({ timeout: 10000 }),
    'опечатку в росте не записываем молча',
  );

  await page.getByRole('textbox', { name: 'Рост, см' }).fill('168');
  await page.getByRole('button', { name: 'Сохранить' }).click();

  await assert.doesNotReject(page.getByText('Сохранено.').waitFor({ timeout: 10000 }));

  // Telegram с экрана убран (15.10.2026); почта — просто «Почта»
  assert.equal(await page.getByRole('textbox', { name: 'Имя пользователя' }).count(), 0);
  assert.equal(await page.getByRole('textbox', { name: 'Почта', exact: true }).count(), 1);
});

/**
 * Правка программы — тренерская работа, и у клиента её быть не должно.
 *
 * Сам редактор живёт в тренерской оболочке, которую этот проход не
 * открывает: вход туда — отдельный сценарий, и покрывать его надо
 * отдельно. А вот то, что клиенту он не достаётся, проверяется здесь и
 * стоит одной строки: права — это не то, о чём узнают из отчёта.
 */
test('клиенту правка программы не предлагается', async () => {
  const forbidden = ['Изменить программу', 'Новый месяц', 'Сохранить программу'];

  for (const label of forbidden) {
    assert.equal(await page.getByRole('button', { name: label }).count(), 0, label);
  }
});

test('клиенты: добавление перенесено из шапки к поиску и открывает обе формы', async () => {
  const context = await browser.newContext({ viewport: VIEWPORT, locale: 'ru-RU' });
  const phone = await context.newPage();
  try {
    await phone.goto(origin + '/?mockRole=trainer');
    await phone.evaluate(() => localStorage.setItem('auth_token_v1', 'demo-session'));
    await phone.goto(origin + '/?mockRole=trainer');
    const header = phone.locator('.app__bar');
    await header.getByRole('button', { name: 'Новый клиент', exact: true }).waitFor({ state: 'detached', timeout: 5000 });
    const add = phone.getByRole('button', { name: 'Добавить клиента', exact: true });
    await add.scrollIntoViewIfNeeded();
    await add.click();
    await phone.getByRole('menuitem', { name: 'Добавить клиента', exact: true }).click();
    await phone.getByRole('textbox', { name: 'ФИО клиента', exact: true }).waitFor({ timeout: 5000 });
    await phone.getByRole('button', { name: 'Отмена', exact: true }).click();
    await add.click();
    await phone.getByRole('menuitem', { name: 'Привязать по ID или ссылке', exact: true }).click();
    await phone.getByRole('textbox', { name: /^ID клиента/ }).waitFor({ timeout: 5000 });
  } finally {
    await context.close();
  }
});

/**
 * У клиента журнала в меню нет (01.10.2026): всё проведённое — во вкладке
 * «Тренировки» → «Выполненные», свободная тренировка — кнопкой там же.
 */
test('клиент: журнала в меню нет, свободная тренировка — во вкладке', async () => {
  await page.goto(origin);
  await page.getByRole('button', { name: 'Тренировки', exact: true }).waitFor({ timeout: 30000 });
  await openTab('Тренировки');
  const free = page.getByRole('button', { name: 'Свободная тренировка' });
  await free.waitFor({ timeout: 20000 });

  await page.getByRole('button', { name: 'Меню', exact: true }).click();
  await page.getByRole('button', { name: /Мои данные/ }).waitFor({ timeout: 10000 });
  assert.equal(await page.getByRole('button', { name: /Журнал тренировок/ }).count(), 0, 'в меню журнала нет');

  await page.goto(origin);
  await openTab('Тренировки');
  await free.click();
  // Из вкладки — экран занятия; первое упражнение заготовки
  await page.getByText('Свободная тренировка').first().waitFor({ timeout: 10000 });
  if (process.env.SHOT_CLIENT_FREE) await page.screenshot({ path: process.env.SHOT_CLIENT_FREE });
  await swipe(page, { x: 4, y: 420 }, { x: 340, y: 420 });
  await page.getByRole('button', { name: 'Свободная тренировка' }).waitFor({ timeout: 10000 });
});

/**
 * «Как пользоваться» (FT-495): инструкция открывается из меню, а не только
 * кружком на «Обзоре»; закрывается крестиком.
 */
test('клиент: «Как пользоваться» открывается из меню', async () => {
  await page.goto(origin);
  await page.getByRole('button', { name: 'Меню', exact: true }).click();
  await page.locator('.app-menu__tile').filter({ hasText: 'Как пользоваться' }).click();
  // План трёх разборов, п. 5: меню открывает экран с турами и инструкцией,
  // строка инструкции — историю с этого кадра
  await assert.doesNotReject(page.getByText('Короткие туры', { exact: true }).waitFor({ timeout: 10000 }));
  await page.locator('.help-row--plain').first().click();
  const viewer = page.locator('.story');
  await assert.doesNotReject(viewer.getByRole('heading', { name: 'Вход' }).waitFor({ timeout: 5000 }), 'первый кадр — «Вход»');
  await viewer.getByRole('button', { name: 'Закрыть' }).click();
  await viewer.waitFor({ state: 'detached', timeout: 5000 });
});

test('тема и оформление всегда открываются из шапки', async () => {
  const context = await browser.newContext({ viewport: VIEWPORT, locale: 'ru-RU' });
  const phone = await context.newPage();
  try {
    await phone.addInitScript(() => localStorage.setItem('auth_token_v1', 'demo-session'));
    await phone.goto(origin);
    const theme = phone.getByRole('button', { name: /Включить (тёмную|светлую) тему/ });
    await theme.waitFor({ timeout: 20000 });
    const before = await phone.evaluate(() => document.documentElement.getAttribute('data-theme'));
    await theme.click();
    await phone.waitForFunction((value) => document.documentElement.getAttribute('data-theme') !== value, before);
    await phone.getByRole('button', { name: 'Оформление', exact: true }).click();
    await phone.locator('#root .app__title', { hasText: 'Оформление' }).waitFor({ timeout: 5000 });
  } finally {
    await context.close();
  }
});

/**
 * Вход по персональной ссылке — так клиенты попадают в кабинет.
 *
 * Здесь жили две поломки, которые видел только человек с телефоном.
 * Во встроенном браузере Telegram вместо входа стояла стена «Откройте в
 * Safari», и клиенты считали, что ссылка не грузится. А после входа
 * кабинет висел скелетом до ручной перезагрузки: загрузку, запущенную
 * сохранённым ключом, затирал сброс состояния на «Готово». Демо-сервер
 * отвечает мгновенно, поэтому гонка воспроизводится здесь каждый раз.
 *
 * Отдельный контекст с агентом iPhone-Telegram: свой localStorage, чтобы
 * не зависеть от входа по коду в первом сценарии.
 */
test('ссылка тренера из Telegram на iPhone открывает кабинет без перезагрузки', async () => {
  const context = await browser.newContext({
    viewport: VIEWPORT,
    locale: 'ru-RU',
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
  });
  const phone = await context.newPage();
  phone.on('pageerror', (error) => consoleErrors.push(String(error)));

  try {
    await phone.goto(origin + '/?access=' + 'A'.repeat(44));

    await phone.getByRole('heading', { name: 'Анна Морозова' }).waitFor({ timeout: 10000 });
    await assert.doesNotReject(
      phone.getByText(/открыть в Safari/i).first().waitFor({ timeout: 5000 }),
      'совет про Safari остаётся, но под входом',
    );

    await phone.getByRole('button', { name: 'Войти в кабинет' }).click();

    await assert.doesNotReject(
      phone.getByRole('button', { name: 'Тренировки', exact: true }).waitFor({ timeout: 10000 }),
      'кабинет открывается сам, без перезагрузки',
    );
    assert.equal(new URL(phone.url()).searchParams.has('access'), false, 'ключ ссылки убран из адреса');
  } finally {
    await context.close();
  }
});

/**
 * Жесты пальцем: смахнуть вправо — назад, потянуть вниз — обновить.
 *
 * Палец ведём настоящими событиями касания по кадрам, а не вызовом
 * функции: проверить надо ровно то, что делает человек, — с выбором
 * направления после первых пикселей и с решением на отпускании.
 */
async function swipe(page, from, to, { steps = 12, frameMs = 16 } = {}) {
  await page.evaluate(async ({ from, to, steps, frameMs }) => {
    const target = document.elementFromPoint(from.x, from.y) || document.body;
    const touch = (x, y) => new Touch({ identifier: 1, target, clientX: x, clientY: y });
    const fire = (type, x, y) => {
      const t = touch(x, y);
      target.dispatchEvent(new TouchEvent(type, {
        bubbles: true,
        cancelable: true,
        touches: type === 'touchend' ? [] : [t],
        targetTouches: type === 'touchend' ? [] : [t],
        changedTouches: [t],
      }));
    };
    const wait = () => new Promise((r) => setTimeout(r, frameMs));

    fire('touchstart', from.x, from.y);
    for (let i = 1; i <= steps; i += 1) {
      await wait();
      fire('touchmove', from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps);
    }
    await wait();
    fire('touchend', to.x, to.y);
  }, { from, to, steps, frameMs });
}

test('смахнуть вправо возвращает из «Моих данных», вниз — обновляет', async () => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: 'ru-RU',
    hasTouch: true,
    isMobile: true,
  });
  const phone = await context.newPage();
  phone.on('pageerror', (error) => consoleErrors.push(String(error)));

  try {
    await phone.goto(origin + '/?access=' + 'A'.repeat(44));
    await phone.getByRole('button', { name: 'Войти в кабинет' }).click();
    await phone.locator('#root .app__subtitle', { hasText: 'Обзор' }).waitFor({ timeout: 10000 });

    // Назад: из экрана меню пальцем вправо — на вкладку, откуда пришли
    await phone.getByRole('button', { name: 'Меню', exact: true }).click();
    await phone.getByRole('button', { name: /Мои данные/ }).click();
    await phone.locator('#root .app__title', { hasText: 'Мои данные' }).waitFor({ timeout: 5000 });
    // Меню закрывается с анимацией — пока оно в DOM, жесты выключены
    await phone.waitForFunction(() => document.body.style.overflow !== 'hidden', null, { timeout: 5000 });

    // Прямо по полям анкеты: над полем, где не печатают, «назад» работает
    await swipe(phone, { x: 60, y: 420 }, { x: 330, y: 430 });

    await assert.doesNotReject(
      phone.locator('#root .app__subtitle', { hasText: 'Обзор' }).waitFor({ timeout: 5000 }),
      'смахнули вправо — вернулись на обзор',
    );
    // Пока едет сцена, на ней копии экранов — дожидаемся настоящего
    await phone.waitForFunction(() => !document.querySelector('.swipeback'), null, { timeout: 3000 });

    // Возвращённый экран встаёт без лесенки появления: снимок уже показал
    // его целиком, и повторное проявление мигало
    assert.equal(
      await phone.evaluate(() => getComputedStyle(document.querySelector('#root .enter')).animationName),
      'none',
      'после жеста экран не проявляется заново',
    );
    // И не проявляется позже: снятие класса «после жеста» раньше
    // перезапускало анимацию на уже видимых блоках — они «мигали»
    await phone.waitForTimeout(900);
    assert.equal(
      await phone.evaluate(() => getComputedStyle(document.querySelector('#root .enter')).animationName),
      'none',
      'через секунду блоки не проявляются заново',
    );

    // Лента одна: разделы нижнего меню, а за последним — боковое меню.
    // Влево — следующий раздел; «вперёд» на прежний экран больше нет.
    await phone.waitForTimeout(700);
    await swipe(phone, { x: 330, y: 420 }, { x: 60, y: 430 });
    await phone.waitForFunction(() => !document.querySelector('.swipeback'), null, { timeout: 3000 });
    assert.equal(await phone.locator('#root .app__subtitle').textContent(), 'Тренировки', 'влево — следующий раздел');

    await swipe(phone, { x: 60, y: 420 }, { x: 330, y: 430 });
    await phone.waitForFunction(() => !document.querySelector('.swipeback'), null, { timeout: 3000 });
    assert.equal(await phone.locator('#root .app__subtitle').textContent(), 'Обзор', 'вправо — предыдущий');

    // Раздел, где уже были, не пересобирается: тот же экран и то же
    // место прокрутки — переход без задержки загрузки
    await phone.getByRole('button', { name: 'Тренировки', exact: true }).click();
    const scrolled = await phone.evaluate(() => {
      window.__kept = document.querySelector('#root main:not([hidden])');
      window.scrollTo(0, 300);
      return Math.round(window.scrollY);
    });
    assert.ok(scrolled > 0, 'раздел длинный — есть что прокрутить');
    await phone.getByRole('button', { name: 'Прогресс', exact: true }).click();
    await phone.evaluate(() => window.scrollTo(0, 0));
    await phone.getByRole('button', { name: 'Тренировки', exact: true }).click();
    assert.equal(await phone.evaluate(() => document.querySelector('#root main:not([hidden])') === window.__kept), true, 'тот же экран, не собран заново');
    assert.equal(await phone.evaluate(() => Math.round(window.scrollY)), scrolled, 'прокрутка на своём месте');
    await phone.getByRole('button', { name: 'Обзор', exact: true }).click();
    await phone.evaluate(() => window.scrollTo(0, 0));

    // Первый раздел — дальше вправо некуда: резина и возврат на место
    await swipe(phone, { x: 60, y: 420 }, { x: 330, y: 430 });
    await phone.waitForFunction(() => !document.querySelector('.swipeback'), null, { timeout: 3000 });
    assert.equal(await phone.locator('#root .app__subtitle').textContent(), 'Обзор', 'с первого раздела вправо некуда');

    // С последнего раздела влево — боковое меню тянется за пальцем, а
    // страница стоит на месте. Чуть потянули и медленно отпустили — меню
    // уезжает обратно.
    await phone.getByRole('button', { name: 'Питание', exact: true }).click();
    await phone.locator('#root .app__subtitle', { hasText: 'Питание' }).waitFor({ timeout: 5000 });
    await phone.waitForTimeout(300);
    await swipe(phone, { x: 330, y: 420 }, { x: 290, y: 422 }, { steps: 20, frameMs: 30 });
    assert.equal(await phone.locator('.swipeback').count(), 0, 'страница не съезжает');
    await phone.waitForFunction(() => document.body.style.overflow !== 'hidden', null, { timeout: 5000 });
    assert.equal(await phone.getByRole('button', { name: 'Закрыть меню' }).count(), 0, 'короткий жест меню не оставляет');
    await swipe(phone, { x: 330, y: 420 }, { x: 150, y: 430 });
    await assert.doesNotReject(
      phone.getByRole('button', { name: 'Закрыть меню' }).waitFor({ timeout: 3000 }),
      'за последним разделом — боковое меню',
    );
    await phone.getByRole('button', { name: 'Закрыть меню' }).click();
    await phone.waitForFunction(() => document.body.style.overflow !== 'hidden', null, { timeout: 5000 });

    // Короткое движение без скорости «назад» не делает: экран пружиной
    // возвращается на место
    await phone.getByRole('button', { name: 'Меню', exact: true }).click();
    await phone.getByRole('button', { name: /^Настройки Уведомления/ }).click();
    await phone.waitForFunction(() => document.body.style.overflow !== 'hidden', null, { timeout: 5000 });
    // На экране бокового меню нижнее меню уезжает, а не висит пустым
    assert.equal(await phone.locator('.tabbar').getAttribute('aria-hidden'), 'true', 'нижнее меню спрятано');
    await swipe(phone, { x: 60, y: 60 }, { x: 110, y: 62 }, { steps: 20, frameMs: 30 });
    await phone.waitForTimeout(700);
    assert.equal(await phone.locator('#root .app__title').textContent(), 'Настройки', 'короткий жест не уводит');

    // Потянули чуть-чуть и сразу коснулись экрана, пока страница пружиной
    // возвращалась (23.10.2026): касание останавливало пружину, и страница
    // оставалась сдвинутой — над шапкой занятия была видна прокрученная страница
    await swipe(phone, { x: 195, y: 160 }, { x: 195, y: 260 }, { steps: 8 });
    await phone.evaluate(() => {
      const target = document.elementFromPoint(195, 400) || document.body;
      const t = new Touch({ identifier: 2, target, clientX: 195, clientY: 400 });
      target.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [t], targetTouches: [t], changedTouches: [t] }));
      target.dispatchEvent(new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [t] }));
    });
    await assert.doesNotReject(
      phone.waitForFunction(() => [...document.querySelector('#root .app').children].every((el) => !el.style.transform), null, { timeout: 3000 }),
      'касание посреди пружины — страница всё равно вернулась на место',
    );

    // Потянуть вниз: индикатор докручивается до конца обновления и уходит
    await swipe(phone, { x: 195, y: 160 }, { x: 195, y: 520 }, { steps: 16 });
    await assert.doesNotReject(
      phone.locator('.pull--spinning').waitFor({ timeout: 3000 }),
      'потянули за порог — пошло обновление',
    );
    await assert.doesNotReject(
      phone.waitForFunction(() => !document.querySelector('.pull--spinning'), null, { timeout: 8000 }),
      'обновилось — индикатор ушёл',
    );
  } finally {
    await context.close();
  }
});

/**
 * Просмотр глазами клиента — из карточки клиента (01.10.2026: кнопка
 * «Глазами клиента» вместо пункта меню). Смахнули вправо с первого
 * раздела или «К карточке» — снова карточка этого клиента.
 */
test('игра на отдыхе у тестового клиента глазами тренера (FT-572); в меню — «Ещё → Игры»', async () => {
  const context = await browser.newContext({ viewport: VIEWPORT, locale: 'ru-RU', hasTouch: true, isMobile: true });
  const phone = await context.newPage();
  phone.on('pageerror', error => consoleErrors.push(String(error)));
  try {
    await phone.goto(origin + '/?mockRole=trainer');
    await phone.evaluate(() => localStorage.setItem('auth_token_v1', 'demo-session'));
    await phone.goto(origin + '/?mockRole=trainer');
    await phone.getByRole('tab', { name: /^Все · / }).click();
    await phone.locator('#root main:not([hidden]) .item').first().click();
    await phone.getByRole('button', { name: 'Глазами клиента' }).click();
    await phone.getByRole('button', { name: 'Меню', exact: true }).click();
    assert.equal(await phone.getByRole('button', { name: /Тренер в планке/ }).count(), 0);
    assert.equal(await phone.getByRole('button', { name: /^Игры/ }).count(), 0);
    await phone.getByRole('button', { name: 'Закрыть меню', exact: true }).click();
    await phone.getByRole('button', { name: 'К карточке', exact: true }).click();
    await phone.getByRole('button', { name: /Изменить карточку/ }).click();
    await phone.getByLabel('Тестовый клиент', { exact: true }).check();
    await phone.waitForFunction(() => !document.querySelector('.client-test input').disabled);
    await phone.getByRole('button', { name: 'Глазами клиента' }).click();
    await phone.getByRole('button', { name: 'Меню', exact: true }).click();
    await phone.getByRole('button', { name: /^Игры/ }).click();
    await phone.getByRole('button', { name: /Тренер в планке/ }).click();
    await phone.getByRole('button', { name: 'Поставить тренера в планку' }).waitFor();
    await phone.getByRole('button', { name: 'Свернуть игру', exact: true }).click();
    await phone.getByRole('button', { name: 'Тренировки', exact: true }).click();
    await phone.getByRole('button', { name: 'Начать тренировку', exact: true }).first().click();
    await phone.getByLabel('Таймер отдыха').selectOption('60');
    if (process.env.SHOT_PREVIEW_GAME) await phone.screenshot({ path: process.env.SHOT_PREVIEW_GAME });
    await phone.getByRole('button', { name: 'Тренер в планке', exact: true }).click();
    await phone.getByRole('button', { name: 'Поставить тренера в планку' }).waitFor();
    await phone.getByRole('button', { name: 'К отдыху', exact: true }).click();
    await phone.getByRole('button', { name: 'Закончить отдых', exact: true }).click();
    await phone.getByRole('button', { name: 'Ещё', exact: true }).click();
    await phone.getByRole('menuitem', { name: 'Отменить занятие' }).click();
    await phone.locator('.workout__confirm').getByRole('button', { name: 'Отменить занятие', exact: true }).click();
    await phone.locator('.workout__header').getByText(/Отменена/).waitFor();
  } finally { await context.close(); }
});

test('глазами клиента — из карточки, и обратно в неё', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ru-RU', hasTouch: true, isMobile: true });
  const phone = await context.newPage();
  phone.on('pageerror', (error) => consoleErrors.push(String(error)));

  try {
    await phone.goto(origin + '/?mockRole=trainer');
    await phone.evaluate(() => localStorage.setItem('auth_token_v1', 'demo-session'));
    await phone.goto(origin + '/?mockRole=trainer');

    await phone.getByRole('button', { name: 'Меню', exact: true }).click();
    assert.equal(await phone.getByRole('button', { name: /Клиентская версия/ }).count(), 0, 'в меню пункта нет');
    await phone.goto(origin + '/?mockRole=trainer');

    await phone.getByRole('tab', { name: /^Все · / }).click({ timeout: 10000 });
    await phone.locator('#root main:not([hidden]) .item').first().click();
    await phone.locator('#root .card-bar [role=tab][aria-selected=true]', { hasText: 'Обзор' }).waitFor({ timeout: 10000 });
    await phone.getByRole('button', { name: 'Глазами клиента' }).click();
    await phone.getByText('Вы смотрите как клиент').waitFor({ timeout: 10000 });
    assert.equal(await phone.getByRole('button', { name: 'Сменить' }).count(), 0, 'из карточки менять некого');
    await phone.getByRole('button', { name: 'Прогресс', exact: true }).click();
    await phone.getByRole('button', { name: /Все замеры/ }).click();
    assert.equal(await phone.getByRole('button', { name: 'Записать замер', exact: true }).count(), 0);
    assert.equal(await phone.locator('.progress__pane.is-active table button.link-button').count(), 0, 'в предпросмотре дату менять нельзя');
    await phone.getByRole('button', { name: 'Обзор', exact: true }).click();
    await phone.waitForTimeout(500);

    await swipe(phone, { x: 60, y: 420 }, { x: 330, y: 430 });
    await phone.waitForFunction(() => !document.querySelector('.swipeback'), null, { timeout: 4000 });
    await assert.doesNotReject(
      phone.locator('#root .card-bar [role=tab][aria-selected=true]', { hasText: 'Обзор' }).waitFor({ timeout: 5000 }),
      'вернулись в карточку клиента',
    );

    await phone.getByRole('button', { name: 'Глазами клиента' }).click();
    await phone.getByRole('button', { name: 'К карточке' }).click();
    await phone.locator('#root .card-bar [role=tab][aria-selected=true]', { hasText: 'Обзор' }).waitFor({ timeout: 5000 });
  } finally {
    await context.close();
  }
});

/**
 * Видимые возвраты (FT-567): на экранах меню, в занятии и в рационе есть
 * кнопка «назад», и она, жест, системный Back и Back браузера ведут в одно
 * место. Раньше из «Настроек» уйти можно было только жестом, а Back
 * браузера уводил со страницы целиком.
 */
test('FT-567: видимый «назад» и Back браузера на экранах меню, в занятии и в покупках', async () => {
  const context = await browser.newContext({ viewport: VIEWPORT, locale: 'ru-RU' });
  const phone = await context.newPage();
  phone.on('pageerror', (error) => consoleErrors.push(String(error)));
  const title = () => phone.locator('#root .app__title').first().textContent();
  // Раздел карточки — выделенная вкладка бара (подписи под именем нет, аудит 24.10.2026)
  const subtitle = () => phone.locator('#root .card-bar [role=tab][aria-selected=true]').first().textContent();
  const menu = async (item) => {
    await phone.getByRole('button', { name: 'Меню', exact: true }).click();
    await phone.getByRole('button', { name: item }).click();
    await phone.waitForFunction(() => document.body.style.overflow !== 'hidden', null, { timeout: 5000 });
  };
  try {
    await phone.goto(origin + '/?access=' + 'A'.repeat(44));
    await phone.getByRole('button', { name: 'Войти в кабинет' }).click();
    await phone.locator('#root .app__subtitle', { hasText: 'Обзор' }).waitFor({ timeout: 10000 });
    const home = phone.url();

    // Клиент: экран меню — крупно, где человек, и кнопка туда, откуда пришёл
    await openTabOn(phone, 'Прогресс');
    await menu(/Настройки/);
    assert.equal(await title(), 'Настройки');
    await phone.getByRole('button', { name: 'Назад: Прогресс' }).click();
    await phone.locator('#root .app__subtitle', { hasText: 'Прогресс' }).waitFor({ timeout: 5000 });

    // Back браузера закрывает экран меню, а не уводит со страницы
    await menu(/Мои данные/);
    await phone.waitForTimeout(100);
    await phone.goBack();
    await phone.locator('#root .app__subtitle', { hasText: 'Прогресс' }).waitFor({ timeout: 5000 });
    assert.equal(phone.url(), home, 'страница та же');
    // Закрыли кнопкой — лишней записи в истории не осталось
    await menu(/Настройки/);
    await phone.getByRole('button', { name: 'Назад: Прогресс' }).click();
    await phone.waitForTimeout(200);
    assert.equal(await phone.evaluate(() => !!(history.state && history.state.ftBack)), false, 'страховочная запись снята');

    // Занятие: «Программа» выходит, не завершая; «Вернуться к занятию» — обратно
    await openTabOn(phone, 'Тренировки');
    await phone.getByRole('button', { name: 'Начать тренировку' }).first().click();
    await phone.locator('.workout__header').waitFor({ timeout: 20000 });
    await phone.getByRole('button', { name: 'Назад: Программа' }).click();
    await phone.getByRole('button', { name: /Вернуться к тренировке/ }).click();
    await phone.locator('.workout__header').waitFor({ timeout: 10000 });
    // Back браузера из занятия — тоже к программе, занятие идёт
    await phone.waitForTimeout(100);
    await phone.goBack();
    await phone.getByRole('button', { name: /Вернуться к тренировке/ }).waitFor({ timeout: 5000 });
    assert.equal(phone.url(), home);

    // Рацион: Back браузера (как жест и системный Back) — на шаг, как кнопка
    await openTabOn(phone, 'Питание');
    // Анкета теперь в «Ещё», дневник остаётся отдельной вкладкой (FT-744).
    await phone.getByRole('button', { name: 'Настройки питания', exact: true }).click();
    await phone.getByRole('button', { name: 'Анкета питания', exact: true }).click();
    // Анкета по одному вопросу (этап 5 макета питания): число — «Дальше», картинка — сама дальше
    const next = () => phone.getByRole('button', { name: 'Дальше →' }).click();
    await phone.getByPlaceholder('лет').fill('31'); await next();
    await phone.getByPlaceholder('кг').fill('64'); await next();
    await phone.getByPlaceholder('см').fill('168'); await next();
    await phone.getByRole('radio', { name: 'Женский' }).click();
    await phone.getByRole('radio', { name: /^Подвижный/ }).click();
    await phone.getByRole('radiogroup', { name: 'Тренировок в неделю' }).getByRole('radio', { name: '3', exact: true }).click();
    await phone.getByRole('radio', { name: 'Похудеть' }).click();
    await phone.getByRole('button', { name: 'Посчитать норму' }).click();
    await phone.getByRole('tab', { name: 'Меню', exact: true }).click();
    // FT-841: вместо отдельного холодильника — покупки в листе меню.
    const purchases = phone.getByRole('button', { name: /Список покупок/ });
    await purchases.waitFor({ timeout: 10000 });
    await purchases.click();
    await phone.getByRole('dialog', { name: 'Список покупок' }).waitFor();
    await phone.waitForTimeout(100);
    await phone.goBack();
    await phone.locator('.sheet').waitFor({ state: 'detached' });
    await purchases.waitFor({ timeout: 5000 });
    assert.equal(await phone.getByRole('tab', { name: 'Меню', exact: true }).getAttribute('aria-selected'), 'true');

    // Тренер: учёт расходов живёт внутри «Сводки → Деньги»
    await phone.goto(origin + '/?mockRole=trainer');
    await phone.evaluate(() => localStorage.setItem('auth_token_v1', 'demo-session'));
    await phone.goto(origin + '/?mockRole=trainer');
    await openTabOn(phone, 'Сводка');
    await phone.getByRole('tab', { name: 'Деньги', exact: true }).click();
    await phone.getByRole('button', { name: 'Вписать расход', exact: true }).click();
    assert.equal(await title(), 'Расходы');
    await phone.getByRole('button', { name: 'Назад: Сводка' }).click();
    await phone.getByRole('tab', { name: 'Деньги', exact: true }).waitFor({ timeout: 5000 });

    // Расписание → занятие → сразу программа этого клиента
    await openTabOn(phone, 'Расписание');
    // Сетка держит соседние дни за краем экрана — берём занятие, что видно
    const lessons = phone.locator('.cal-event:not(.cal-event--personal):not(.cal-event--cancelled)', { hasText: 'Анна' });
    await lessons.first().waitFor({ state: 'attached', timeout: 10000 });
    let lesson = null;
    for (let i = 0; i < await lessons.count() && !lesson; i++) {
      const box = await lessons.nth(i).boundingBox();
      if (box && box.x >= 0 && box.x + box.width <= VIEWPORT.width) lesson = lessons.nth(i);
    }
    assert.ok(lesson, 'на экране есть занятие Анны');
    await lesson.click();
    await phone.getByRole('button', { name: 'Программа клиента' }).click();
    await phone.locator('#root .card-bar [role=tab][aria-selected=true]', { hasText: 'Тренировки' }).waitFor({ timeout: 10000 });
    assert.equal(await phone.locator('#root .app__title').first().textContent(), 'Анна Морозова');
    await phone.getByRole('button', { name: 'К занятию' }).waitFor({ timeout: 3000 });
    // Back браузера с не первого раздела карточки — к тому, откуда пришли
    await phone.getByRole('tab', { name: 'Оплаты' }).click();
    await phone.waitForTimeout(150);
    await phone.goBack();
    await phone.getByRole('button', { name: 'Программа клиента' }).waitFor({ timeout: 5000 });
    // И из записи — к сетке расписания, со страницы не уходя
    await phone.waitForTimeout(150);
    await phone.goBack();
    await phone.getByRole('button', { name: 'Программа клиента' }).waitFor({ state: 'detached', timeout: 5000 });
    assert.match(phone.url(), /mockRole=trainer/);
  } finally {
    await context.close();
  }
});

const openTabOn = (p, label) => p.getByRole('button', { name: label, exact: true }).click();

test('история тренировок открывается из карточки клиента', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ru-RU', hasTouch: true, isMobile: true });
  const phone = await context.newPage();
  phone.on('pageerror', (error) => consoleErrors.push(String(error)));
  try {
    await phone.goto(origin + '/?mockRole=trainer');
    await phone.evaluate(() => localStorage.setItem('auth_token_v1', 'demo-session'));
    await phone.goto(origin + '/?mockRole=trainer');

    const first = phone.locator('#root main:not([hidden]) .item').first();
    const name = (await first.locator('.item__name').textContent()).trim();
    await first.click();
    await phone.getByRole('tab', { name: 'Тренировки', exact: true }).click();
    await phone.getByRole('tab', { name: /^Сделано/ }).click();
    assert.ok(await phone.locator('.pc-sum, .pc-empty').count(), 'история или честное пустое состояние');
    await assert.doesNotReject(phone.locator('#root .app__title', { hasText: name }).waitFor({ timeout: 5000 }), 'открыта карточка нужного клиента');
    const weights = phone.getByRole('button', { name: 'Посмотреть веса' }).first();
    if (await weights.count()) {
      await weights.click();
      await phone.getByRole('button', { name: 'Ещё', exact: true }).count()
        .then((count) => count ? phone.getByRole('button', { name: 'Ещё', exact: true }).click() : null);
      assert.equal(await phone.getByRole('menuitem', { name: 'Удалить занятие', exact: true }).count(), 0,
        'удаление занятия не расширяет согласованный объём меню');
    }
    if (process.env.SHOT_JOURNAL) await phone.screenshot({ path: process.env.SHOT_JOURNAL });
  } finally {
    await context.close();
  }
});

/**
 * «Мои тренировки» (28.09.2026): тренер — сам себе клиент; разделы
 * программы, прогресса и питания, свой журнал — первым в «Журнале».
 */
test('мои тренировки: программа, прогресс, питание и свой журнал', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ru-RU', hasTouch: true, isMobile: true });
  const phone = await context.newPage();
  phone.on('pageerror', (error) => consoleErrors.push(String(error)));
  try {
    await phone.goto(origin + '/?mockRole=trainer');
    await phone.evaluate(() => localStorage.setItem('auth_token_v1', 'demo-session'));
    await phone.goto(origin + '/?mockRole=trainer');

    await phone.getByRole('button', { name: 'Меню', exact: true }).click();
    await phone.getByRole('button', { name: /Мои тренировки/ }).click();
    // Правка программы — прямо в тренировках (03.10.2026): «+» нового месяца
    await phone.getByRole('button', { name: 'Новый месяц' }).waitFor({ timeout: 10000 });
    if (process.env.SHOT_MY) await phone.screenshot({ path: process.env.SHOT_MY });

    // «Править» в карточке (FT-791: правка — только кнопкой). С 17.11.2026
    // (этап 5): нажали упражнение — снизу карточка; «Разминка +» — в строке
    // схема «1 разм. + …», подходы столбиками
    const firstBlock = phone.locator('#root main:not([hidden]) .plan-card').first();
    await firstBlock.getByRole('button', { name: 'Править' }).click();
    const row = firstBlock.locator('.exr').first();
    await row.waitFor({ timeout: 10000 });
    await row.click();
    const card = phone.locator('.exc-sheet .sheet__panel');
    await card.waitFor({ timeout: 5000 });
    const originalName = await card.locator('.exc-hero b').textContent();
    await card.getByRole('button', { name: 'Заменить', exact: true }).click();
    const exerciseName = card.getByPlaceholder('Упражнение');
    await exerciseName.selectText();
    await phone.keyboard.press('Backspace');
    await phone.keyboard.type(originalName + 'й');
    await phone.keyboard.press('Backspace');
    assert.equal(await exerciseName.inputValue(), originalName);
    assert.equal(await exerciseName.evaluate(el => el === document.activeElement), true);
    await phone.keyboard.press('Escape');
    await card.waitFor({ state: 'detached' });
    await row.click();
    await card.getByRole('button', { name: 'Разминка: больше' }).click();
    await assert.doesNotReject(firstBlock.locator('.exr__meta', { hasText: '1 разм. +' }).first().waitFor({ timeout: 5000 }), 'разминка в схеме');
    const bars = await card.locator('.exc-bar').count();
    await card.getByRole('button', { name: 'Подходы: больше' }).click();
    assert.equal(await card.locator('.exc-bar').count(), bars + 1, 'подход добавился столбиком');
    // Вес «− / +» шагом 2,5 кг; нажать на число — вписать своё
    await card.getByRole('button', { name: /^Вес, кг: .+ Вписать своё$/ }).click();
    await card.getByRole('textbox', { name: 'Вес, кг' }).fill('80');
    await card.getByRole('button', { name: 'Вес, кг: больше' }).click();
    await assert.doesNotReject(firstBlock.locator('.exr__meta', { hasText: '82,5' }).first().waitFor({ timeout: 5000 }), 'вес +2,5 кг');
    // Правка сама уходит на сервер через 0,7 с — карточка при этом не закрывается
    await phone.waitForTimeout(1500);
    assert.ok(await card.isVisible(), 'карточка открыта после сохранения');
    // «‹ 1 из N ›» — к следующему упражнению
    await card.getByRole('button', { name: 'Следующее упражнение' }).click();
    await assert.doesNotReject(card.locator('.exc-nav', { hasText: /^2 из / }).waitFor({ timeout: 3000 }));
    if (process.env.SHOT_INLINE) await phone.screenshot({ path: process.env.SHOT_INLINE });
    // Удалить из карточки — с «Вернуть»
    const rowsBefore = await firstBlock.locator('.exr').count();
    await card.getByRole('button', { name: 'Удалить упражнение' }).click();
    await firstBlock.getByRole('button', { name: 'Вернуть' }).click();
    assert.equal(await firstBlock.locator('.exr').count(), rowsBefore, 'удалённое вернулось');

    // Смахнуть упражнение влево до конца — уходит только оно, тренировка
    // остаётся (18.11.2026: уезжала и удалялась вся тренировка — строка
    // упражнения лежит внутри смахиваемой карточки тренировки)
    // (карточка уже закрыта: «Удалить упражнение» закрыл её)
    const blocksBefore = await phone.locator('#root main:not([hidden]) .plan-card').count();
    const victim = firstBlock.locator('.exr').nth(1);
    await victim.scrollIntoViewIfNeeded();
    const vb = await victim.boundingBox();
    const y = vb.y + vb.height / 2;
    await phone.mouse.move(vb.x + vb.width - 10, y);
    await phone.mouse.down();
    for (let k = 1; k <= 12; k++) await phone.mouse.move(vb.x + vb.width - 10 - k * 28, y);
    const outer = await firstBlock.evaluate((el) => {
      const c = el.closest('.plan__block-swipe');
      return c ? getComputedStyle(c.querySelector(':scope > .swipe__content')).transform : 'none';
    });
    assert.ok(outer === 'none' || /^matrix\(1, 0, 0, 1, 0, 0\)$/.test(outer), 'карточка тренировки не едет: ' + outer);
    await phone.mouse.up();
    await phone.waitForFunction((n) => document.querySelectorAll('#root main:not([hidden]) .plan-card')[0].querySelectorAll('.exr').length === n, rowsBefore - 1, { timeout: 5000 });
    assert.equal(await phone.locator('#root main:not([hidden]) .plan-card').count(), blocksBefore, 'тренировка на месте');
    await firstBlock.getByRole('button', { name: 'Вернуть' }).click();
    assert.equal(await firstBlock.locator('.exr').count(), rowsBefore, 'смахнутое вернулось');

    // «＋ Упражнения» (шаг 3): отметить два — встают в конец по 3 × 12,
    // кнопка остаётся на том же месте экрана (iPhone прыгал к расписанию)
    const addBtn = firstBlock.getByRole('button', { name: 'Упражнения', exact: true });
    await addBtn.scrollIntoViewIfNeeded();
    const addTop = (await addBtn.boundingBox()).y;
    await addBtn.click();
    const addSheet = phone.locator('.exa-sheet .sheet__panel');
    await addSheet.waitFor({ timeout: 5000 });
    await addSheet.locator('.exa-tile').nth(0).click();
    await addSheet.locator('.exa-tile').nth(1).click();
    assert.equal(await addSheet.locator('.exa-tile__n').allTextContents().then((t) => t.join(',')), '1,2', 'номера порядка');
    await addSheet.getByRole('button', { name: 'Добавить 2 · по 3 × 12' }).click();
    await addSheet.waitFor({ state: 'detached', timeout: 5000 });
    await phone.waitForFunction((n) => document.querySelectorAll('#root main:not([hidden]) .plan-card')[0].querySelectorAll('.exr').length === n, rowsBefore + 2, { timeout: 5000 });
    await phone.waitForTimeout(1800);
    assert.ok(Math.abs((await addBtn.boundingBox()).y - addTop) < 4, 'кнопка «Упражнения» на месте: до=' + addTop + ', после=' + (await addBtn.boundingBox()).y);
    assert.ok(await firstBlock.locator('.exr__meta', { hasText: '3 × 12' }).last().isVisible(), 'новые — 3 × 12');

    // Звено ⛓ между упражнениями (шаг 2): нажал — суперсет в синей рамке;
    // синее звено внутри рамки — разобрать обратно
    const plainLinks = firstBlock.locator('.ss-link:not(.ss-link--in) .ss-link__b');
    if (await plainLinks.count()) {
      const framesBefore = await firstBlock.locator('.plan-inline__unit--superset').count();
      await plainLinks.first().click();
      await assert.doesNotReject(firstBlock.locator('.plan-inline__unit--superset').nth(framesBefore).waitFor({ timeout: 5000 }), 'звено собрало суперсет');
      await firstBlock.locator('.ss-link--in .ss-link__b').first().click();
      await phone.waitForFunction((n) => document.querySelectorAll('#root main:not([hidden]) .plan-card')[0].querySelectorAll('.plan-inline__unit--superset').length === n, framesBefore, { timeout: 5000 });
    }

    // Суперсет: шапка рамки «Суперсет А · 3 круга»; нажать — карточка с
    // общим для круга и вкладками А1/А2. Добавленный круг — у всех сразу
    const secondBlock = phone.locator('#root main:not([hidden]) .plan-card').nth(1);
    await secondBlock.getByRole('button', { name: 'Править' }).click();
    const superset = secondBlock.locator('.plan-inline__unit--superset').first();
    const roundsOf = async () => Number((await superset.locator('.ss-head__m').innerText()).match(/^\d+/)[0]);
    const before = await roundsOf();
    await superset.locator('.ss-head').click();
    await card.getByText(/^Суперсет [А-Я] · общее для круга$/).waitFor({ timeout: 5000 });
    assert.ok(await card.getByRole('tab').count() >= 2, 'вкладки А1/А2');
    await card.getByRole('button', { name: 'Круги: больше' }).click();
    // Выйти из суперсета — у каждого упражнения (FT-473, FT-486): кнопкой в карточке
    assert.equal(await card.getByRole('button', { name: 'Выйти из суперсета' }).count(), 1, 'выход из суперсета в карточке');
    // «По кругам»: таблица упражнения × круги; клетка 2-го круга «+» — повторы этого круга
    await card.getByRole('radio', { name: 'По кругам' }).click();
    await card.locator('.rt-tab').waitFor({ timeout: 5000 });
    assert.equal(await card.locator('.rt-tab thead th').count(), before + 2, 'столбцы — круги');
    await card.getByRole('button', { name: 'Повторы', exact: true }).click();
    await card.locator('.rt-tab tr.is-row .rt-cell').nth(1).click();
    await card.getByRole('button', { name: 'Повторы: шаг больше' }).click();
    await card.getByRole('button', { name: 'Повторы: шаг больше' }).click();
    const reps = (await card.locator('.rt-tab tr.is-row .rt-cell b').allInnerTexts()).map(Number);
    assert.equal(reps[1] - reps[0], 2, 'шаг лесенкой');
    // Несколько клеток сразу (18.11.2026): «Выбрать» → весь «Круг 1» → вписать 9 во все
    await card.getByRole('button', { name: 'Выбрать', exact: true }).click();
    await card.getByRole('button', { name: 'Круг 1: выбрать весь' }).click();
    await card.getByRole('button', { name: /^Повторы: .+ Вписать во все$/ }).click();
    await card.getByRole('textbox', { name: 'Повторы: во все выбранные' }).fill('9');
    await card.getByRole('textbox', { name: 'Повторы: во все выбранные' }).press('Enter');
    const firstRound = await card.locator('.rt-tab tbody tr').evaluateAll((rows) => rows.map((r) => r.querySelectorAll('.rt-cell b')[0].textContent));
    assert.ok(firstRound.every((v) => v === '9'), 'круг 1 у всех — 9: ' + firstRound.join(','));
    // «+» — каждая на шаг от своего
    await card.getByRole('button', { name: 'Повторы: каждой больше' }).click();
    assert.ok((await card.locator('.rt-tab tbody tr .rt-cell.is-picked b').allInnerTexts()).every((v) => v === '10'), 'каждой +1');
    await card.getByRole('button', { name: 'Готово', exact: true }).first().click();
    await card.getByRole('button', { name: 'Выбрать', exact: true }).waitFor({ timeout: 3000 });
    if (process.env.SHOT_SUPERSET) await phone.screenshot({ path: process.env.SHOT_SUPERSET });
    await card.getByRole('button', { name: 'Готово', exact: true }).click();
    await card.waitFor({ state: 'detached', timeout: 5000 });
    assert.equal(await roundsOf(), before + 1, 'число кругов в шапке рамки');
    await assert.doesNotReject(superset.locator('.ss-head__m', { hasText: 'по кругам' }).waitFor({ timeout: 3000 }), 'в шапке — «по кругам»');

    // «Об упражнении» — вид упражнения, как в занятии; уходит в базу
    await superset.locator('.exr').first().click();
    await card.getByRole('button', { name: /Об упражнении/ }).click();
    await card.getByRole('radio', { name: 'Собственный вес' }).click();
    await card.getByRole('radio', { name: 'Собственный вес', checked: true }).waitFor({ timeout: 5000 });
    if (process.env.SHOT_KIND) await phone.screenshot({ path: process.env.SHOT_KIND });
    // «Заменить» — тот же поиск, что раньше по нажатию на название
    await card.getByRole('button', { name: 'Заменить' }).click();
    await assert.doesNotReject(card.locator('input').first().waitFor({ timeout: 5000 }), 'поиск упражнения');
    await card.getByRole('button', { name: 'Закрыть' }).click();
    await card.waitFor({ state: 'detached', timeout: 5000 });
    for (const tab of ['Прогресс', 'Питание']) {
      await phone.getByRole('tab', { name: tab, exact: true }).click();
      await phone.locator(`.card-section[data-view]:not([hidden])`).waitFor({ timeout: 5000 });
      if (tab === 'Прогресс') {
        // Тренировки с часов — рядом с шагами, во вкладке «Активность» (11.11.2026);
        // совпавшая с занятием совмещена
        // С 20.11.2026 (этап 3 «Прогресса») кнопка — «Все данные «Здоровья» ›»
        await phone.getByRole('radio', { name: 'Активность', exact: true }).click();
        await phone.getByRole('button', { name: 'Все данные «Здоровья» ›' }).click();
        await phone.getByText('Тренировки с часов').waitFor({ timeout: 5000 });
        await phone.getByText('Совмещено с «Верх»').waitFor({ timeout: 5000 });
        if (process.env.SHOT_HW) { await phone.getByText('Тренировки с часов').scrollIntoViewIfNeeded(); await phone.screenshot({ path: process.env.SHOT_HW }); }
      }
    }

    await phone.getByRole('tab', { name: 'Тренировки', exact: true }).click();
    await phone.getByRole('tab', { name: /^Сделано/ }).click();
    assert.ok(await phone.locator('.pc-sum, .pc-empty').count(), 'в Мои тренировки есть история или пустое состояние');
  } finally {
    await context.close();
  }
});

/**
 * Карта мышц (FT-491): у тренировки — основная группа и синергисты, у всей
 * программы — карта с пробелами, в итогах — мышцы периода. Тренер правит
 * мышцы упражнения тапами: основная → синергист → снять, правка — в базу.
 */
test('карта мышц: тренировка, программа, итоги и правка тренером', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ru-RU', hasTouch: true, isMobile: true });
  const phone = await context.newPage();
  phone.on('pageerror', (error) => consoleErrors.push(String(error)));
  try {
    await phone.goto(origin + '/?mockRole=trainer');
    await phone.evaluate(() => localStorage.setItem('auth_token_v1', 'demo-session'));
    await phone.goto(origin + '/?mockRole=trainer');
    await phone.getByRole('button', { name: 'Меню', exact: true }).click();
    await phone.getByRole('button', { name: /Мои тренировки/ }).click();

    const firstBlock = phone.locator('#root main:not([hidden]) .plan__block').first();
    await firstBlock.locator('.muscles--block').waitFor({ timeout: 10000 });
    // FT-791: главные — чипами, помогающие — пунктиром «+ …», без слова «синергисты»
    await assert.doesNotReject(firstBlock.locator('.pc-chip:not(.pc-chip--help)').first().waitFor({ timeout: 5000 }));
    await assert.doesNotReject(firstBlock.locator('.pc-chip--help').waitFor({ timeout: 5000 }));
    assert.equal(await firstBlock.getByText('Синергисты').count(), 0);

    await phone.getByRole('tab', { name: /^Вся / }).click();
    await assert.doesNotReject(phone.getByRole('heading', { name: 'Мышцы программы' }).waitFor({ timeout: 5000 }));
    await assert.doesNotReject(phone.getByText('Без основной нагрузки:').first().waitFor({ timeout: 5000 }));

    // Правка: «Жим лёжа» — грудь основная, трицепс синергист; тап по
    // трицепсу дважды — снят
    const block = phone.locator('#root main:not([hidden]) .plan__block').first();
    await block.getByRole('button', { name: 'Править' }).click();
    await block.locator('.exr').first().click();
    const sheet = phone.locator('.exc-sheet .sheet__panel');
    await sheet.getByRole('button', { name: /Об упражнении/ }).click();
    const edit = sheet.locator('.muscle-edit').first();
    await edit.getByRole('button', { name: 'Изменить' }).click();
    const triceps = () => edit.getByRole('button', { name: /^Трицепс:/ });
    assert.match(await triceps().getAttribute('aria-label'), /синергист/);
    await triceps().click();
    assert.match(await triceps().getAttribute('aria-label'), /не задействована/);
    await triceps().click();
    assert.match(await triceps().getAttribute('aria-label'), /основная/);
    await assert.doesNotReject(edit.getByRole('button', { name: 'Как было' }).waitFor({ timeout: 5000 }));
    await edit.getByRole('button', { name: 'Готово' }).click();
    await assert.doesNotReject(edit.getByText(/Грудь, трицепс/).waitFor({ timeout: 5000 }), 'в свёрнутой строке — новая основная группа');
    await sheet.locator('.exc-foot__ok').click();
    await sheet.waitFor({ state: 'detached', timeout: 5000 });

    await phone.getByRole('tab', { name: 'Прогресс', exact: true }).click();
    // Итоги с картой мышц — во вкладке «Сила» (11.11.2026)
    await phone.getByRole('radio', { name: 'Сила', exact: true }).click();
    await assert.doesNotReject(phone.locator('.summary__muscles').waitFor({ timeout: 10000 }));
  } finally {
    await context.close();
  }
});

/**
 * Похожие упражнения (28.09.2026): группа копий — оставить одно, остальные
 * влить; после объединения группа пропадает.
 */
test('похожие упражнения объединяются в одно', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ru-RU', hasTouch: true, isMobile: true });
  const phone = await context.newPage();
  phone.on('pageerror', (error) => consoleErrors.push(String(error)));
  try {
    await phone.goto(origin + '/?mockRole=trainer');
    await phone.evaluate(() => localStorage.setItem('auth_token_v1', 'demo-session'));
    await phone.goto(origin + '/?mockRole=trainer');

    await phone.getByRole('button', { name: 'Библиотека', exact: true }).click();
    await phone.getByRole('tab', { name: 'Упражнения', exact: true }).click();
    await phone.getByRole('button', { name: 'Фильтры', exact: false }).click();
    await phone.getByRole('button', { name: /Похожие упражнения/ }).click();
    await phone.getByText('жим лежа со штангой').waitFor({ timeout: 10000 });
    if (process.env.SHOT_SIMILAR) await phone.screenshot({ path: process.env.SHOT_SIMILAR, fullPage: true });

    await phone.getByRole('button', { name: 'Объединить в «Жим лёжа»' }).click();
    // Отменить нельзя — второе нажатие подтверждает
    await phone.getByText('Отменить нельзя.', { exact: false }).waitFor({ timeout: 5000 });
    if (process.env.SHOT_SIMILAR_CONFIRM) await phone.screenshot({ path: process.env.SHOT_SIMILAR_CONFIRM, fullPage: true });
    await phone.getByRole('button', { name: 'Объединить', exact: true }).click();
    await phone.getByText('Объединено в «Жим лёжа»').waitFor({ timeout: 5000 });

    await phone.getByRole('button', { name: 'Назад' }).click();
    await phone.getByRole('button', { name: 'Фильтры', exact: false }).click();
    await phone.getByRole('button', { name: /Похожие упражнения/ }).click();
    await phone.getByText('Копий не найдено').waitFor({ timeout: 5000 });
  } finally {
    await context.close();
  }
});

/**
 * Разделы карточки клиента листаются пальцем, как нижнее меню, а с
 * первого раздела смахивание вправо возвращает к списку клиентов.
 */
test('разделы карточки клиента листаются смахиванием', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ru-RU', hasTouch: true, isMobile: true });
  const phone = await context.newPage();
  phone.on('pageerror', (error) => consoleErrors.push(String(error)));
  // Раздел карточки — выделенная вкладка бара (подписи под именем нет, аудит 24.10.2026)
  const subtitle = () => phone.locator('#root .card-bar [role=tab][aria-selected=true]').first().textContent();
  const settled = () => phone.waitForFunction(() => !document.querySelector('.swipeback'), null, { timeout: 4000 });

  try {
    await phone.goto(origin + '/?mockRole=trainer');
    await phone.evaluate(() => localStorage.setItem('auth_token_v1', 'demo-session'));
    await phone.goto(origin + '/?mockRole=trainer');

    // «Сегодня» по умолчанию — только занятия сегодня, в демо их может не
    // быть: берём клиента из «Все»
    await phone.getByRole('tab', { name: /^Все · / }).click({ timeout: 10000 });
    await phone.locator('#root main:not([hidden]) .item').first().click({ timeout: 10000 });
    await phone.locator('#root .card-bar [role=tab][aria-selected=true]', { hasText: 'Обзор' }).waitFor({ timeout: 10000 });
    await phone.waitForTimeout(400);

    await swipe(phone, { x: 330, y: 600 }, { x: 60, y: 610 });
    await settled();
    assert.equal((await subtitle()).trim(), 'Оплаты', 'влево — следующий раздел');

    await swipe(phone, { x: 60, y: 600 }, { x: 330, y: 610 });
    await settled();
    assert.equal((await subtitle()).trim(), 'Обзор', 'вправо — предыдущий');

    await swipe(phone, { x: 60, y: 600 }, { x: 330, y: 610 });
    await settled();
    await assert.doesNotReject(
      phone.locator('#root .app__title', { hasText: 'Клиенты' }).waitFor({ timeout: 5000 }),
      'с первого раздела — назад к списку',
    );
  } finally {
    await context.close();
  }
});

/**
 * «Новый шаблон тренировки» (владелец, 16.10.2026): форма не как у программы —
 * без «Уровня» и без пояснений про частоту и прогрессию.
 */
test('новый шаблон тренировки — без уровня, у программы он есть', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ru-RU' });
  const tab = await context.newPage();
  tab.on('pageerror', (error) => consoleErrors.push(String(error)));
  try {
    await tab.goto(origin + '/?mockRole=trainer');
    await tab.evaluate(() => localStorage.setItem('auth_token_v1', 'demo-session'));
    await tab.goto(origin + '/?mockRole=trainer');
    await tab.getByRole('button', { name: 'Библиотека', exact: true }).click();

    await tab.getByRole('tab', { name: 'Тренировки', exact: true }).click();
    // Список тренировок (25.11.2026): «+» — лист «Новая тренировка» → «Пустая»
    await tab.getByRole('button', { name: 'Новая тренировка' }).click();
    await tab.getByRole('button', { name: /Пустая/ }).click();
    await tab.locator('.plib-etop').waitFor({ timeout: 5000 });
    await tab.locator('.plib-sect', { hasText: 'Упражнения' }).waitFor({ timeout: 5000 });
    assert.equal(await tab.getByRole('button', { name: 'Уровень', exact: true }).count(), 0, 'у шаблона тренировки уровня нет');
    await tab.getByRole('button', { name: '＋ Описание' }).click();
    assert.equal(await tab.getByPlaceholder('На что обратить внимание: темп, техника, отдых').count(), 1, 'подсказка про тренировку');
    // Выход из редактора — «Отмена» наверху (как у программы, макет трениров. 25.11.2026)
    await tab.locator('.plib-etop__c').click();
    await tab.getByRole('tab', { name: 'Программы', exact: true }).click();
    // Список программ с 17.11.2026: «+» — лист «Новая программа» → «С нуля»
    await tab.getByRole('button', { name: 'Новая программа' }).click();
    await tab.getByRole('button', { name: /С нуля/ }).click();
    // Редактор программы с 17.11.2026 (этап 3): уровень — чипом «паспорта»
    await tab.locator('.plib-etop').waitFor({ timeout: 5000 });
    assert.equal(await tab.getByRole('button', { name: 'Уровень', exact: true }).count(), 1, 'у программы уровень есть');
  } finally { await context.close(); }
});

/**
 * Библиотека — ради скорости: шаблон программы назначается клиенту за
 * пару нажатий. Чужой общий шаблон копируется к себе, общее упражнение —
 * своей версией.
 */
test('шаблон назначается клиенту, общий копируется, упражнение — своей версией', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ru-RU' });
  const tab = await context.newPage();
  tab.on('pageerror', (error) => consoleErrors.push(String(error)));
  // Удаление спрашивает подтверждение — соглашаемся
  tab.on('dialog', (dialog) => dialog.accept());
  const visible = (sel) => tab.locator('#root main:not([hidden]) ' + sel);

  try {
    await tab.goto(origin + '/?mockRole=trainer');
    await tab.evaluate(() => localStorage.setItem('auth_token_v1', 'demo-session'));
    await tab.goto(origin + '/?mockRole=trainer');

    await tab.getByRole('button', { name: 'Библиотека', exact: true }).click();
    await visible('.plib-card', { hasText: 'Похудение, 3 раза в неделю' }).first().waitFor({ timeout: 10000 });
    await visible('.plib-card').filter({ hasText: 'Похудение, 3 раза в неделю' }).click();

    await tab.getByRole('button', { name: 'Назначить клиенту' }).click();
    // «Назначить клиенту» (этап 4, 17.11.2026): клиенты со статусом, фильтры
    await visible('.plib-cl').first().waitFor({ timeout: 5000 });
    assert.ok(await visible('.plib-tag--end').count() >= 1, 'у кого программа скоро кончится — видно');
    await tab.getByRole('radio', { name: /^Свободны/ }).click();
    assert.equal(await visible('.plib-tag--busy').count(), 0, 'фильтр «Свободны»');
    await visible('.plib-cl').first().click();
    // Без недель: 3 тренировки — по умолчанию «Неделя по кругу», календарь сверху
    await tab.getByRole('radio', { name: 'Неделя по кругу' }).waitFor({ timeout: 5000 });
    assert.equal(await tab.getByRole('radio', { name: 'Неделя по кругу' }).getAttribute('aria-checked'), 'true', '3 тренировки — по умолчанию по кругу');
    assert.ok(await visible('.plib-cal__free i').count() >= 3, 'дни не отмечены — занятия в «любой день»');
    await tab.getByRole('button', { name: 'Вт', exact: true }).click();
    await visible('.plib-cal__cell.is-s').first().waitFor({ timeout: 5000 });
    await tab.getByRole('radio', { name: 'По неделям' }).click();
    assert.ok((await visible('.plib-lgd').textContent()).includes('Тренировка 1'), 'календарь показывает тренировки');
    await visible('.ws-first input:not([value=""])').last().check();
    assert.equal(await visible('.ws-first input:not([value=""])').last().isChecked(), true, 'FT-835: выбрана первая тренировка цикла');
    await tab.getByRole('radio', { name: 'Доделать' }).click();
    await tab.getByRole('button', { name: /^Назначить .+ · / }).click();
    await assert.doesNotReject(tab.getByText('Назначено').waitFor({ timeout: 5000 }), 'шаблон назначен');

    // Общий шаблон другого тренера — к себе
    await tab.getByRole('button', { name: 'К программе' }).click();
    // Экран программы (этап 2, 17.11.2026): кто идёт сейчас, мышцы, недели
    await tab.getByText('Сейчас у клиентов').waitFor({ timeout: 5000 });
    await tab.getByText('Нагрузка на мышцы').waitFor({ timeout: 5000 });
    assert.equal(await visible('.plib-wk.is-open').count(), 1, 'первая тренировка раскрыта');
    await visible('.plib-wk__head').nth(1).click();
    await visible('.plib-wk.is-open').nth(1).waitFor({ timeout: 5000 });
    // «Видят клиенты» — переключатель прямо на экране
    const eye = tab.getByRole('switch', { name: 'Видят клиенты' });
    assert.equal(await eye.getAttribute('aria-checked'), 'true');
    await eye.click();
    await tab.waitForFunction(() => document.querySelector('[role=switch][aria-checked=false]'), null, { timeout: 5000 });
    await tab.getByRole('button', { name: 'Программы' }).click();
    await tab.getByRole('radio', { name: /^Общие/ }).click();
    await visible('.plib-card').filter({ hasText: 'Сила: база 5×5' }).click();
    await tab.getByText('автор: Мария').waitFor({ timeout: 5000 });
    await tab.getByRole('button', { name: 'Скопировать к себе' }).click();
    await assert.doesNotReject(tab.getByRole('button', { name: 'Изменить' }).waitFor({ timeout: 5000 }), 'копия своя — её можно править');

    // Тренировку из программы — отдельным шаблоном в «Тренировки»
    await tab.getByRole('button', { name: 'Ещё' }).click();
    await tab.getByRole('button', { name: /Тренировку — в «Тренировки»/ }).click();
    await tab.locator('.plib-menu__item', { hasText: 'Тренировка 1 — верх' }).click();
    await tab.getByText('в «Тренировках»').first().waitFor({ timeout: 5000 });
    await tab.getByRole('button', { name: 'Программы' }).click();
    await tab.getByRole('tab', { name: 'Тренировки', exact: true }).click();
    await assert.doesNotReject(
      visible('.plib-card').filter({ hasText: 'Тренировка 1 — верх' }).first().waitFor({ timeout: 5000 }),
      'тренировка из программы появилась в «Тренировках»',
    );

    // Удаление из списка: смахнуть карточку — «Удалить» (как у программ)
    await visible('.plib-card').first().waitFor();
    const before = await visible('.plib-card').count();
    await visible('.swipe__trash').first().evaluate((el) => el.click());
    await tab.waitForFunction((n) => document.querySelectorAll('#root main:not([hidden]) .plib-card').length === n - 1, before, { timeout: 5000 });

    // Упражнение: анимация, своя версия общего
    await tab.getByRole('tab', { name: 'Упражнения', exact: true }).click();
    await visible('.elib-card').filter({ hasText: 'Планка' }).click();
    const frame = tab.locator('.library__anim img').first();
    await frame.waitFor({ timeout: 5000 });
    assert.ok(await frame.evaluate((img) => img.complete && img.naturalWidth > 0), 'кадр анимации загрузился');
    // Правка: «Изменить» внизу карточки открывает редактор; шаг — кнопкой «Добавить шаг» (18.10.2026): у общего сохранение создаёт свою версию
    await tab.locator('.elib-dock').getByRole('button', { name: 'Изменить', exact: true }).click();
    await tab.getByRole('button', { name: 'Добавить шаг', exact: true }).click();
    await tab.locator('.elib-ed__step textarea').last().fill('Корпус — одна линия.');
    await tab.getByRole('button', { name: 'Сохранить', exact: true }).click();
    await assert.doesNotReject(tab.waitForFunction(() => !document.querySelector('.elib-ed__dot'), null, { timeout: 5000 }), 'после сохранения несохранённого нет');
    await assert.doesNotReject(tab.waitForFunction(() => [...document.querySelectorAll('.elib-ed__step textarea')].some((t) => t.value === 'Корпус — одна линия.'), null, { timeout: 5000 }), 'после сохранения редактор открыт, шаг на месте');
    await assert.doesNotReject(tab.locator('.library__anim').waitFor({ timeout: 5000 }), 'у своей версии та же анимация');

    // Общее убирается у себя и возвращается: «Отмена» из редактора — в карточку, «Назад» — в список
    await tab.getByRole('button', { name: 'Отмена', exact: true }).click();
    await tab.getByRole('button', { name: 'Назад' }).click();
    const burpee = visible('.elib-swipe').filter({ hasText: 'Бёрпи' });
    const box = await burpee.boundingBox();
    await tab.mouse.move(box.x + box.width - 15, box.y + 35); await tab.mouse.down();
    await tab.mouse.move(box.x + box.width - 155, box.y + 35, { steps: 12 }); await tab.mouse.up();
    await burpee.getByRole('button', { name: /Убрать/ }).click();
    await tab.getByRole('button', { name: 'Фильтры', exact: false }).click();
    await tab.getByRole('button', { name: /Убранные/ }).click();
    await tab.getByRole('button', { name: 'Вернуть', exact: true }).click();
    await assert.doesNotReject(tab.getByText('Все упражнения на месте').waitFor({ timeout: 5000 }), 'упражнение вернулось');
  } finally {
    await context.close();
  }
});

/**
 * FT-569: оборудование заводится само по себе, а затем одной карточкой
 * связывается с несколькими упражнениями.
 */
test('оборудование создаётся без упражнения и привязывается к нескольким', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ru-RU', hasTouch: true, isMobile: true });
  const phone = await context.newPage();
  phone.on('pageerror', (error) => consoleErrors.push(String(error)));

  try {
    await phone.goto(origin + '/?mockRole=trainer');
    await phone.evaluate(() => localStorage.setItem('auth_token_v1', 'demo-session'));
    await phone.goto(origin + '/?mockRole=trainer');

    await phone.getByRole('button', { name: 'Библиотека', exact: true }).click();
    await phone.getByRole('tab', { name: 'Тренажёры', exact: true }).click();
    await phone.getByRole('button', { name: 'Новый тренажёр', exact: true }).click();
    await phone.getByRole('dialog').getByRole('button', { name: 'Оборудование', exact: true }).click();
    await phone.getByLabel('Название тренажёра').fill('Разборные гантели');
    // Шаги настройки (16.11.2026): подпись и главное у шага, а не одно поле
    await phone.getByLabel('Подпись шага 1').fill('Где');
    await phone.getByLabel('Главное шага 1').fill('Стойка у окна');
    await phone.getByRole('button', { name: 'Сохранить', exact: true }).click();

    await phone.getByRole('heading', { name: 'Разборные гантели', exact: true }).waitFor();
    await phone.getByText('Упражнения можно привязать сейчас или позже.', { exact: true }).waitFor();
    await phone.getByRole('button', { name: 'Привязать упражнения', exact: true }).click();

    const bench = phone.getByRole('button', { name: /Жим гантелей лёжа/ });
    await bench.click();
    await phone.waitForFunction(() => {
      const row = [...document.querySelectorAll('.mlib-attach')]
        .find((item) => item.textContent.includes('Жим гантелей лёжа'));
      return row && row.getAttribute('aria-pressed') === 'true';
    });

    const squat = phone.getByRole('button', { name: /Приседания со штангой/ });
    await squat.click();
    await phone.waitForFunction(() => {
      const row = [...document.querySelectorAll('.mlib-attach')]
        .find((item) => item.textContent.includes('Приседания со штангой'));
      return row && row.getAttribute('aria-pressed') === 'true';
    });

    await phone.getByRole('button', { name: 'Закрыть', exact: true }).click();
    await phone.locator('.sheet').waitFor({ state: 'detached' });
    await phone.getByRole('button', { name: 'Назад: Тренажёры', exact: true }).click();
    const linked = phone.locator('#root main:not([hidden]) .mlib-card').filter({ hasText: 'Разборные гантели' });
    await linked.getByText('2 упр.', { exact: true }).waitFor();
    await linked.click();
    const uses = phone.locator('.mlib-section').filter({has:phone.getByRole('heading',{name:'Связанные упражнения',exact:true})});
    await uses.getByText('Жим гантелей лёжа', {exact:true}).waitFor();
    await uses.getByText('Приседания со штангой', {exact:true}).waitFor();
  } finally {
    await context.close();
  }
});

/**
 * Редактор программы (этап 3, 17.11.2026): тренировки свёрнуты — держать
 * (или тянуть за ручку) — перетащить, нажать — раскрыть BlockEdit. Удалить —
 * с «Вернуть», копия — из листа «+ Тренировка», выйти с несохранённым —
 * только через «Выйти без сохранения?».
 */
test('редактор программы: перетащить, удалить с «Вернуть», копия, выход без сохранения', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ru-RU' });
  const tab = await context.newPage();
  tab.on('pageerror', (error) => consoleErrors.push(String(error)));
  const visible = (sel) => tab.locator('#root main:not([hidden]) ' + sel);
  const titles = () => visible('.plib-ewk__head b').evaluateAll((els) => els.map((el) => el.textContent));

  try {
    await tab.goto(origin + '/?mockRole=trainer');
    await tab.evaluate(() => localStorage.setItem('auth_token_v1', 'demo-session'));
    await tab.goto(origin + '/?mockRole=trainer');

    await tab.getByRole('button', { name: 'Библиотека', exact: true }).click();
    await visible('.plib-card').filter({ hasText: 'Похудение, 3 раза в неделю' }).first().click();
    await tab.getByRole('button', { name: 'Изменить' }).click();
    const rows = visible('.plib-ewk');
    await rows.first().waitFor({ timeout: 5000 });
    await tab.waitForTimeout(500);
    const before = await titles();
    assert.equal(await visible('.plib-ewk.is-open').count(), 0, 'тренировки свёрнуты');
    assert.equal(await tab.getByText('Пустые строки не сохраняются').count(), 0, 'служебной подсказки нет');

    // Тянут за ручку — строка едет сразу, без ожидания
    const g = await rows.nth(0).locator('.plib-ewk__grip').boundingBox();
    const r1 = await rows.nth(1).boundingBox();
    const r0 = await rows.nth(0).boundingBox();
    await tab.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
    await tab.mouse.down();
    for (let i = 1; i <= 8; i += 1) await tab.mouse.move(g.x + g.width / 2, g.y + g.height / 2 + ((r1.y - r0.y + 20) * i) / 8);
    await tab.mouse.up();
    await assert.doesNotReject(tab.waitForFunction((name) => {
      const first = document.querySelector('#root main:not([hidden]) .plib-ewk__head b');
      return first && first.textContent === name;
    }, before[1], { timeout: 5000 }), 'первой стала вторая тренировка');
    assert.ok(await tab.getByRole('button', { name: 'Сохранить — есть несохранённое' }).isVisible(), 'точка — есть несохранённое');

    // Нажать — раскрывается тот же редактор упражнений; удалить — с «Вернуть»
    await rows.nth(1).locator('.plib-ewk__head').click();
    await visible('.plib-ewk.is-open .plan-inline__remove-link').click();
    await visible('.plib-ewk.is-open .plan-inline__remove').getByRole('button', { name: 'Удалить', exact: true }).click();
    await tab.waitForFunction((n) => document.querySelectorAll('#root main:not([hidden]) .plib-ewk').length === n - 1, before.length, { timeout: 3000 });
    await tab.getByRole('button', { name: 'Вернуть' }).click();
    assert.equal(await rows.count(), before.length, 'удалённое вернулось');

    // «+ Тренировка» → копия тренировки этой программы — встаёт последней и раскрыта
    await visible('.plib-addw').click();
    await tab.getByRole('button', { name: /Копия тренировки этой программы/ }).click();
    await tab.locator('.sheet__panel .plib-menu__item').first().click();
    await tab.waitForFunction((n) => document.querySelectorAll('#root main:not([hidden]) .plib-ewk').length === n + 1, before.length, { timeout: 3000 });
    assert.equal((await titles()).at(-1), before[1], 'копия первой (после перестановки) тренировки');
    assert.ok(await rows.last().evaluate((el) => el.classList.contains('is-open')), 'копия раскрыта');

    // Отмена с несохранённым — спрашивает; «Остаться» оставляет правку
    await visible('.plib-etop__c').click();
    await tab.getByRole('alertdialog', { name: 'Выйти без сохранения?' }).waitFor({ timeout: 3000 });
    await tab.getByRole('button', { name: 'Остаться' }).click();
    assert.equal(await rows.count(), before.length + 1, 'правка на месте');
    await visible('.plib-etop__c').click();
    await tab.getByRole('button', { name: 'Выйти', exact: true }).click();
    await visible('.plib-hero').waitFor({ timeout: 5000 });
  } finally {
    await context.close();
  }
});

/**
 * Корзина после смахивания — настоящими касаниями, а не мышью. На телефоне
 * «нажатие» по только что выдвинутой кнопке браузер не присылает, и
 * удаление молчало, хотя мышью всё работало. Ловим именно это.
 */
test('смахнуть подход и нажать корзину пальцем — подход удаляется', async () => {
  const context = await browser.newContext({ viewport: { width: 412, height: 915 }, locale: 'ru-RU', hasTouch: true, isMobile: true });
  const c = await context.newPage();
  c.on('pageerror', (error) => consoleErrors.push(String(error)));
  const cdp = await context.newCDPSession(c);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  try {
    // Вход сам по себе проверен первым тестом — здесь готовый демо-ключ
    await c.goto(origin);
    await c.evaluate(() => localStorage.setItem('auth_token_v1', 'demo-session'));
    await c.goto(origin);
    await c.getByRole('button', { name: 'Тренировки', exact: true }).waitFor({ timeout: 60000 });
    await c.getByRole('button', { name: 'Тренировки', exact: true }).tap();
    const sec = c.locator('.section', { has: c.getByRole('heading', { name: 'Тренировка 2 — низ' }) });
    await sec.getByRole('button', { name: 'Начать тренировку' }).tap();
    // FT-802: на виду — один подход крупно (остальные — столбиками); смахивают его
    const rows = c.locator('.workout__exercise').nth(1).locator('.wk-set.is-shown > .workout__set');
    // 15.11.2026: второе упражнение свёрнуто — раскрываем строкой-сводкой
    await c.locator('.workout__exercise').nth(1).locator('.workout__ex-fold').tap();
    await rows.nth(0).waitFor({ timeout: 20000 });
    // FT-570: инструкции упражнений раскрыты и приходят после открытия — ждём их, иначе подходы съезжают
    await c.locator('.workout__about').first().waitFor({ timeout: 10000 });
    await rows.nth(0).evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await c.waitForTimeout(300);
    const before = await c.locator('.workout__exercise').nth(1).locator('.workout__set').count();
    const b = await rows.nth(0).boundingBox();
    const x0 = b.x + b.width - 60;
    const y = b.y + 10;
    await touch('touchStart', x0, y);
    for (let i = 1; i <= 10; i += 1) { await touch('touchMove', x0 - i * 18, y); await c.waitForTimeout(16); }
    await touch('touchEnd', 0, 0);
    await c.waitForTimeout(400);
    const trash = await rows.nth(0).locator('.swipe__trash').boundingBox();
    await touch('touchStart', trash.x + trash.width / 2, trash.y + trash.height / 2);
    await c.waitForTimeout(60);
    await touch('touchEnd', 0, 0);
    await c.waitForFunction((n) => document.querySelectorAll('.workout__exercise')[1].querySelectorAll('.workout__set').length === n - 1, before, { timeout: 5000 });
  } finally {
    await context.close();
  }
});

/**
 * Полное смахивание, как на iPhone: протянуть подход далеко влево и
 * отпустить — то же, что нажать «Удалить». Настоящими касаниями.
 */
test('протянуть подход далеко влево и отпустить — подход удаляется', async () => {
  const context = await browser.newContext({ viewport: { width: 412, height: 915 }, locale: 'ru-RU', hasTouch: true, isMobile: true });
  const c = await context.newPage();
  c.on('pageerror', (error) => consoleErrors.push(String(error)));
  const cdp = await context.newCDPSession(c);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  try {
    // Вход сам по себе проверен первым тестом — здесь готовый демо-ключ
    await c.goto(origin);
    await c.evaluate(() => localStorage.setItem('auth_token_v1', 'demo-session'));
    await c.goto(origin);
    await c.getByRole('button', { name: 'Тренировки', exact: true }).waitFor({ timeout: 60000 });
    await c.getByRole('button', { name: 'Тренировки', exact: true }).tap();
    const sec = c.locator('.section', { has: c.getByRole('heading', { name: 'Тренировка 2 — низ' }) });
    await sec.getByRole('button', { name: 'Начать тренировку' }).tap();
    // FT-802: на виду — один подход крупно (остальные — столбиками); смахивают его
    const rows = c.locator('.workout__exercise').nth(1).locator('.wk-set.is-shown > .workout__set');
    // 15.11.2026: второе упражнение свёрнуто — раскрываем строкой-сводкой
    await c.locator('.workout__exercise').nth(1).locator('.workout__ex-fold').tap();
    await rows.nth(0).waitFor({ timeout: 20000 });
    // FT-570: инструкции упражнений раскрыты и приходят после открытия — ждём их, иначе подходы съезжают
    await c.locator('.workout__about').first().waitFor({ timeout: 10000 });
    await rows.nth(0).evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await c.waitForTimeout(300);
    // «На сторону» — в заголовке колонки веса (15.11.2026), галочек у
    // подходов нет; касание переключает все подходы упражнения
    const ex2 = c.locator('.workout__exercise').nth(1);
    assert.equal(await ex2.locator('.workout__side input').count(), 0, 'галочек у подходов нет');
    // FT-802: у крупного подхода — подписью над весом
    const sideHead = ex2.locator('.workout__side-head, .wk-val__label--flip').first();
    await sideHead.evaluate(el => el.scrollIntoView({ block: 'center' }));
    await sideHead.tap();
    assert.equal(await sideHead.getAttribute('aria-pressed'), 'true');
    await c.waitForFunction(() => {
      const sessions = JSON.parse(localStorage.getItem('workout_demo_server:3') || '[]');
      const session = sessions.find(s => s.status === 'active');
      return session?.exercises[1].sets.every(s => s.side === 'one');
    });
    if (process.env.SHOT_SIDE) await c.screenshot({ path: process.env.SHOT_SIDE });
    const before = await c.locator('.workout__exercise').nth(1).locator('.workout__set').count();
    await rows.nth(0).evaluate(el => el.scrollIntoView({ block: 'center' }));
    const b = await rows.nth(0).boundingBox();
    const x0 = b.x + b.width - 20;
    const y = b.y + 10;
    await touch('touchStart', x0, y);
    for (let i = 1; i <= 16; i += 1) { await touch('touchMove', x0 - i * 18, y); await c.waitForTimeout(16); }
    // За порогом подпись «Удалить» переехала к пальцу
    const shift = await rows.nth(0).locator('.swipe__label').evaluate((el) => el.style.transform);
    assert.match(shift, /translate3d\(-/, 'за порогом подпись едет к пальцу');
    if (process.env.SHOT_FULL) await c.screenshot({ path: process.env.SHOT_FULL });
    await touch('touchEnd', 0, 0);
    await c.waitForFunction((n) => document.querySelectorAll('.workout__exercise')[1].querySelectorAll('.workout__set').length === n - 1, before, { timeout: 5000 });
  } finally {
    await context.close();
  }
});

test('за весь проход в консоли не было ошибок', () => {
  assert.deepEqual(consoleErrors, []);
});

/**
 * Отдых у тренера (03.10.2026): запустил в «Моих тренировках», свернул,
 * ушёл в другой раздел — экран с тренировкой закрылся, а отдых нет:
 * внизу плашка с отсчётом, в конце — «Отдых окончен». Закрыл там —
 * вернулся к тренировке, второй раз не всплывает.
 */
test('отдых, свёрнутый у тренера, доживает до конца в другом разделе', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ru-RU', hasTouch: true, isMobile: true });
  const phone = await context.newPage();
  phone.on('pageerror', (error) => consoleErrors.push(String(error)));
  await phone.clock.install();
  try {
    await phone.goto(origin + '/?mockRole=trainer');
    await phone.evaluate(() => localStorage.setItem('auth_token_v1', 'demo-session'));
    await phone.goto(origin + '/?mockRole=trainer');
    await phone.getByRole('button', { name: 'Меню', exact: true }).click({ timeout: 20000 });
    await phone.getByRole('button', { name: /Мои тренировки/ }).click();
    const sec = phone.locator('#root main:not([hidden]) .section', { has: phone.getByRole('heading', { name: 'Тренировка 1 — верх' }) });
    await sec.getByRole('button', { name: 'Начать тренировку' }).click({ timeout: 20000 });
    const set = phone.locator('.workout__set').first();
    await set.waitFor({ timeout: 20000 });
    const reps = set.getByRole('textbox').nth(1);
    if (!(await reps.inputValue())) await reps.fill('8');
    await phone.locator('.workout__effort-btn--ok').first().click();
    const restScreen = phone.locator('.rest-screen');
    const restBox = await restScreen.boundingBox();
    assert.ok(restBox, 'полноэкранный таймер виден');
    await swipe(phone,
      { x: restBox.x + restBox.width / 2, y: restBox.y + restBox.height * 0.3 },
      { x: restBox.x + restBox.width / 2, y: restBox.y + restBox.height * 0.55 });
    await phone.locator('.rest-pill').waitFor({ timeout: 5000 });
    // Кнопка остаётся вторым способом свернуть таймер.
    await phone.locator('.rest-pill').click();
    await phone.getByRole('button', { name: 'Свернуть таймер' }).click({ timeout: 5000 });
    // Из «Моих тренировок» — в другой раздел бокового меню: экран тренировки закрывается.
    // Шапка приложения с «Меню» на экране занятия под стеклом его шапки (24.10.2026) —
    // сначала «назад» к программе
    await phone.getByRole('button', { name: /^Назад/ }).first().click();
    await phone.getByRole('button', { name: 'Меню', exact: true }).click();
    await phone.getByRole('button', { name: /^Настройки/ }).click();
    await phone.locator('.rest-pill').waitFor({ timeout: 5000 });
    if (process.env.SHOT_REST_PILL) await phone.screenshot({ path: process.env.SHOT_REST_PILL });
    await phone.clock.fastForward(200000);
    const over = phone.locator('.rest-screen--over');
    await over.waitFor({ timeout: 5000 });
    if (process.env.SHOT_REST_OVER) await phone.screenshot({ path: process.env.SHOT_REST_OVER });
    await over.getByRole('button', { name: 'Закрыть' }).click();
    await over.waitFor({ state: 'detached', timeout: 5000 });
  } finally {
    await context.close();
  }
});

/** Тренировку программы — удержанием вниз (03.10.2026): порядок меняется и сохраняется */
test('тренировка в программе переносится удержанием', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 1400 }, locale: 'ru-RU' });
  const phone = await context.newPage();
  phone.on('pageerror', (error) => consoleErrors.push(String(error)));
  try {
    await phone.goto(origin + '/?mockRole=trainer');
    await phone.evaluate(() => localStorage.setItem('auth_token_v1', 'demo-session'));
    await phone.goto(origin + '/?mockRole=trainer');
    await phone.getByRole('button', { name: 'Меню', exact: true }).click({ timeout: 20000 });
    await phone.getByRole('button', { name: /Мои тренировки/ }).click();
    const titles = () => phone.locator('#root main:not([hidden]) .plan__block .section__title').allInnerTexts();
    const blocks = phone.locator('#root main:not([hidden]) .plan__block');
    await blocks.nth(1).waitFor({ timeout: 10000 });
    const before = await titles();
    const head = phone.locator('#root main:not([hidden]) .plan__block .pc-head').first();
    const first = await blocks.first().boundingBox();
    const second = await blocks.nth(1).boundingBox();
    // FT-791: между карточками 12 px, как в макете
    assert.ok(second.y - first.y - first.height >= 10, 'тренировки разделены межблочным интервалом');
    const b = await head.boundingBox();
    await phone.mouse.move(b.x + 20, b.y + b.height / 2);
    await phone.mouse.down();
    await phone.waitForTimeout(600);
    await phone.mouse.move(b.x + 20, second.y + second.height * 0.8, { steps: 12 });
    await phone.mouse.up();
    await phone.waitForTimeout(400);
    const after = await titles();
    assert.equal(after[0], before[1], 'вторая стала первой');
    assert.equal(after[1], before[0], 'первая — второй');
  } finally {
    await context.close();
  }
});

test('суперсет: упражнение переносится внутри и за рамку, шапка — целиком', async () => {
  // 18.11.2026, макет superset-drag-2026-11-18.html
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ru-RU' });
  const phone = await context.newPage();
  phone.on('pageerror', (error) => consoleErrors.push(String(error)));
  try {
    await phone.goto(origin + '/?mockRole=trainer');
    await phone.evaluate(() => localStorage.setItem('auth_token_v1', 'demo-session'));
    await phone.goto(origin + '/?mockRole=trainer');
    await phone.getByRole('button', { name: 'Меню', exact: true }).click({ timeout: 20000 });
    await phone.getByRole('button', { name: /Мои тренировки/ }).click();
    const block = phone.locator('#root main:not([hidden]) .plan-card').nth(1);
    await block.getByRole('button', { name: 'Править' }).click({ timeout: 10000 });
    const frame = block.locator('.plan-inline__unit--superset').first();
    await frame.waitFor({ timeout: 10000 });
    const names = () => block.locator('.exr__name').allInnerTexts();
    const inFrame = () => frame.locator('.exr__name').allInnerTexts();
    const hold = async (loc, toY) => {
      await loc.scrollIntoViewIfNeeded();
      const b = await loc.boundingBox();
      await phone.mouse.move(b.x + 30, b.y + b.height / 2);
      await phone.mouse.down();
      await phone.waitForTimeout(600);
      await phone.mouse.move(b.x + 30, toY(b), { steps: 14 });
      await phone.mouse.up();
      await phone.waitForTimeout(500);
    };
    const pair = await inFrame();
    assert.ok(pair.length >= 2, 'в демо есть суперсет: ' + pair);

    // Как значки на экране «Домой» iPhone: посреди жеста сосед уже отъехал,
    // на его месте пусто; без черт и второй рамки (18.11.2026)
    {
      const r = frame.locator('[data-row]').nth(1);
      await r.scrollIntoViewIfNeeded();
      const b = await r.boundingBox();
      const top0 = (await frame.locator('[data-row]').first().boundingBox()).y;
      await phone.mouse.move(b.x + 60, b.y + b.height / 2);
      await phone.mouse.down();
      await phone.waitForTimeout(600);
      await phone.mouse.move(b.x + 60, b.y - b.height * 0.1, { steps: 10 });
      await phone.waitForTimeout(400);
      assert.equal(await block.locator('.plan-inline__gap').count(), 1, 'пустое место одно');
      const top1 = (await frame.locator('[data-row]').first().boundingBox()).y;
      assert.ok(top1 - top0 > b.height * 0.8, 'сосед отъехал вниз: ' + top0 + ' → ' + top1);
      assert.equal(await block.locator('.plan-inline__drop, .is-target').count(), 0, 'ни черты, ни подсветки');
      await phone.mouse.move(b.x + 30, b.y + b.height / 2, { steps: 6 });
      await phone.mouse.up();
      await phone.waitForTimeout(500);
    }
    // 1. Внутри рамки: второе — первым, рамка та же
    await hold(frame.locator('.exr').nth(1), (b) => b.y - b.height * 0.9);
    assert.deepEqual((await inFrame()).slice(0, 2), [pair[1], pair[0]], 'порядок внутри суперсета');

    // 2. Шапка — едет весь суперсет: над предыдущим упражнением
    const all = await names();
    const prev = all[all.indexOf(pair[1]) - 1];
    assert.ok(prev && !pair.includes(prev), 'в демо над суперсетом есть упражнение');
    const pb = await block.locator('.exr__name', { hasText: prev }).first().boundingBox();
    await hold(frame.locator('.ss-head'), () => pb.y - pb.height - 60);
    const moved = await names();
    assert.ok(moved.indexOf(prev) > moved.indexOf(pair[0]), 'суперсет целиком выше «' + prev + '»: ' + moved);
    assert.deepEqual((await inFrame()).slice(0, 2), [pair[1], pair[0]], 'суперсет не развалился');

    // 3. За рамку — вышел из суперсета
    const framesBefore = await block.locator('.plan-inline__unit--superset').count();
    const fb = await frame.boundingBox();
    await hold(frame.locator('.exr').first(), () => fb.y + fb.height + 60);
    if (pair.length === 2) assert.equal(await block.locator('.plan-inline__unit--superset').count(), framesBefore - 1, 'из двух — рамки нет');
    else assert.ok(!(await inFrame()).includes(pair[1]), 'вышел из рамки');
  } finally {
    await context.close();
  }
});

test('суперсет: смахнуть упражнение — «Из суперсета», шапку — «Удалить оба» и «Вернуть»', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ru-RU' });
  const phone = await context.newPage();
  phone.on('pageerror', (error) => consoleErrors.push(String(error)));
  try {
    await phone.goto(origin + '/?mockRole=trainer');
    await phone.evaluate(() => localStorage.setItem('auth_token_v1', 'demo-session'));
    await phone.goto(origin + '/?mockRole=trainer');
    await phone.getByRole('button', { name: 'Меню', exact: true }).click({ timeout: 20000 });
    await phone.getByRole('button', { name: /Мои тренировки/ }).click();
    const block = phone.locator('#root main:not([hidden]) .plan-card').nth(1);
    await block.getByRole('button', { name: 'Править' }).click({ timeout: 10000 });
    const frames = block.locator('.plan-inline__unit--superset');
    await frames.first().waitFor({ timeout: 10000 });
    const swipe = async (loc) => {
      await loc.scrollIntoViewIfNeeded();
      const b = await loc.boundingBox();
      const y = b.y + Math.min(20, b.height / 2);
      await phone.mouse.move(b.x + b.width - 12, y);
      await phone.mouse.down();
      await phone.mouse.move(b.x + b.width - 140, y, { steps: 8 });
      await phone.mouse.up();
      await phone.waitForTimeout(400);
    };
    const count = () => block.locator('.exr').count();
    // Упражнение в рамке: два действия, «Из суперсета» — под рамку
    const rows = await count();
    const framesBefore = await frames.count();
    const name = await frames.first().locator('.exr__name').first().innerText();
    await swipe(frames.first().locator('.exr').first());
    await block.getByRole('button', { name: 'Убрать «' + name + '» из суперсета' }).click();
    await phone.waitForTimeout(400);
    assert.equal(await count(), rows, 'упражнение не удалено');
    const left = await frames.count() === framesBefore ? await frames.first().locator('.exr__name').allInnerTexts() : [];
    assert.ok(!left.includes(name), 'вышло из суперсета');

    // Шапка: «Удалить оба» → «Вернуть»
    await block.locator('.ss-link:not(.ss-link--in) .ss-link__b').first().click();
    await phone.waitForTimeout(400);
    const frame = frames.first();
    const members = await frame.locator('.exr').count();
    const total = await count();
    await swipe(frame.locator('.ss-head'));
    await block.getByRole('button', { name: /^Удалить суперсет .+ целиком$/ }).click();
    await phone.waitForFunction(([n]) => document.querySelectorAll('#root main:not([hidden]) .plan-card')[1].querySelectorAll('.exr').length === n, [total - members], { timeout: 5000 });
    assert.ok(await block.getByText(/Суперсет удалён · \d/).isVisible(), 'подпись «Суперсет удалён»');
    await block.getByRole('button', { name: 'Вернуть' }).click();
    assert.equal(await count(), total, 'вернулись все');
    assert.equal(await frame.locator('.exr').count(), members, 'и суперсет');
  } finally {
    await context.close();
  }
});

test('FT-568: список и карточка показывают один баланс даже со старым кешем обзора', async () => {
  const context = await browser.newContext({ viewport: VIEWPORT, locale: 'ru-RU', isMobile: true, hasTouch: true });
  const phone = await context.newPage();
  phone.on('pageerror', (error) => consoleErrors.push(String(error)));
  try {
    await phone.goto(origin + '/?mockRole=trainer');
    await phone.evaluate(() => {
      localStorage.setItem('auth_token_v1', 'demo-session');
      localStorage.setItem('api_cache_v1:client.overview|{"clientRow":3}', JSON.stringify({
        at: Date.now() - 86400000, data: { row: 3, balance: 58500, price: 2250,
          trainingsLeft: 26, trainingsThisMonth: 4, nextTrainingDate: '2026-10-11T18:00:00' },
      }));
    });
    await phone.goto(origin + '/?mockRole=trainer');
    await phone.getByRole('tab', { name: /^Все · / }).click({ timeout: 10000 });
    const row = phone.locator('#root main:not([hidden]) .item').filter({ hasText: 'Анна Морозова' }).first();
    await row.waitFor({ timeout: 20000 });
    assert.match(await row.innerText(), /12\s*000/);
    await phone.evaluate(() => {
      window.__balanceHints = [];
      new MutationObserver(() => {
        const hint = document.querySelector('.card-section[data-view="overview"] .home-pack__money');
        if (hint) window.__balanceHints.push(hint.textContent);
      }).observe(document.getElementById('root'), { childList: true, subtree: true, characterData: true });
    });
    await row.click();
    const overview = phone.locator('.card-section[data-view="overview"]');
    await overview.locator('.home-pack__money').waitFor({ timeout: 10000 });
    assert.match(await overview.locator('.home-pack__money').innerText(), /12\s*000 ₽ на балансе/);
    // Число и единица — через неразрывный пробел (Qty, FT-665)
    // «4 тренировки» или «4 из N» билетиками (главная, этап 1, 19.11.2026)
    assert.match(await overview.locator('.home-pack__value').innerText(), /4.(тренировки|из)/);
    await phone.waitForTimeout(700);
    assert.ok((await phone.evaluate(() => window.__balanceHints)).every((hint) => !hint.includes('58')),
      'устаревший кеш не мелькает даже до ответа сервера');
    await phone.getByRole('button', { name: 'К списку' }).click();
    await phone.locator('.item').filter({ hasText: 'Анна Морозова' }).first().click();
    assert.match(await phone.locator('.card-section[data-view="overview"] .home-pack__money').innerText(), /12\s*000/);
  } finally {
    await context.close();
  }
});

test('в карточке клиента тренировки выбираются, копируются, удаляются и переименовываются', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ru-RU', hasTouch: true, isMobile: true });
  const phone = await context.newPage();
  phone.on('pageerror', (error) => consoleErrors.push(String(error)));
  try {
    await phone.goto(origin + '/?mockRole=trainer');
    await phone.evaluate(() => {
      localStorage.setItem('auth_token_v1', 'demo-session');
      localStorage.setItem('workout_demo_server:99', JSON.stringify([{
        id: 'completed-for-rename',
        title: 'Завершённая тренировка',
        sourceBlock: 'Тренировка 1 — верх',
        month: 'Сентябрь 2026',
        status: 'completed',
        revision: 0,
        requestId: '',
        startedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        exercises: [{ id: 'exercise-1', name: 'Жим лёжа', sets: [{ id: 'set-1', state: 'done', kind: 'work', weight: '70', reps: '8', rpe: '' }] }],
      }]));
    });
    await phone.goto(origin + '/?mockRole=trainer');
    await phone.getByRole('button', { name: 'Меню', exact: true }).click({ timeout: 20000 });
    await phone.getByRole('button', { name: /Мои тренировки/ }).click();

    const blocks = phone.locator('#root main:not([hidden]) .plan__block');
    await blocks.nth(1).waitFor({ timeout: 10000 });
    const before = await blocks.count();
    // «Выбрать несколько» — из «⋯» карточки (FT-791): она уже выбрана
    await blocks.nth(0).getByRole('button', { name: /^Ещё действия/ }).click();
    await phone.getByRole('button', { name: 'Выбрать несколько' }).click();
    await phone.getByText('Выбрано: 1').waitFor({ timeout: 5000 });
    await blocks.nth(1).click();
    if (process.env.SHOT_PLAN_ACTIONS) await phone.screenshot({ path: process.env.SHOT_PLAN_ACTIONS, fullPage: true });
    await phone.getByRole('button', { name: 'Копировать', exact: true }).click();
    await phone.waitForFunction((count) => document.querySelectorAll('#root main:not([hidden]) .plan__block').length === count + 2, before);

    // Полное смахивание одной копии удаляет её и оставляет восстановление.
    const copy = blocks.nth(1);
    const box = await copy.boundingBox();
    await phone.mouse.move(box.x + box.width - 20, box.y + box.height / 2);
    await phone.mouse.down();
    await phone.mouse.move(box.x + 20, box.y + box.height / 2, { steps: 8 });
    await phone.mouse.up();
    await phone.getByRole('button', { name: 'Вернуть', exact: true }).waitFor({ timeout: 5000 });

    await phone.getByRole('tab', { name: /^Сделано/ }).click();
    const rename = phone.getByRole('button', { name: /^Переименовать:/ }).first();
    await rename.waitFor({ timeout: 10000 });
    const original = (await rename.innerText()).trim();
    await rename.click();
    const input = phone.getByRole('textbox', { name: 'Название тренировки' });
    await input.fill(original + ' · исправлено');
    await input.press('Enter');
    await phone.getByRole('button', { name: 'Переименовать: ' + original + ' · исправлено' }).waitFor({ timeout: 5000 });
  } finally {
    await context.close();
  }
});


// FT-792: ключевое слово упражнения («Коротко») — подпись под картинкой в
// ленте; не задано — только номер, из названия не угадывается. Задаётся в
// карточке упражнения библиотеки, до 20 знаков со счётчиком
test('ключевое слово упражнения: подпись в ленте и поле в библиотеке', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ru-RU', hasTouch: true, isMobile: true });
  const phone = await context.newPage();
  phone.on('pageerror', (error) => consoleErrors.push(String(error)));
  try {
    await phone.goto(origin);
    await phone.evaluate(() => localStorage.setItem('auth_token_v1', 'demo-session'));
    await phone.goto(origin);
    await phone.getByRole('button', { name: 'Тренировки', exact: true }).click({ timeout: 20000 });
    const keep = phone.getByRole('button', { name: /Оставить в прошлой неделе/ });
    if (await keep.waitFor({ timeout: 2500 }).then(() => true, () => false)) await keep.click();
    const main = phone.locator('#root main:not([hidden])');
    await main.locator('.pc-strip').first().waitFor({ timeout: 15000 });
    const words = await main.locator('.pc-tile__word').allInnerTexts();
    assert.ok(words.includes('Жим гантелей сидя'), 'слово из базы под картинкой: ' + words.join(', '));
    assert.ok(!words.some((w) => /^(Жим|Тяга|Подтягивания)$/.test(w)), 'без угаданных подписей: ' + words.join(', '));
    // Есть слова — колонки 80 px, картинка прежняя (64 px)
    const tile = await main.locator('.pc-strip--words .pc-tile').first().boundingBox();
    const thumb = await main.locator('.pc-strip--words .pc-tile__ph').first().boundingBox();
    assert.equal(Math.round(tile.width), 80);
    assert.equal(Math.round(thumb.width), 64);
    await context.close();

    const coach = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ru-RU', hasTouch: true, isMobile: true });
    const tab = await coach.newPage();
    tab.on('pageerror', (error) => consoleErrors.push(String(error)));
    try {
      await tab.goto(origin + '/?mockRole=trainer');
      await tab.evaluate(() => localStorage.setItem('auth_token_v1', 'demo-session'));
      await tab.goto(origin + '/?mockRole=trainer');
      await tab.getByRole('button', { name: 'Библиотека', exact: true }).click({ timeout: 20000 });
      await tab.getByRole('tab', { name: 'Упражнения', exact: true }).click();
      await tab.getByText('Махи гантелями в стороны', { exact: true }).first().click();
      await tab.locator('.elib-dock').getByRole('button', { name: 'Изменить', exact: true }).click();
      await tab.locator('.elib-box').filter({ hasText: 'Характеристики' }).getByRole('button', { name: 'Изменить' }).click();
      const input = tab.getByRole('textbox', { name: /Коротко — в ленте программы/ });
      await input.waitFor({ timeout: 5000 });
      assert.match(await tab.locator('.elib-ed__pills').innerText(), /Махи/);
      await input.fill('Махи гантелями в стороны стоя');
      assert.equal(await input.inputValue(), 'Махи гантелями в сто', 'не длиннее 20 знаков');
      await tab.getByText('20 / 20').waitFor({ timeout: 2000 });
      await input.fill('Махи вбок');
      await tab.getByRole('button', { name: 'Готово', exact: true }).click();
      await tab.getByRole('button', { name: 'Сохранить', exact: true }).click();
      await tab.locator('.elib-ed__pills').getByText('Махи вбок', { exact: true }).waitFor({ timeout: 5000 });
    } finally {
      await coach.close();
    }
  } finally {
    await context.close().catch(() => {});
  }
});


// FT-791, 15.11.2026: листание ленты упражнений вбок во «Всей программе» не
// выдвигает удаление тренировки — у ленты своя прокрутка (data-no-swipe)
test('лента упражнений листается вбок без меню удаления', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ru-RU', hasTouch: true, isMobile: true });
  const phone = await context.newPage();
  phone.on('pageerror', (error) => consoleErrors.push(String(error)));
  try {
    await phone.goto(origin + '/?mockRole=trainer');
    await phone.evaluate(() => localStorage.setItem('auth_token_v1', 'demo-session'));
    await phone.goto(origin + '/?mockRole=trainer');
    await phone.getByRole('button', { name: 'Меню', exact: true }).click({ timeout: 20000 });
    await phone.getByRole('button', { name: /Мои тренировки/ }).click();
    await phone.getByRole('tab', { name: /^Вся программа/ }).click();
    const block = phone.locator('#root main:not([hidden]) .plan__block-swipe').nth(1);
    const strip = block.locator('.pc-strip');
    await strip.waitFor({ timeout: 10000 });
    const box = await strip.boundingBox();
    await phone.mouse.move(box.x + box.width - 20, box.y + box.height / 2);
    await phone.mouse.down();
    await phone.mouse.move(box.x + 20, box.y + box.height / 2, { steps: 10 });
    await phone.mouse.up();
    await phone.waitForTimeout(400);
    const shift = await block.locator('.swipe__content').evaluate((el) => el.style.transform || '');
    assert.ok(!/translate/.test(shift) || /\(0px/.test(shift), 'карточка не сдвинута: ' + shift);
    assert.equal(await phone.getByRole('button', { name: 'Вернуть', exact: true }).count(), 0, 'не удалена');
  } finally {
    await context.close();
  }
});

test('FT-775: программа по датам переживает reload, пауза сохраняется одним действием', async () => {
  const context = await browser.newContext({ viewport: VIEWPORT, locale: 'ru-RU', isMobile: true, hasTouch: true });
  const phone = await context.newPage();
  const errors = [];
  phone.on('pageerror', (e) => errors.push(String(e)));
  try {
    await phone.goto(origin);
    await phone.evaluate(() => {
      const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const now = new Date(); const start = new Date(now); start.setDate(now.getDate() - (now.getDay() + 6) % 7 - 14);
      const month = 'Октябрь 2026';
      const blocks = ['Текущая А', 'Текущая Б', 'Следующая В'].map((title, i) => ({ id: 'b' + String(i + 1).padStart(16, '0'), title, week: i < 2 ? 1 : 2,
        exercises: [{ name: 'Жим лёжа', sets: '3', reps: '8', weight: '40', prevWeight: '', exerciseId: null }] }));
      localStorage.setItem('auth_token_v1', 'demo-session');
      localStorage.setItem('ft775-program-demo', JSON.stringify({ month, blocks, weeks: { [month]: { schedule: 1, startsOn: key(start), effectiveOn: key(start), length: 2, startWeek: 1, rule: 'skip', choices: {} } } }));
    });
    await phone.reload();
    await phone.getByRole('button', { name: 'Тренировки', exact: true }).click();
    await phone.getByRole('heading', { name: 'Текущая А', exact: true }).waitFor();
    assert.equal(await phone.getByRole('heading', { name: 'Следующая В', exact: true }).count(), 0);
    await phone.reload();
    await phone.getByRole('button', { name: 'Тренировки', exact: true }).click();
    await phone.getByRole('heading', { name: 'Текущая Б', exact: true }).waitFor();
    if (process.env.SHOT_FT775_CLIENT) await phone.screenshot({ path: process.env.SHOT_FT775_CLIENT, fullPage: true });
    await phone.evaluate(() => {
      const saved = localStorage.getItem('ft775-program-demo');
      localStorage.clear();
      localStorage.setItem('auth_token_v1', 'demo-session');
      localStorage.setItem('ft775-program-demo', saved);
    });
    await phone.goto(origin + '/?mockRole=trainer');
    await phone.getByRole('button', { name: 'Меню', exact: true }).click();
    await phone.getByRole('button', { name: /Мои тренировки/ }).click();
    await phone.getByRole('button', { name: 'Настроить', exact: true }).click();
    await phone.getByRole('button', { name: 'Пауза', exact: true }).click();
    await phone.getByRole('button', { name: 'Добавить', exact: true }).click();
    await phone.getByRole('button', { name: 'Сохранить', exact: true }).click();
    await phone.getByText('Пауза — неделя не считается пропуском', { exact: true }).waitFor();
    assert.equal(await phone.getByRole('button', { name: 'Начать тренировку', exact: true }).count(), 0);
    const stored = await phone.evaluate(() => JSON.parse(localStorage.getItem('ft775-program-demo')));
    assert.equal(stored.weeks['Октябрь 2026'].pauses.length, 1);
    assert.equal(stored.weeks['Октябрь 2026'].history.length, 1);
    if (process.env.SHOT_FT775_TRAINER) await phone.screenshot({ path: process.env.SHOT_FT775_TRAINER, fullPage: true });
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('внеплановая тренировка из библиотеки и порядок недели — только тренеру', { timeout: 240000 }, async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 1400 }, locale: 'ru-RU', isMobile: true, hasTouch: true });
  const phone = await context.newPage();
  const errors = [];
  phone.on('pageerror', (e) => errors.push(String(e)));
  try {
    await phone.goto(origin);
    await phone.evaluate(() => {
      const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const now = new Date(); const start = new Date(now); start.setDate(now.getDate() - (now.getDay() + 6) % 7);
      const month = 'Октябрь 2026';
      const blocks = ['Текущая А', 'Текущая Б', 'Текущая В'].map((title, i) => ({ id: 'b' + String(i + 1).padStart(16, '0'), title, week: 1,
        exercises: [{ name: 'Жим лёжа', sets: '3', reps: '8', weight: '40', prevWeight: '', exerciseId: null }] }));
      localStorage.setItem('auth_token_v1', 'demo-session');
      localStorage.setItem('ft775-program-demo', JSON.stringify({ month, blocks, weeks: { [month]: { schedule: 1, startsOn: key(start), effectiveOn: key(start), length: 2, startWeek: 1, rule: 'skip', choices: {} } } }));
    });
    await phone.goto(origin + '/?mockRole=trainer');
    await phone.getByRole('button', { name: 'Меню', exact: true }).click();
    await phone.getByRole('button', { name: /Мои тренировки/ }).click();
    await phone.getByRole('heading', { name: 'Текущая А', exact: true }).waitFor({ timeout: 20000 });
    const titles = () => phone.locator('#root main:not([hidden]) .plan__block .section__title').allInnerTexts();
    const before = await titles();
    const add = phone.getByRole('button', { name: 'Добавить из библиотеки', exact: true });
    await add.waitFor();
    // порядок: вторая — наверх
    const heads = phone.locator('#root main:not([hidden]) .plan__block .pc-head');
    const a = await heads.nth(1).boundingBox();
    const b = await heads.first().boundingBox();
    await phone.mouse.move(a.x + 20, a.y + a.height / 2);
    await phone.mouse.down();
    await phone.waitForTimeout(600);
    await phone.mouse.move(a.x + 20, b.y + 4, { steps: 12 });
    await phone.mouse.up();
    await phone.waitForTimeout(600);
    const moved = await titles();
    assert.equal(moved[0], before[1], 'вторая стала первой');
    // добавление
    await add.click();
    await phone.getByRole('heading', { name: 'Добавить из библиотеки' }).or(phone.getByText('Тренировка встанет на этой неделе')).first().waitFor();
    await phone.locator('.sheet .item').first().click();
    await phone.getByRole('radio', { name: 'Следующей по порядку' }).waitFor();
    await phone.locator('.sheet').getByRole('button', { name: 'Добавить', exact: true }).click();
    await phone.waitForTimeout(800);
    assert.equal((await titles()).length, before.length + 1, 'тренировка добавилась на неделю');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('FT-841: список меню, свои блюда, фильтры и покупки на узком экране', async (t) => {
  for (const width of [320, 390]) for (const colorScheme of ['light', 'dark']) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, locale: 'ru-RU', colorScheme, hasTouch: true, isMobile: true });
    try {
      const phone = await context.newPage();
      phone.setDefaultTimeout(10000);
      await phone.addInitScript(scheme => {
        localStorage.setItem('auth_token_v1', 'demo-session');
        localStorage.setItem('app_theme_v1', scheme);
      }, colorScheme);
      await phone.goto(origin + '/?mockRole=trainer');
      await phone.getByRole('button', { name: 'Меню', exact: true }).click();
      await phone.getByRole('button', { name: /Мои тренировки/ }).click();
      const visible = phone.locator('#root main:not([hidden])');
      await visible.getByRole('tab', { name: 'Питание', exact: true }).click();
      const diary = visible.getByTestId('nutrition-diary');
      const settings = diary.getByRole('button', { name: 'Настройки питания', exact: true });
      assert.ok((await settings.boundingBox()).height >= 44);
      assert.equal(await settings.locator('svg').count(), 1);
      await settings.click();
      await diary.getByRole('button', { name: 'Анкета питания' }).waitFor();
      await diary.getByRole('tab', { name: 'Дневник' }).click();
      await diary.locator('.nt-day-summary .panel').waitFor();
      const summary = await diary.locator('.nt-day-summary .panel').boundingBox();
      const actions = await diary.locator('.nt-add').boundingBox();
      assert.ok(actions.y - summary.y - summary.height >= 12);
      const week = diary.getByRole('tab', { name: 'Итоги' });
      await week.click();
      await diary.getByRole('group', { name: 'Калории по дням' }).waitFor();
      const oldPeriod = await diary.locator('.nt-week__period b').textContent();
      await diary.getByRole('button', { name: 'Предыдущая неделя' }).click();
      await diary.getByRole('group', { name: 'Калории по дням' }).waitFor();
      assert.notEqual(await diary.locator('.nt-week__period b').textContent(), oldPeriod);
      await diary.locator('.nt-wb').last().click();
      assert.equal(await diary.getByRole('tab', { name: 'Дневник' }).getAttribute('aria-selected'), 'true');
      const ideas = diary.getByRole('tab', { name: 'Меню' });
      await ideas.click();
      await diary.getByRole('tab', { name: 'Мои блюда', exact: true }).click();
      await diary.getByRole('button', { name: 'Настройки меню', exact: true }).click();
      const ownSettings = phone.getByRole('dialog', { name: 'Настройки меню' });
      assert.equal(await ownSettings.getByText('Приём пищи', { exact: true }).count(), 0);
      await ownSettings.getByRole('button', { name: 'Готово', exact: true }).click();
      await ownSettings.waitFor({ state: 'hidden' });
      await phone.locator('.sheet.is-leaving').waitFor({ state: 'detached' });
      const create = diary.getByRole('button', { name: /Создать своё блюдо/ });
      assert.equal(await diary.locator('.nt-tips').count(), 0, 'советы перенесены в Итоги');
      await create.click();
      await phone.getByRole('heading', { name: 'Свой рецепт', exact: true }).waitFor();
      await phone.keyboard.press('Escape');
      await phone.getByRole('heading', { name: 'Свой рецепт', exact: true }).waitFor({ state: 'hidden' });
      await phone.locator('.sheet.is-leaving').waitFor({ state: 'detached' });
      await diary.getByRole('tab', { name: 'Сейчас', exact: true }).click();
      const filters = diary.getByRole('button', { name: 'Настройки меню' });
      assert.equal(await filters.locator('svg').count(), 1);
      await filters.click();
      const filterSheet = phone.getByRole('dialog', { name: 'Настройки меню' });
      await filterSheet.getByRole('button', { name: 'Любая', exact: true }).click();
      await filterSheet.getByRole('button', { name: /^Показать/ }).click();

      assert.equal(await diary.locator('.nt-deck').count(), 0);
      const count = await diary.locator('.nt-menu-dish').count();
      assert.ok(count >= 3 && count <= 5);
      await diary.getByRole('button', { name: /Список покупок/ }).click();
      const shopping = phone.getByRole('dialog', { name: 'Список покупок' });
      const check = shopping.getByRole('checkbox').first();
      const checkName = await check.getAttribute('aria-label');
      await check.check();
      assert.ok(await shopping.getByRole('checkbox', { name: checkName, exact: true }).isChecked());
      await phone.keyboard.press('Escape');
      await phone.locator('.sheet.is-leaving').waitFor({ state: 'detached' });
      await diary.getByRole('button', { name: /Список покупок/ }).click();
      assert.ok(await shopping.getByRole('checkbox', { name: checkName, exact: true }).isChecked());
      await phone.screenshot({ path: `/tmp/ft841-shopping-${colorScheme}-${width}.png`, fullPage: true });
      await phone.keyboard.press('Escape');
      await phone.locator('.sheet.is-leaving').waitFor({ state: 'detached' });
      await diary.getByRole('tab', { name: 'Неделя', exact: true }).click();
      const toolbarBox = await diary.locator('.nt-menu-toolbar').boundingBox();
      const cartBox = await diary.getByRole('button', { name: /Список покупок/ }).boundingBox();
      assert.ok(cartBox.x + cartBox.width <= toolbarBox.x + toolbarBox.width + 1);
      const ownTabBox = await diary.getByRole('tab', { name: 'Мои блюда', exact: true }).boundingBox();
      assert.ok(ownTabBox.x + ownTabBox.width <= cartBox.x + 1, 'таблетки помещаются рядом с корзиной');
      await diary.locator('.nt-menu-week__day').first().waitFor();
      await diary.getByRole('button', { name: 'Настройки меню', exact: true }).click();
      const weekSettings = phone.getByRole('dialog', { name: 'Настройки меню' });
      assert.equal(await weekSettings.getByText('Приём пищи', { exact: true }).count(), 0);
      assert.equal(await weekSettings.getByRole('button', { name: /^Показать/ }).count(), 0);
      await weekSettings.getByRole('button', { name: 'Подбор блюд в «Сейчас»', exact: true }).click();
      await weekSettings.getByText('Приём пищи', { exact: true }).waitFor();
      await weekSettings.getByRole('button', { name: /^Показать/ }).click();
      await weekSettings.waitFor({ state: 'hidden' });
      await phone.locator('.sheet.is-leaving').waitFor({ state: 'detached' });
      assert.equal(await diary.getByRole('tab', { name: 'Сейчас', exact: true }).getAttribute('aria-selected'), 'true');
      await diary.getByRole('tab', { name: 'Неделя', exact: true }).click();
      assert.equal(await diary.locator('.nt-menu-week__day').count(), 1);
      assert.equal(await diary.getByRole('tablist', { name: 'Дни меню' }).getByRole('tab').count(), 7);
      await diary.getByRole('tablist', { name: 'Дни меню' }).getByRole('tab').nth(1).click();
      await diary.getByRole('button', { name: 'Пересобрать день' }).click();
      await phone.screenshot({ path: join(ROOT, '..', '.agent-desk-attachments', `ft842-header-${width}-${colorScheme}.png`), fullPage: true });
      const weekAdd = diary.locator('.nt-menu-week__day').first().getByRole('button', { name: /^Записать:/ }).first();
      const plannedDay = (await weekAdd.getAttribute('aria-label')).match(/(\d{4}-\d{2}-\d{2})$/)[1];
      await weekAdd.click();
      const plannedEntry = phone.getByRole('dialog', { name: 'Записать съеденное', exact: true });
      await plannedEntry.getByRole('button', { name: 'Записать в дневник', exact: true }).click();
      await phone.waitForFunction(date => Object.values(JSON.parse(localStorage.getItem('nutrition_demo_server:99')).days).some(d => d.day === date && d.entries.length > 0), plannedDay);
      await phone.locator('.sheet.is-leaving').waitFor({ state: 'detached' });

      await diary.getByRole('tab', { name: 'Сейчас', exact: true }).click();
      await phone.screenshot({ path: `/tmp/ft841-now-${colorScheme}-${width}.png`, fullPage: true });
      await diary.getByRole('button', { name: /^Записать:/ }).first().click();
      await phone.getByRole('heading', { name: 'Записать съеденное', exact: true }).waitFor();
      assert.equal(await ideas.getAttribute('aria-selected'), 'true');
      assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), width);
    } finally {
      await context.close();
    }
  }
});

test('FT-825: плашка открывает своё занятие на текущем упражнении, номер клиента из URL игнорируется', async () => {
  for (const role of ['trainer', 'client']) {
    const context = await browser.newContext({ viewport: VIEWPORT, locale: 'ru-RU', hasTouch: true, isMobile: true });
    try {
      const phone = await context.newPage();
      const errors = [];
      phone.on('pageerror', error => errors.push(String(error)));
      const workout = fromPlan({ title: 'Переход с плашки', exercises: Array.from({ length: 12 }, (_, i) => ({ name: 'Упражнение номер ' + (i + 1), sets: '3', reps: '8', weight: '60' })) }, 'Декабрь 2026');
      workout.revision = 1;
      const focus = workout.exercises[10].id;
      await phone.addInitScript(({ workout, focus }) => {
        localStorage.setItem('auth_token_v1', 'demo-session');
        localStorage.setItem('workout_demo_server:3', JSON.stringify([workout]));
        localStorage.setItem('fittrack_live_v1', JSON.stringify({ sessionId: workout.id, clientRow: 3 }));
        window.__liveScroll = [];
        const scroll = Element.prototype.scrollIntoView;
        Element.prototype.scrollIntoView = function (...args) {
          window.__liveScroll.push(this.dataset.anchor || this.dataset.unit || '');
          return scroll.apply(this, args);
        };
      }, { workout, focus });
      await phone.goto(origin + '/?mockRole=' + role + '&liveWorkout=' + workout.id + '&exercise=' + focus + '&clientRow=999');
      const section = phone.locator('[data-unit="' + focus + '"]');
      await section.waitFor();
      await phone.waitForFunction(id => window.__liveScroll.includes(id), focus);
      assert.ok(await section.getByRole('button', { name: 'Норм', exact: true }).count(), 'нужное упражнение раскрыто');
      await phone.screenshot({ path: '/tmp/ft825-link-' + role + '.png', fullPage: true });
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  }
});

test('FT-831: сплит из существующей и новой карточки, переход к партнёру', { timeout: 90000 }, async () => {
  for (const [width, colorScheme] of [[320, 'dark'], [390, 'light'], [320, 'light'], [390, 'dark']]) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, locale: 'ru-RU', colorScheme, hasTouch: true, isMobile: true });
    try {
      const phone = await context.newPage();
      const errors = [];
      phone.on('pageerror', e => errors.push(String(e)));
      phone.setDefaultTimeout(8000);
      await phone.addInitScript(scheme => {
        localStorage.setItem('auth_token_v1', 'demo-session');
        localStorage.setItem('app_theme_v1', scheme);
      }, colorScheme);
      await phone.goto(origin + '/?mockRole=trainer');
      await phone.getByRole('tab', { name: /^Сплиты/ }).click();
      await phone.getByRole('button', { name: 'Новый сплит' }).click();
      const form = phone.locator('.split-form');
      await form.locator('select').first().selectOption({ label: 'Анна Морозова' });
      assert.equal(await form.locator('select').last().locator('option[value="3"]').evaluate(option => option.disabled), true);
      await form.locator('input').fill('Юля');
      assert.ok(await form.evaluate(el => el.scrollWidth <= el.clientWidth));
      await phone.screenshot({ path: `/tmp/add831-${width}-${colorScheme}.png` });
      await form.getByRole('button', { name: 'Создать сплит' }).click();
      for (const name of ['Юля', 'Анна Морозова']) {
        const partner = phone.getByRole('button', { name: 'Открыть карточку · ' + name });
        await partner.waitFor();
        await partner.scrollIntoViewIfNeeded();
        await phone.screenshot({ path: `/tmp/ft831-live-${width}-${name}.png` });
        assert.equal(await partner.evaluate(el => el.scrollWidth <= el.clientWidth && el.offsetHeight >= 44), true);
        await partner.click();
        await phone.getByRole('heading', { name, exact: true }).waitFor();
      }
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});

test('FT-852: восемь занятий без программы открываются из переключателя месяцев', async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
  try {
    await page.addInitScript(() => {
      localStorage.setItem('auth_token_v1', 'demo-session');
      const sessions = Array.from({ length: 8 }, (_, i) => ({
        id: 'history-' + i, status: 'completed', month: 'Октябрь 2020',
        title: 'Занятие архива ' + i, startedAt: '2020-11-0' + (i + 1) + 'T12:00:00Z', exercises: [],
      }));
      localStorage.setItem('workout_demo_server:3', JSON.stringify(sessions));
    });
    await page.goto(origin + '/?mockRole=client');
    await page.getByRole('button', { name: 'Тренировки', exact: true }).click();
    const months = page.locator('.plan__months');
    await months.getByText('Ноябрь 2020', { exact: true }).click({ timeout: 12000 });
    await page.getByText('Занятие архива 7', { exact: true }).waitFor({ timeout: 5000 });
    assert.equal(await page.getByRole('button', { name: 'Посмотреть веса' }).count(), 8);
    await months.locator('button').first().click();
    await page.getByText('Занятие архива 7', { exact: true }).waitFor({ state: 'hidden' });
  } finally { await page.close(); }
});
