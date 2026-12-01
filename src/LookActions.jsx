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
        className={'look-actions__switch' + (toDark ? '' : ' look-actions__switch--dark') + (forced ? ' look-actions__switch--forced' : '')}
        aria-label={forced ? `Тема задана оформлением: ${forced === 'dark' ? 'тёмная' : 'светлая'}` : (toDark ? 'Включить тёмную тему' : 'Включить светлую тему')}
        aria-pressed={!toDark}
        title={forced ? `Тема «${forced === 'dark' ? 'тёмная' : 'светлая'}» задана выбранным оформлением` : (toDark ? 'Тёмная тема' : 'Светлая тема')}
        disabled={!!forced}
        onClick={toggle}
      >
        <span className="look-actions__switch-thumb" aria-hidden="true" />
        <span className="look-actions__switch-icon look-actions__switch-icon--sun" aria-hidden="true"><IconSunrise size={18} /></span>
        <span className="look-actions__switch-icon look-actions__switch-icon--moon" aria-hidden="true"><IconMoon size={18} /></span>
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
