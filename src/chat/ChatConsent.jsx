import React, { useState } from 'react';
import { useChatInbox } from './chat-context.js';

export default function ChatConsent({ purpose, trainer, close, showVisibility, settings = false }) {
  const { consent, choose } = useChatInbox();
  const [checked, check] = useState(false);
  const [busy, saving] = useState(false);
  const [error, fail] = useState('');
  const [page, go] = useState(settings ? 'settings' : 'start');
  const peers = purpose === 'peers';
  const title = peers ? 'Переписка с коллегами' : trainer ? 'Чаты с клиентами' : 'Чат с тренером';
  const save = async (scope, on) => {
    if (busy || (on && !checked)) return;
    saving(true);
    fail('');
    try {
      if (scope === 'peers' && on) showVisibility?.();
      await choose(scope, on);
      check(false);
      if (scope === 'peers' && on) go('visibility');
      else if (scope !== 'direct' || !on) close();
    } catch (e) {
      fail(e.message || 'Не удалось сохранить выбор. Проверьте связь и повторите.');
    } finally { saving(false); }
  };
  const action = (label, fn, style = 'ghost', disabled = false) =>
    <button type="button" className={'button button--' + style} disabled={busy || disabled} onClick={fn}>{label}</button>;
  const box = text => <label><input type="checkbox" checked={checked} disabled={busy} onChange={e => check(e.target.checked)}/>{text}</label>;
  return <div className="chat-consent">
    {consent.test && <small>Тестовый режим · Используйте вымышленные данные</small>}
    {page === 'start' && <>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3"/></svg>
      <h2>{title}</h2>
      <p>{peers ? 'Видимость имени в каталоге настраивается отдельно.' : 'Тренировки доступны и без переписки.'}</p>
      <strong>Кто увидит сообщения</strong>
      <p>Вы и собеседник. При жалобе владелец увидит спорное сообщение и сможет открыть вложение. Просмотры регистрируются.</p>
      <strong>Как хранится история</strong>
      <p>На сервере в России в зашифрованном виде. {peers
        ? (consent.peerDays ? 'Очистка через ' + consent.peerDays + ' сут. после отключения одного из тренеров.' : 'Автоматическая очистка пока не включена.')
        : 'Очистка через год после ручного архивирования, отключения клиента или смены тренера.'} Возобновление отменяет отсчёт. Открытая жалоба откладывает очистку. Копии удаляются отдельно.</p>
      <details><summary>Согласие на обработку данных</summary>
        <p>Разрешаю Константину Соколову, оператору Fit Track, собирать, записывать, хранить и использовать мои сообщения, вложения, идентификаторы и время обмена, передавать сообщения выбранному собеседнику, блокировать и удалять данные для доставки и ведения истории. Хранение и резервные копии обеспечивает АО «СЕЛЕКТЕЛ» в России.</p>
        <p>Отзыв через настройки переписки или sokolov055@icloud.com остановит доступ к чату. Удаление истории рассматривается отдельно.</p>
      </details>
      <details><summary>Правила общения</summary><p>Не отправляйте угрозы, спам и чужие личные данные. Удерживайте сообщение для жалобы. Ограничить входящие можно в меню диалога.</p></details>
      <p>Не отправляйте сведения о здоровье, в том числе в голосовых сообщениях, фото и видео.</p>
      {box('Согласен на обработку данных для переписки ' + (peers ? 'с коллегами' : trainer ? 'с клиентами' : 'с тренером'))}
      {action('Продолжить', () => save(purpose, true), 'primary', !checked)}
      {action('Пока без чата', close)}
    </>}
    {page === 'settings' && <>
      <h2>{title}</h2><p>Согласие действует только для выбранного вида переписки.</p>
      {peers && action('Имя в каталоге', () => go('visibility'))}
      {action('Отозвать согласие', () => go('withdraw'), 'critical')}
      {action('Назад', close)}
    </>}
    {page === 'visibility' && <>
      <h2>Имя в каталоге</h2>
      <strong>{consent.displayName}</strong>
      <p>Другие действующие тренеры смогут найти вас и написать первыми. Телефон и почта из профиля не показываются. Собеседники в ваших диалогах увидят имя даже при скрытом профиле.</p>
      {consent.directory ? action('Скрыть меня из каталога', () => save('directory',false),'critical') : <>
        {box('Разрешаю показывать моё имя в каталоге тренеров Fit Track')}
        {action('Показать меня', () => save('directory', true), 'primary', !checked)}
      </>}
      {action(settings ? 'Назад' : 'Оставить скрытым', close)}
    </>}
    {page === 'withdraw' && <>
      <h2>Отключить переписку?</h2>
      <p>История и отправка станут недоступны. Уведомления прекратятся. {peers && 'Имя исчезнет из каталога. '}История не удалится сразу. По вопросам выгрузки и удаления пишите на sokolov055@icloud.com.</p>
      {action('Отозвать согласие', () => save(purpose,false),'critical')}
      {action('Отмена', () => go('settings'))}
    </>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
