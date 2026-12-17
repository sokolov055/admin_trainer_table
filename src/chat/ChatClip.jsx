import React, { useEffect, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { mediaRequest } from './chat-media.js';
import { Wave, Ring, Glyph, stamp } from './ClipGraphics.jsx';

export function ChatClip({ file, base, localFile }) {
  const round = file.kind === 'round',
    ref = useRef(null);
  const [opened, open] = useState(false),
    [playing, play] = useState(false),
    [speed, rate] = useState(1),
    [at, time] = useState(0),
    [duration, dur] = useState(0),
    [src, url] = useState('');
  const [visible, show] = useState(false),
    [error, fail] = useState(''),
    [attempt, retry] = useState(0);
  useEffect(() => {
    const observer = new IntersectionObserver(([e]) => show(e.isIntersecting));
    observer.observe(ref.current.parentElement);
    return () => observer.disconnect();
  }, []);
  // Не держим в памяти всю историю переписки. Открытый плеер продолжает работать при прокрутке.
  const load = visible || opened;
  useEffect(() => {
    if (!load) return;
    const request = new AbortController();
    let object;
    fail('');
    const source = localFile ? Promise.resolve(localFile) : mediaRequest('GET', file.id, base, { signal: request.signal });
    source
      .then((blob) => {
        if (!request.signal.aborted) {
          object = URL.createObjectURL(blob);
          url(object);
        }
      })
      .catch((e) => {
        if (!request.signal.aborted) fail(e.message);
      });
    return () => {
      request.abort();
      if (object) URL.revokeObjectURL(object);
      url('');
    };
  }, [load, attempt, file.id, base, localFile]);
  function stop() {
    const v = ref.current;
    v.pause();
    v.muted = true;
    v.currentTime = 0;
    v.playbackRate = 1;
    open(false);
    play(false);
    time(0);
    rate(1);
  }
  useEffect(() => {
    const v = ref.current;
    if (!opened) {
      if (round && src) v.play().catch(() => {});
      return;
    }
    const hide = () => {
      if (document.hidden) v.pause();
    };
    const timer = setTimeout(
      () =>
        v
          .closest('.chat-row')
          ?.scrollIntoView({
            block: 'nearest',
            behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth',
          }),
      230,
    );
    window.addEventListener('chat:stop-playback', stop);
    document.addEventListener('visibilitychange', hide);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('chat:stop-playback', stop);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [opened, src, round]);
  function toggle() {
    const v = ref.current;
    if (!opened) {
      window.dispatchEvent(new Event('chat:stop-playback'));
      open(true);
      if (round) v.currentTime = 0;
    }
    v.muted = false;
    v.loop = false;
    v.playbackRate = speed;
    if (playing) v.pause();
    else
      v.play()
        .then(() => play(!v.paused && !v.muted))
        .catch((e) => {
          if (e.name !== 'AbortError') fail('Не удалось воспроизвести запись.');
        });
  }
  const metadata = (e) => {
    const n = e.currentTarget.duration;
    if (Number.isFinite(n) && n > 0) dur(n);
  };
  const attrs = {
    ref,
    src: src || undefined,
    onTimeUpdate: (e) => {
      if (opened) time(e.currentTarget.currentTime);
    },
    onDurationChange: metadata,
    onLoadedMetadata: metadata,
    onPause: () => play(false),
    onPlaying: (e) => {
      if (!e.currentTarget.muted) play(true);
    },
    onEnded: stop,
    onError: () => {
      if (src) fail('Формат записи не поддерживается.');
    },
  };
  const slot = opened && ref.current?.closest('.chat')?.querySelector('.chat-player');
  return (
    <>
      {slot &&
        createPortal(
          <div
            className="vTop"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            <button aria-label={playing ? 'Пауза' : 'Продолжить'} onClick={toggle}>
              <Glyph name={playing ? 'pause' : 'play'} />
            </button>
            <span>{round ? 'Видеосообщение' : 'Голосовое сообщение'}</span>
            <a href={src} download={file.name} aria-label="Сохранить файл">
              <svg
                viewBox="0 0 24 24"
                width="21"
                height="21"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              >
                <path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" />
              </svg>
            </a>
            <button
              aria-label="Скорость"
              onClick={() => {
                let n = speed === 1 ? 1.5 : speed === 1.5 ? 2 : 1;
                rate(n);
                ref.current.playbackRate = n;
              }}
            >
              {speed}×
            </button>
            <button aria-label="Закрыть плеер" onClick={stop}>
              <Glyph name="close" />
            </button>
          </div>,
          slot,
        )}
      {round ? (
        <div className={'vRound ' + (opened ? 'big' : '')}>
          <button disabled={!src || !!error} onClick={toggle} aria-label="Кружок">
            <video {...attrs} muted={!opened} loop={!opened} playsInline />
            {opened ? (
              <>
                <Ring fraction={at / (duration || 1)} />
                {!playing && (
                  <em>
                    <Glyph name="play" />
                  </em>
                )}
              </>
            ) : (
              <small>
                <Glyph name="mute" />
              </small>
            )}
          </button>
          <span>{duration ? stamp(Math.max(0, Math.ceil(duration - at))) : '–:–'}</span>
        </div>
      ) : (
        <div className="vVoice">
          <audio {...attrs} />
          <button disabled={!src || !!error} onClick={toggle} aria-label="Голосовое сообщение">
            <Glyph name={playing ? 'pause' : 'play'} />
          </button>
          <div>
            <Wave progress={at / (duration || 1)} />
            <small>{opened || duration ? stamp(opened ? at : Math.ceil(duration)) : '–:–'}</small>
            <input
              type="range"
              disabled={!duration}
              onPointerDown={(e) => e.stopPropagation()}
              min="0"
              max="100"
              aria-label="Перемотка"
              value={(at * 100) / (duration || 1)}
              onChange={(e) => {
                let n = (+e.target.value * duration) / 100;
                if (src) ref.current.currentTime = n;
                time(n);
              }}
            />
          </div>
        </div>
      )}
      {error && (
        <div className="clip-error" role="alert">
          {error}{' '}
          {src && (
            <a href={src} download={file.name}>
              Сохранить
            </a>
          )}{' '}
          <button
            onClick={() => {
              stop();
              retry((n) => n + 1);
            }}
          >
            Повторить
          </button>
        </div>
      )}
    </>
  );
}
