import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { build } from 'esbuild';
import React from 'react';
import renderer, { act } from 'react-test-renderer';

const calls = [];
globalThis.__shareApi = async (action, params) => {
  calls.push([action, params]);
  if (action === 'library.share.get') {
    const count = (params.ids || [params.id]).length;
    return {
      trainers: [
        { id: 2, name: 'Мария', accessCount: count, selected: true },
        { id: 3, name: 'Андрей', accessCount: count > 1 ? 1 : 0, selected: false },
        { id: 4, name: 'Кира', accessCount: 0, selected: false },
      ],
    };
  }
  return { selectedCount: params.trainerIds.length };
};

const output = await build({
  entryPoints: ['src/trainer/LibraryShare.jsx'],
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'node',
  external: ['react'],
  loader: { '.css': 'empty' },
  plugins: [{
    name: 'stubs',
    setup(b) {
      b.onResolve({ filter: /^\.\.?\/(api|telegram|ui|icons)\.jsx?$/ }, (args) => ({ path: args.path, namespace: 'stub' }));
      b.onLoad({ filter: /api\.js$/, namespace: 'stub' }, () => ({ contents: 'export const apiMutate=(...a)=>globalThis.__shareApi(...a);' }));
      b.onLoad({ filter: /telegram\.js$/, namespace: 'stub' }, () => ({ contents: 'export const haptic=()=>{};' }));
      b.onLoad({ filter: /icons\.jsx$/, namespace: 'stub' }, () => ({ loader: 'js', contents: `
        import React from 'react';
        const I=()=>React.createElement('i');
        export const IconCheck=I, IconChevron=I, IconUsers=I;
      ` }));
      b.onLoad({ filter: /ui\.jsx$/, namespace: 'stub' }, () => ({ loader: 'js', contents: `
        import React from 'react';
        export const Empty=({title,text})=>React.createElement('div',null,title,text);
        export const Loading=()=>React.createElement('div',null,'загрузка');
        export const Note=({children})=>React.createElement('div',null,children);
        export const Sheet=({title,children})=>React.createElement('section',null,React.createElement('h2',null,title),children);
      ` }));
    },
  }],
});

const mod = { exports: {} };
vm.runInThisContext('(function(require,module,exports){' + output.outputFiles[0].text + '\n})')(
  createRequire(import.meta.url), mod, mod.exports,
);
const LibraryShare = mod.exports.default;

const text = (node) => typeof node === 'string' || typeof node === 'number'
  ? String(node)
  : (node?.children || []).map(text).join('');

test('FT-830: выбирает только отмеченных тренеров и сохраняет адресный доступ', async () => {
  let view;
  await act(async () => { view = renderer.create(React.createElement(LibraryShare, { kind: 'template', id: 7 })); });
  const open = view.root.findAllByType('button').find((b) => text(b) === 'Выбранным тренерам');
  await act(async () => { await open.props.onClick(); });

  const checks = view.root.findAllByType('input');
  assert.equal(checks.length, 3);
  assert.equal(checks[0].props.checked, true);
  assert.equal(checks[1].props.checked, false);

  await act(async () => { checks[1].props.onChange(); });
  await act(async () => {
    const save = view.root.findAllByType('button').find((b) => text(b) === 'Сохранить доступ');
    await save.props.onClick();
  });

  assert.deepEqual(calls[0], ['library.share.get', { kind: 'template', ids: [7] }]);
  assert.deepEqual(calls[1][0], 'library.share.save');
  assert.deepEqual(calls[1][1].trainerIds.sort(), [2, 3]);
  assert.deepEqual(calls[1][1].keepTrainerIds, []);
});

test('FT-830: массовый лист показывает частичный доступ отдельно от полного', async () => {
  let view;
  await act(async () => { view = renderer.create(React.createElement(LibraryShare, { kind: 'template', ids: [7, 8], variant: 'bulk' })); });
  const open = view.root.findAllByType('button').find((b) => text(b) === 'Доступ');
  await act(async () => { await open.props.onClick(); });
  assert.match(text(view.root), /АндрейУ части записей: 1 из 2/);
  assert.match(text(view.root), /Доступ применится одинаково ко всем 2 выбранным записям/);
  await act(async () => {
    const save = view.root.findAllByType('button').find((b) => text(b) === 'Сохранить доступ');
    await save.props.onClick();
  });
  assert.deepEqual(calls.at(-1)[1].keepTrainerIds, [3], 'частичный доступ остаётся до явного переключения');
});
