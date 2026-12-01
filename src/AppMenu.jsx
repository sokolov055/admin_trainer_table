import React from 'react';
import { Drawer } from './ui.jsx';
import { IconClose } from './icons.jsx';
import { haptic } from './telegram.js';

function initials(name) {
  return String(name || '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('') || 'FT';
}

export default function AppMenu({ open, onClose, profile, groups, active, onSelect, version }) {
  const close = () => { onClose(); haptic(); };
  const shown = (groups || []).filter((group) => group.items && group.items.length);

  return (
    <Drawer open={open} onClose={onClose} label="Меню">
      <div className="app-menu__head">
        <span className="app-menu__title">Меню</span>
        <button type="button" className="icon-button" onClick={close} aria-label="Закрыть меню">
          <IconClose size={20} />
        </button>
      </div>

      {profile && (
        <button
          type="button"
          className="app-menu__profile"
          aria-label={profile.label || 'Открыть профиль'}
          onClick={() => onSelect(profile.id)}
        >
          <span className="app-menu__avatar" aria-hidden="true">{initials(profile.name)}</span>
          <span className="app-menu__profile-copy">
            <span className="app-menu__profile-name">{profile.name}</span>
            <span className="app-menu__profile-note">{profile.note}</span>
          </span>
          <span className="app-menu__profile-arrow" aria-hidden="true">›</span>
        </button>
      )}

      <div className="app-menu__groups">
        {shown.map((group) => (
          <section className="app-menu__group" key={group.title || 'main'} aria-label={group.title || 'Разделы'}>
            {group.title && <h2 className="app-menu__group-title">{group.title}</h2>}
            <div className="app-menu__grid">
              {group.items.map((item) => {
                const Icon = item.Icon;
                const selected = item.id === active;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={'app-menu__tile' + (selected ? ' app-menu__tile--active' : '')}
                    style={{ '--menu-tile': item.tone || 'var(--accent-fill)' }}
                    aria-label={item.note ? `${item.label} ${item.note}` : item.label}
                    onClick={() => item.action ? (close(), item.action()) : onSelect(item.id)}
                    aria-current={selected ? 'page' : undefined}
                  >
                    <span className="app-menu__tile-icon" aria-hidden="true"><Icon size={24} /></span>
                    <span className="app-menu__tile-label">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
      <p className="menu__version">{version}</p>
    </Drawer>
  );
}
