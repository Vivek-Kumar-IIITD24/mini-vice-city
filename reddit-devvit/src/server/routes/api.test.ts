import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ChallengeResponse, HealthResponse } from '../../shared/api.ts';
import { api } from './api.ts';

void describe('Devvit server /api routes', async () => {
  await it('GET /health returns ok status and Phase 1 metadata', async () => {
    const response = await api.request('/health');
    assert.equal(response.status, 200);

    const body = (await response.json()) as HealthResponse;
    assert.equal(body.type, 'health');
    assert.equal(body.status, 'ok');
    assert.equal(body.app, 'coastal-circuit-daily');
    assert.equal(body.phase, 'phase-1-foundation');
    assert.ok(Number.isFinite(Date.parse(body.serverTimeUtc)));
  });

  await it('GET /challenge returns real deterministic placeholder challenge payload', async () => {
    const response = await api.request('/challenge');
    assert.equal(response.status, 200);

    const body = (await response.json()) as ChallengeResponse;
    assert.equal(body.type, 'challenge');
    assert.match(body.dayKey, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(body.isPlaceholder, true);
    assert.equal(body.vehicle.name, 'Veloce GT');
    assert.ok(body.medals.goldSec < body.medals.silverSec);
    assert.ok(body.medals.silverSec < body.medals.bronzeSec);
    assert.equal(body.redditContext.hasPostContext, false);
    assert.equal(body.redditContext.postId, null);
    assert.equal(body.redditContext.subredditName, null);
  });
});
