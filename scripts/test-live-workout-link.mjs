import { test } from 'node:test';
import assert from 'node:assert/strict';
import { liveWorkoutLink } from '../src/live-workout-link.js';
import { localLink } from '../src/open-in-app.js';

test('FT-825: ссылка плашки открывает своё занятие и текущее упражнение', () => {
  const href = localLink('fittrack://workout?liveWorkout=session&exercise=ex-2&who=Анна&clientRow=999', 'capacitor://localhost/');
  const value = liveWorkoutLink(href, { owner: { sessionId: 'session', clientRow: 3 } }, 'trainer');
  assert.deepEqual(value, { clientRow: 3, launch: { sessionId: 'session', focusExercise: 'ex-2', focusWho: 'Анна' } });
  assert.equal(liveWorkoutLink(href, { sessionId: 'other', clientRow: 3 }, 'trainer'), null);
  assert.equal(liveWorkoutLink(href, null, 'trainer'), null);
  assert.equal(liveWorkoutLink(href, { sessionId: 'session' }, 'candidate'), null);
  assert.equal(liveWorkoutLink(href, { sessionId: 'session' }, 'trainer'), null);
  assert.equal(liveWorkoutLink(href, { sessionId: 'session', clientRow: 999 }, 'client').clientRow, undefined);
});
