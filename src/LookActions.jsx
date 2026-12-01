import React, { useState } from 'react';
import { forcedScheme, withColorShift } from './palettes.js';
import { getThemeMode, haptic, setThemeMode } from './telegram.js';
import { IconMoon, IconPalette, IconSunrise } from './icons.jsx';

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
        className="icon-button look-actions__button"
        aria-label={forced ? `Тема задана оформлением: ${forced === 'dark' ? 'тёмная' : 'светлая'}` : (toDark ? 'Включить тёмную тему' : 'Включить светлую тему')}
        title={forced ? `Тема «${forced === 'dark' ? 'тёмная' : 'светлая'}» задана выбранным оформлением` : (toDark ? 'Тёмная тема' : 'Светлая тема')}
        disabled={!!forced}
        onClick={toggle}
      >
        {toDark ? <IconMoon size={20} /> : <IconSunrise size={20} />}
      </button>
      <button
        type="button"
        className="icon-button look-actions__button"
        aria-label="Оформление"
        title="Цвета и темы"
        onClick={onAppearance}
      >
        <IconPalette size={20} />
      </button>
    </div>
  );
}
