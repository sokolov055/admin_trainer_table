import React, { useState } from 'react';
import { apiMutate } from '../api.js';
import { describeDevice } from '../session.js';
import { haptic } from '../telegram.js';
import { Note, Section } from '../ui.jsx';
import { TRAINER_SELF_CONSENT_URL } from '../PrivacyLink.jsx';

export const TRAINER_SELF_CONSENT_VERSION = '2026-12-01';

/** Отдельное согласие до первого использования «Моих тренировок». */
export default function TrainerSelfConsent({ onAccepted }) {
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      await apiMutate('trainer.self.accept', {
        accept: true,
        version: TRAINER_SELF_CONSENT_VERSION,
        device: describeDevice(),
      });
      haptic('success');
      onAccepted();
    } catch (problem) {
      setError(problem?.message || 'Не получилось сохранить согласие. Попробуйте ещё раз.');
      setBusy(false);
    }
  };

  return (
    <Section title="Ваши собственные тренировки" note="Отдельный раздел для вас — не карточка клиента">
      <div className="panel panel--pad trainer-self-consent">
        <p>Здесь можно вести свою программу, занятия, прогресс, питание, шаги и тренировки с часов так же, как в карточке клиента.</p>
        <p className="muted">Эти данные увидите только вы. Ваша карточка не попадёт в клиентов, деньги, расписание или сводку.</p>
        <label className="consent__line">
          <input
            type="checkbox"
            checked={accepted}
            disabled={busy}
            onChange={(event) => setAccepted(event.target.checked)}
          />
          <span>
            Даю <a href={TRAINER_SELF_CONSENT_URL} target="_blank" rel="noopener noreferrer">отдельное согласие на обработку моих данных в «Моих тренировках»</a>
          </span>
        </label>
        {error && <Note tone="critical">{error}</Note>}
        <button
          type="button"
          className="button button--primary button--block"
          disabled={!accepted || busy}
          onClick={submit}
        >
          {busy ? 'Сохраняем…' : 'Продолжить'}
        </button>
      </div>
    </Section>
  );
}
