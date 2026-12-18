import React, { useState, useEffect, useRef } from 'react';
import { Glyph, Ring, Wave, stamp } from './ClipGraphics.jsx';
export function Studio({ kind, locked, phase, video, current, done }) {
  const round = kind === 'round',
    [pause, setPaused] = useState(false),
    [elapsed, setElapsed] = useState(0),
    [back, setBack] = useState(false),
    [flash, setFlash] = useState(false),
    [blur, setPortrait] = useState(false),
    [busy, setBusy] = useState(false),
    [note, setNote] = useState('');
  const ready = phase === 'recording',
    live = useRef(true);
  useEffect(() => {
    live.current = true;
    window.dispatchEvent(new Event('chat:stop-playback'));
    return () => {
      live.current = false;
    };
  }, []);
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(''), 2200);
    return () => clearTimeout(t);
  }, [note]);
  useEffect(() => {
    if (pause || !ready) return;
    const session = current.current;
    if (!session) return;
    let t = setInterval(() => setElapsed(((session.pauseAt || Date.now()) - session.started) / 1000), 42);
    return () => clearInterval(t);
  }, [pause, ready]);

  useEffect(() => {
    if (round || !ready || pause || !current.current?.stream || !window.AudioContext) return;
    let ctx, frame;
    try {
      ctx = new AudioContext();
      const an = ctx.createAnalyser();
      ctx.createMediaStreamSource(current.current.stream).connect(an);
      an.fftSize = 128;
      const data = new Uint8Array(64),
        bars = document.querySelectorAll('.vMeter i');
      function run() {
        an.getByteFrequencyData(data);
        bars.forEach((bar, i) => {
          bar.style.animation = 'none';
          bar.style.height = 4 + data[i] / 9 + 'px';
        });
        frame = requestAnimationFrame(run);
      }
      run();
    } catch {}
    return () => {
      cancelAnimationFrame(frame);
      ctx?.close();
    };
  }, [round, phase, pause]);
  useEffect(() => {
    if (ready && video.current && current.current) video.current.srcObject = current.current.stream;
  }, [ready]);
  function toggle() {
    const s = current.current,
      r = s?.recorder;
    if (!r || r.state === 'inactive') return;
    if (pause) {
      s.started += Date.now() - s.pauseAt;
      s.pauseAt = null;
      r.resume();
    } else {
      s.pauseAt = Date.now();
      setElapsed((s.pauseAt - s.started) / 1000);
      r.pause();
    }
    if (video.current) {
      if (pause) video.current.play().catch(() => {});
      else video.current.pause();
    }
    setPaused(!pause);
  }
  async function flip() {
    if (busy) return;
    setBusy(true);
    try {
      const s = current.current;
      if (!s?.switchCam) throw Error();
      await s.switchCam(back ? 'user' : 'environment');
      if (live.current) {
        s.manual = false;
        s.center = [240, 230, 110, 158];
        setBack(!back);
      }
    } catch {
      setNote('Вторая камера недоступна');
    } finally {
      if (live.current) setBusy(false);
    }
  }

  const control = (name, label, click, active = false, cl = '') => (
    <button
      type="button"
      className={cl}
      title={label}
      aria-label={label}
      aria-pressed={active}
      onClick={click}
      disabled={(busy && name !== 'trash') || (!ready && name !== 'trash')}
    >
      <Glyph key={name} name={name} />
    </button>
  );
  return (
    <div
      className={
        'chat-studio ' + (round ? 'camera' : 'voice') + (flash ? ' lit' : '') + (pause ? ' paused' : '')
      }
    >
      {round && (
        <div className="record-stage">
          <div
            className="record-lens"
            onClick={(e) => {
              if (!blur || pause || !current.current) return;
              const r = e.currentTarget.getBoundingClientRect();
              current.current.manual = true;
              current.current.center = [
                (480 * (e.clientX - r.left)) / r.width,
                (480 * (e.clientY - r.top)) / r.height,
                110,
                158,
              ];
            }}
          >
            <video ref={video} muted playsInline autoPlay aria-label="Камера видеокружка" />
            <Ring fraction={elapsed / 60} />
            {pause && (
              <button type="button" className="record-resume" onClick={toggle} aria-label="Продолжить запись">
                <Glyph name="play" />
              </button>
            )}
          </div>
          {note && <output>{note}</output>}
        </div>
      )}
      <div className="record-deck">
        <div className="vTools">
          {round ? (
            <>
              {control('flip', 'Сменить камеру', flip, back)}
              {control('flash', 'Подсветка', () => setFlash(!flash), flash)}
              {control(
                'blur',
                'Портретный режим',
                () => {
                  if (!current.current?.switchCam) {
                    setNote('Эффект недоступен в этом браузере');
                    return;
                  }
                  current.current.portrait = !blur;
                  if (!blur) {
                    current.current.manual = false;
                    if (!current.current.autoFocus) setNote('Коснитесь лица для фокусировки');
                  }
                  setPortrait(!blur);
                },
                blur,
              )}
            </>
          ) : (
            <div className="vMeter">
              <Wave live={!pause} />
            </div>
          )}
          {locked ? (
            control(pause ? 'play' : 'pause', pause ? 'Продолжить' : 'Пауза записи', toggle, pause, 'vHold')
          ) : (
            <span className="record-lock">
              <Glyph name="lock" />
            </span>
          )}
        </div>
        <div className="vBase">
          {control('trash', 'Отменить запись', () => done(false), false, 'vCancel')}
          <div className="record-clock chat-record__status" role="status">
            <i />
            {phase === 'starting'
              ? 'Разрешение…'
              : !ready
                ? 'Сохраняем…'
                : stamp(elapsed) + ',' + String(Math.floor(elapsed * 100) % 100).padStart(2, '0')}
          </div>
          {locked ? (
            control('send', 'Отправить запись', () => done(true), false, 'vAction')
          ) : (
            <span className="vAction">
              <Glyph name={round ? 'round' : 'mic'} />
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
