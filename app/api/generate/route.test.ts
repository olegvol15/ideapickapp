import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { AppError } from '@/lib/errors/app-error';

// A plain function instead of vi.fn(): a spy that returns a rejected promise
// leaves an unhandled rejection in Vitest even when the route catches it.
const limits = { calls: 0, error: null as AppError | null };

vi.mock('@/lib/openai', () => ({ openai: {}, AI_MODEL: 'test-model' }));
vi.mock('@/lib/rate-limit', () => ({
  LIMITS: { generate: { user: [], guest: [] } },
}));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn() } }));
vi.mock('@/lib/api/caller', () => ({
  resolveCaller: async () => ({ key: 'ip:1.1.1.1', isGuest: true, user: null }),
}));
vi.mock('@/lib/supabase/auth', () => ({
  checkCallerLimits: async () => {
    limits.calls += 1;
    if (limits.error) throw limits.error;
  },
}));

const { POST } = await import('./route');

function request(body: unknown) {
  return new NextRequest('http://localhost:3000/api/generate', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/generate before streaming', () => {
  beforeEach(() => {
    limits.calls = 0;
    limits.error = null;
  });

  it('returns 429 with Retry-After as JSON, not as a stream', async () => {
    limits.error = AppError.rateLimit(30_000);

    const res = await POST(request({ prompt: 'tools for translators' }));

    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('30');
    expect(await res.json()).toMatchObject({
      status: 'error',
      code: 'RATE_LIMITED',
      data: { retryAfter: 30 },
    });
  });

  it('rejects invalid input with 400 without spending quota', async () => {
    const res = await POST(request({ prompt: '   ' }));

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: 'VALIDATION_ERROR' });
    expect(limits.calls).toBe(0);
  });
});
