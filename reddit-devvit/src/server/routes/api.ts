import { Hono } from 'hono';
import { context } from '@devvit/web/server';
import type {
  ChallengeResponse,
  ErrorResponse,
  HealthResponse,
  RedditPostContextInfo,
} from '../../shared/api.ts';
import { buildDailyChallengePreview } from '../../shared/dailyChallenge.ts';

export const api = new Hono();

function readRedditPostContext(): RedditPostContextInfo {
  try {
    const postId = typeof context.postId === 'string' && context.postId.length > 0
      ? context.postId
      : null;
    const subredditName =
      typeof context.subredditName === 'string' && context.subredditName.length > 0
        ? context.subredditName
        : null;
    return {
      hasPostContext: postId !== null,
      postId,
      subredditName,
    };
  } catch {
    return {
      hasPostContext: false,
      postId: null,
      subredditName: null,
    };
  }
}

api.get('/health', (c) => {
  return c.json<HealthResponse>({
    type: 'health',
    status: 'ok',
    app: 'coastal-circuit-daily',
    phase: 'phase-1-foundation',
    serverTimeUtc: new Date().toISOString(),
  });
});

api.get('/challenge', (c) => {
  try {
    const redditContext = readRedditPostContext();
    const challenge = buildDailyChallengePreview(new Date(), redditContext);
    return c.json<ChallengeResponse>(challenge, 200);
  } catch (error) {
    console.error('API Challenge Error:', error);
    const message =
      error instanceof Error
        ? `Failed to build challenge preview: ${error.message}`
        : 'Failed to build challenge preview';
    return c.json<ErrorResponse>({ status: 'error', message }, 500);
  }
});
