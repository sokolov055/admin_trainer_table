import React from 'react';

/**
 * Политика конфиденциальности и поддержка — ссылками в «Настройках».
 *
 * App Store требует, чтобы она открывалась не только со страницы в
 * магазине, но и изнутри приложения (5.1.1(i)). Адрес — абсолютный: у
 * приложения для iPhone экраны вшиты, и относительная ссылка вела бы в
 * никуда; внешняя ссылка открывается в браузере телефона.
 */
export const PRIVACY_URL = 'https://app.fitness100.ru/privacy.html';
/** Согласие на обработку ПДн и пользовательское соглашение — отдельные тексты (156-ФЗ) */
export const CONSENT_URL = 'https://app.fitness100.ru/consent.html';
export const TERMS_URL = 'https://app.fitness100.ru/terms.html';
/** Отдельное согласие на данные о здоровье: сон, пульс, вес (FT-708) */
export const HEALTH_CONSENT_URL = 'https://app.fitness100.ru/health-consent.html';
export const TRAINER_SELF_CONSENT_URL = 'https://app.fitness100.ru/trainer-self-consent.html';
/** Отдельное согласие на распознавание еды по фото — Yandex AI Studio (FT-752) */
export const FOOD_PHOTO_CONSENT_URL = 'https://app.fitness100.ru/food-photo-consent.html';
/** Поддержка — почта разработчика (App Store 1.5: способ связаться) */
export const SUPPORT_URL = 'https://app.fitness100.ru/support.html';

export default function PrivacyLink() {
  return (
    <p className="privacy-link">
      <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">Политика конфиденциальности</a>
      {' · '}
      <a href={CONSENT_URL} target="_blank" rel="noopener noreferrer">Согласие</a>
      {' · '}
      <a href={TERMS_URL} target="_blank" rel="noopener noreferrer">Соглашение</a>
      {' · '}
      <a href={SUPPORT_URL} target="_blank" rel="noopener noreferrer">Поддержка</a>
    </p>
  );
}

export const FOOD_DESCRIPTION_CONSENT_URL = 'https://app.fitness100.ru/food-description-consent.html';
