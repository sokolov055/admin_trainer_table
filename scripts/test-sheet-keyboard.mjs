import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { sheetViewport, useSheetKeyboard } from '../src/sheet-keyboard.js';
test('перекрытие, панорамирование, adjustResize, панель браузера и масштаб', () => {
  for (const [layout,height,offsetTop,scale,inset,visible] of [[844,544,0,1,300,544],[844,500,44,1,300,500],[544,544,0,1,0,544],[844,790,0,1,0,844],[844,422,0,2,0,844]]) assert.deepEqual(sheetViewport(layout,{height,offsetTop,scale}),{inset,height:visible});
});
test('хук обновляет лист, раскрывает поле и снимает слушателей', () => {
  const vv = new EventTarget(); Object.assign(vv,{height:544,offsetTop:0,scale:1});
  const sheet = new EventTarget(), styles = new Map(), attrs = new Set(); sheet.toggleAttribute=(k,v)=>v?attrs.add(k):attrs.delete(k);sheet.removeAttribute=k=>attrs.delete(k); sheet.style={setProperty:(k,v)=>styles.set(k,v),removeProperty:k=>styles.delete(k)};
  let revealed=0, frame;
  const body={scrollTop:0,getBoundingClientRect:()=>({top:100,bottom:500})};
  const field={matches:()=>true,closest:()=>body,getBoundingClientRect:()=>({top:560-body.scrollTop,bottom:600-body.scrollTop}),scrollIntoView:()=>revealed++};
  sheet.contains=x=>x===field;
  globalThis.window={visualViewport:vv}; globalThis.document={documentElement:{clientHeight:844},activeElement:field};
  globalThis.requestAnimationFrame=fn=>{frame=fn;return 1;}; globalThis.cancelAnimationFrame=()=>{};
  const ref={current:sheet}; function Probe(){useSheetKeyboard(ref);return null;}
  let view; act(()=>{view=renderer.create(React.createElement(Probe));}); frame();
  assert.equal(styles.get('--kb'),'300px');assert.equal(body.scrollTop,108,'прокручиваем только тело листа');assert.equal(revealed,0,'не просим WebView прокрутить внешний экран');assert.ok(attrs.has('data-keyboard-open'));
  body.scrollTop=500; vv.dispatchEvent(new Event('scroll')); frame();
  assert.equal(body.scrollTop,452,'поле можно вернуть вниз из-под верхнего края листа');

  vv.offsetTop=30;vv.dispatchEvent(new Event('scroll'));assert.equal(styles.get('--kb'),'270px');
  frame=null;vv.height=844;vv.offsetTop=0;vv.dispatchEvent(new Event('resize'));assert.equal(styles.get('--kb'),'0px');
  sheet.dispatchEvent(new Event('focusin'));assert.equal(frame,null,'без клавиатуры не прокручиваем страницу под листом');
  act(()=>view.unmount());assert.equal(styles.size,0);assert.equal(attrs.size,0);vv.dispatchEvent(new Event('resize'));assert.equal(styles.size,0);
});

test('iOS: запас под полосу клавиатуры снимается после закрытия и при масштабе',()=>{
  const vv=new EventTarget();Object.assign(vv,{height:544,offsetTop:0,scale:1});
  const styles=new Map(),attrs=new Set();const sheet=new EventTarget();sheet.style={setProperty:(k,v)=>styles.set(k,v),removeProperty:k=>styles.delete(k)};sheet.toggleAttribute=(k,v)=>v?attrs.add(k):attrs.delete(k);sheet.removeAttribute=k=>attrs.delete(k);sheet.contains=()=>false;
  globalThis.window={visualViewport:vv,navigator:{userAgent:'iPhone',maxTouchPoints:1}};globalThis.document={documentElement:{clientHeight:844},activeElement:null};globalThis.requestAnimationFrame=()=>1;globalThis.cancelAnimationFrame=()=>{};
  const ref={current:sheet};function Probe(){useSheetKeyboard(ref);return null;}let view;act(()=>{view=renderer.create(React.createElement(Probe));});
  assert.equal(styles.get('--kb'),'344px');assert.equal(styles.get('--sheet-visible-height'),'500px');
  vv.scale=2;vv.dispatchEvent(new Event('resize'));assert.equal(styles.get('--kb'),'0px');assert.equal(attrs.has('data-keyboard-open'),false);
  vv.scale=1;vv.height=844;vv.dispatchEvent(new Event('resize'));assert.equal(styles.get('--kb'),'0px');assert.equal(styles.get('--sheet-visible-height'),'844px');act(()=>view.unmount());
});
