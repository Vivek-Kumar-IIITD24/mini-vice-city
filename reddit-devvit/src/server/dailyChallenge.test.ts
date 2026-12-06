import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildDailyChallengePreview,
  formatMedalTime,
  getUtcDayIndex,
  getUtcDayKey,
} from '../shared/dailyChallenge.ts';

void describe('dailyChallenge shared helpers', async () => {
  await it('formats UTC day keys consistently across timezones', () => {
    const sampleDate = new Date('2026-07-04T23:45:10.000Z');
    assert.equal(getUtcDayKey(sampleDate), '2026-07-04');
    assert.ok(getUtcDayIndex('2026-07-04') > 20000);
  });

  await it('produces deterministic daily previews for the same UTC date', () => {
    const morning = new Date('2026-08-15T06:00:00.000Z');
    const evening = new Date('2026-08-15T22:30:00.000Z');

    const a = buildDailyChallengePreview(morning);
    const b = buildDailyChallengePreview(evening);

    assert.equal(a.dayKey, '2026-08-15');
    assert.equal(a.dayKey, b.dayKey);
    assert.equal(a.seed, b.seed);
    assert.equal(a.routeLabel, b.routeLabel);
    assert.equal(a.districtTheme, b.districtTheme);
    assert.deepEqual(a.medals, b.medals);
    assert.equal(a.isPlaceholder, true);
  });

  await it('maintains strictly ordered Gold < Silver < Bronze medal targets and clean branding', () => {
    for (let day = 1; day <= 7; day += 1) {
      const date = new Date(Date.UTC(2026, 8, day, 12, 0, 0));
      const challenge = buildDailyChallengePreview(date);

      assert.ok(challenge.medals.goldSec < challenge.medals.silverSec);
      assert.ok(challenge.medals.silverSec < challenge.medals.bronzeSec);
      assert.equal(challenge.maxDailyAttempts, 3);
      assert.equal(challenge.vehicle.name, 'Veloce GT');

      const serialized = JSON.stringify(challenge).toLowerCase();
      assert.equal(serialized.includes('vice city'), false);
      assert.equal(serialized.includes('rockstar'), false);
      assert.equal(serialized.includes('gta'), false);
    }
  });

  await it('formats medal times as M:SS.0', () => {
    assert.equal(formatMedalTime(52), '0:52.0');
    assert.equal(formatMedalTime(68), '1:08.0');
    assert.equal(formatMedalTime(125), '2:05.0');
  });
});
