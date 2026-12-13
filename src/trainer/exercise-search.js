/** Один порядок и одни совпадения для смены упражнения и выбора замены. */
export const exerciseSearchKey = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[«»"'.,()]/g, ' ').replace(/\s+/g, ' ').trim();

export function findExerciseMatches(exercises, query, limit = 8) {
  const q = exerciseSearchKey(query);
  if (!q) return [];
  const words = q.split(' ');
  return exercises
    .filter((e) => { const key = exerciseSearchKey(e.name); return words.every((word) => key.includes(word)); })
    .sort((a, b) => Number(!exerciseSearchKey(a.name).startsWith(q)) - Number(!exerciseSearchKey(b.name).startsWith(q)))
    .slice(0, limit);
}
