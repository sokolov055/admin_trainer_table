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
    const reveal = () => {
      if (!keyboardOpen) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const field = document.activeElement;
        if (sheet.contains(field) && field.matches('input, textarea, select, [contenteditable="true"]')) {
          field.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
        }
      });
    };
    const place = () => {
      const { inset, height } = sheetViewport(document.documentElement.clientHeight || window.innerHeight, vv);
      expandedHeight = Math.max(expandedHeight, vv.height);
      keyboardOpen = inset > 0 || expandedHeight - vv.height > 120;
      sheet.style.setProperty('--kb', inset + 'px');
      sheet.style.setProperty('--sheet-visible-height', height + 'px');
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
      sheet.style.removeProperty('--kb');
      sheet.style.removeProperty('--sheet-visible-height');
    };
  }, [ref]);
}
