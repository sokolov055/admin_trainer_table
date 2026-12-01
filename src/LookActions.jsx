import React, { useState } from 'react';
import { forcedScheme, withColorShift } from './palettes.js';
import { getThemeMode, haptic, setThemeMode } from './telegram.js';
import { IconPalette } from './icons.jsx';

function ThemeSun() {
  return (
    <svg className="look-actions__sun" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="4.1" />
      <path d="M12 1.7v3M12 19.3v3M1.7 12h3M19.3 12h3M4.7 4.7l2.1 2.1M17.2 17.2l2.1 2.1M19.3 4.7l-2.1 2.1M6.8 17.2l-2.1 2.1" />
    </svg>
  );
}

function ThemeMoon() {
  return (
    <svg className="look-actions__moon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M19.7 15.2A8.4 8.4 0 0 1 8.8 4.3a8.6 8.6 0 1 0 10.9 10.9Z" />
      <path d="m17.7 3.2.6 1.5 1.6.6-1.6.6-.6 1.6-.6-1.6-1.5-.6 1.5-.6Z" />
    </svg>
  );
}

function currentScheme() {
  const mode = forcedScheme() || getThemeMode();
  if (mode !== 'auto') return mode;
  if (typeof document !== 'undefined') {
    const set = document.documentElement.getAttribute('data-theme');
    if (set) return set;
  }
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

export default function LookActions({ onAppearance }) {
  const [scheme, setScheme] = useState(currentScheme);
  const forced = forcedScheme();
  const toDark = scheme !== 'dark';

  const toggle = () => {
    if (forced) return;
    const next = toDark ? 'dark' : 'light';
    haptic('light');
    withColorShift(() => setThemeMode(next));
    setScheme(next);
  };

  return (
    <div className="look-actions" aria-label="Оформление">
      <button
        type="button"
        className={'look-actions__switch' + (toDark ? '' : ' look-actions__switch--dark') + (forced ? ' look-actions__switch--forced' : '')}
        aria-label={forced ? `Тема задана оформлением: ${forced === 'dark' ? 'тёмная' : 'светлая'}` : (toDark ? 'Включить тёмную тему' : 'Включить светлую тему')}
        aria-pressed={!toDark}
        title={forced ? `Тема «${forced === 'dark' ? 'тёмная' : 'светлая'}» задана выбранным оформлением` : (toDark ? 'Тёмная тема' : 'Светлая тема')}
        disabled={!!forced}
        onClick={toggle}
      >
        <span className="look-actions__switch-thumb" aria-hidden="true" />
        <span className="look-actions__switch-icon look-actions__switch-icon--sun" aria-hidden="true"><ThemeSun /></span>
        <span className="look-actions__switch-icon look-actions__switch-icon--moon" aria-hidden="true"><ThemeMoon /></span>
      </button>
      <button
        type="button"
        className="icon-button look-actions__appearance"
        aria-label="Оформление"
        title="Цвета и темы"
        onClick={onAppearance}
      >
        <IconPalette size={20} />
      </button>
    </div>
  );
}
