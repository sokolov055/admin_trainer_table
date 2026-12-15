/** Ссылка плашки использует владельца текущей Live Activity из нативного
 * хранилища. Номер клиента из URL не принимается. API повторно проверяет доступ.
 */
export function liveWorkoutLink(href, owner, role) {
  const url = new URL(href);
  owner = owner?.owner || owner;
  const id = url.searchParams.get('liveWorkout');
  if (!id || id.length > 128 || !owner || owner.sessionId !== id || !['client', 'trainer'].includes(role)) return null;
  const row = Number(owner.clientRow);
  if (role === 'trainer' && (!Number.isInteger(row) || row < 2)) return null;
  return {
    clientRow: role === 'trainer' ? row : undefined,
    launch: { sessionId: id, focusExercise: (url.searchParams.get('exercise') || '').slice(0, 128), focusWho: (url.searchParams.get('who') || '').slice(0, 100) },
  };
}
