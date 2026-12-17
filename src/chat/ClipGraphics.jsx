import React from 'react';
export function Wave({ progress = 0, live = false }) {
  return (
    <span className={'vWave ' + (live ? 'live' : '')}>
      {Array.from({ length: 42 }, (_, i) => (
        <i
          key={i}
          style={{
            height: 4 + Math.round(21 * Math.abs(Math.sin(i * 3.82) * Math.cos(i * 0.22))),
            opacity: live || i / 42 < progress ? 1 : 0.4,
            animationDelay: -i * 0.19 + 's',
          }}
        />
      ))}
    </span>
  );
}
export function Glyph({ name }) {
  const shapes = {
    flip: (
      <>
        <path d="M3 10a9 9 0 0 1 15.4-4.3L21 9m0-5v5h-5M21 14A9 9 0 0 1 5.6 18.3L3 15m0 5v-5h5" />
        <circle cx="12" cy="12" r="2.5" />
      </>
    ),
    flash: <path d="M13.7 2 4.5 13.5h6.8L10.2 22l9.3-11.5h-6.8L13.7 2Z" />,
    blur: (
      <>
        <path d="M3 8V5a2 2 0 0 1 2-2h3m8 0h3a2 2 0 0 1 2 2v3m0 8v3a2 2 0 0 1-2 2h-3m-8 0H5a2 2 0 0 1-2-2v-3" />
        <circle cx="12" cy="9.5" r="3" />
        <path d="M6.8 17.5c.8-4.5 9.6-4.5 10.4 0" />
      </>
    ),
    trash: (
      <path d="M3.5 6.5h17M9 6V3h6v3M6 7l.9 12c.1 1.3.8 2 2 2h6.2c1.2 0 1.9-.7 2-2L18 7M10 10.5v6.5m4-6.5v6.5" />
    ),
    play: (
      <path
        d="M7 5.25Q7 3.7 8.5 4.5l11 6.6q1.4.9 0 1.8l-11 6.6Q7 20.3 7 18.75Z"
        fill="currentColor"
        stroke="none"
      />
    ),
    pause: (
      <g fill="currentColor" stroke="none">
        <rect x="5.5" y="4" width="4.5" height="16" rx="1.8" />
        <rect x="14" y="4" width="4.5" height="16" rx="1.8" />
      </g>
    ),
    send: <path d="M12 20V4M4.5 11.5 12 4l7.5 7.5" strokeWidth="2.4" />,
    close: <path d="m6 6 12 12M6 18 18 6" />,
    mute: <path d="M3 10h3l5-4v12l-5-4H3Zm12 0 5 5m0-5-5 5" />,
    lock: (
      <>
        <rect x="5" y="10" width="14" height="11" rx="3" />
        <path d="M8 10V7a4 4 0 0 1 8 0v3" />
      </>
    ),
    round: (
      <>
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="5" />
      </>
    ),
    mic: (
      <>
        <rect x="9" y="2" width="6" height="13" rx="3" />
        <path d="M5 11a7 7 0 0 0 14 0M12 18v4" />
      </>
    ),
  };
  return (
    <svg
      viewBox="0 0 24 24"
      width="24"
      height="24"
      aria-hidden="true"
      stroke="currentColor"
      fill="none"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {shapes[name]}
    </svg>
  );
}
export function Ring({ fraction }) {
  return (
    <svg className="vRing" viewBox="0 0 100 100">
      <circle cx="50" cy="50" r="48" fill="none" stroke="#ffffff55" strokeWidth="1" />
      <circle
        cx="50"
        cy="50"
        r="48"
        fill="none"
        stroke="white"
        strokeWidth="1.35"
        pathLength="100"
        strokeLinecap="round"
        strokeDasharray={fraction * 100 + ' 100'}
      />
    </svg>
  );
}
export function stamp(n) {
  return Math.floor(n / 60) + ':' + String(Math.floor(n % 60)).padStart(2, '0');
}
