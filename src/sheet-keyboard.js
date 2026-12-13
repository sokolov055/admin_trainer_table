import { useEffect } from 'react';

// Остаточное перекрытие: adjustResize уже уменьшил layout — второй подъём не нужен.
export function sheetViewport(layoutHeight, viewport) {
  if (!viewport || viewport.scale !== 1) return { inset: 0, height: layoutHeight };
  const inset = Math.max(0, layoutHeight - viewport.height - viewport.offsetTop);
  return inset > 120
    ? { inset: Math.round(inset), height: Math.round(viewport.height) }
    : { inset: 0, height: layoutHeight };
}

export function useSheetKeyboard(ref) {
  useEffect(() => {
    const sheet = ref.current;
    const vv = window.visualViewport;
    if (!sheet || !vv) return undefined;
    let frame = 0;
    let expandedHeight = vv.height;
    let keyboardOpen = false;
    const nav = window.navigator;
    const ios = /iPhone|iPad|iPod/i.test(nav?.userAgent || '') || (/Macintosh/i.test(nav?.userAgent || '') && nav?.maxTouchPoints > 1);
    const reveal = () => {
      if (!keyboardOpen) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const field = document.activeElement;
        if (sheet.contains(field) && field.matches('input, textarea, select, [contenteditable="true"]')) {
          // scrollIntoView прокручивает и внешний WKWebView: iOS может поднять
          // весь лист под статусную строку, хотя body overflow заблокирован.
          // Внутри листа прокручивается только его собственное тело.
          const body = field.closest('.sheet__body');
          if (!body) return;
          const fieldRect = field.getBoundingClientRect();
          const bodyRect = body.getBoundingClientRect();
          const gap = 8;
          if (fieldRect.top < bodyRect.top + gap) body.scrollTop += fieldRect.top - bodyRect.top - gap;
          else if (fieldRect.bottom > bodyRect.bottom - gap) body.scrollTop += fieldRect.bottom - bodyRect.bottom + gap;
        }
      });
    };
    const place = () => {
      const { inset, height } = sheetViewport(document.documentElement.clientHeight || window.innerHeight, vv);
      expandedHeight = Math.max(expandedHeight, vv.height);
      keyboardOpen = vv.scale === 1 && (inset > 0 || expandedHeight - vv.height > 120);
      // iOS может показывать полосу перехода между полями поверх visualViewport.
      // Пока она не удалена нативно, оставляем для неё защитную зону касания.
      const clearance = ios && keyboardOpen ? 44 : 0;
      sheet.toggleAttribute('data-keyboard-open', keyboardOpen);
      sheet.style.setProperty('--kb', (inset + clearance) + 'px');
      sheet.style.setProperty('--sheet-visible-height', Math.max(0, height - clearance) + 'px');
      reveal();
    };
    place();
    vv.addEventListener('resize', place);
    vv.addEventListener('scroll', place);
    sheet.addEventListener('focusin', reveal);
    return () => {
      vv.removeEventListener('resize', place);
      vv.removeEventListener('scroll', place);
      sheet.removeEventListener('focusin', reveal);
      cancelAnimationFrame(frame);
      sheet.removeAttribute('data-keyboard-open');
      sheet.style.removeProperty('--kb');
      sheet.style.removeProperty('--sheet-visible-height');
    };
  }, [ref]);
}
