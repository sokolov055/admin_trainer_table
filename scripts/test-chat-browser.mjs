import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join, extname, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';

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
    await page.locator('.chat-entry').click();
    const field = page.getByRole('textbox', { name: 'Сообщение', exact: true });
    await field.waitFor();
    assert.equal(await field.inputValue(), '');
    await field.fill('Личный черновик FT-586');
    await page.waitForFunction(() => Object.keys(localStorage).some(k => k.startsWith('fit:chat-draft:[')));
    const id = await page.evaluate(() => Object.keys(localStorage).find(k => k.startsWith('fit:chat-draft:[')).slice('fit:chat-draft:'.length));
    await page.reload();
    await page.locator('.chat-entry').click();
    await field.waitFor();
    assert.equal(await field.inputValue(), 'Личный черновик FT-586');
    await page.evaluate(id => localStorage.setItem('fit:chat-outbox:' + id, JSON.stringify([
      { localId: 'recover-586', text: 'Очередь после перезапуска FT-586', at: new Date().toISOString(), from: 'me' },
    ])), id);
    await page.reload();
    await page.locator('.chat-entry').click();
    await page.waitForFunction(id => !localStorage.getItem('fit:chat-outbox:' + id), id);
    assert.equal(await page.locator('.chat-bubble__text').filter({ hasText: 'Очередь после перезапуска FT-586' }).count(), 1);
    assert.equal(await page.getByText('Чужая старая очередь', { exact: true }).count(), 0);
    await page.goto(origin + '/?mockRole=trainer');
    await page.getByRole('button', { name: /Чаты/ }).last().click();
    await page.locator('.chat-line').first().click();
    await field.waitFor();
    assert.equal(await field.inputValue(), '', 'тренер не видит черновик клиента');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await new Promise(r => server.close(r));
  }
});
