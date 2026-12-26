import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const getUser = vi.fn();
vi.mock('@supabase/ssr', () => ({
  createServerClient: () => ({ auth: { getUser } }),
}));

const { middleware } = await import('./middleware');

const ORIGIN = 'http://localhost:3000';

function post(
  path: string,
  body: string | null,
  headers: Record<string, string> = {}
) {
  return new NextRequest(`${ORIGIN}${path}`, {
    method: 'POST',
    headers,
    ...(body !== null ? { body } : {}),
  });
}

function jsonPost(path: string, payload: unknown = {}) {
  const body = JSON.stringify(payload);
  return post(path, body, {
    'content-type': 'application/json',
    'content-length': String(Buffer.byteLength(body)),
  });
}

describe('middleware API guards', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
    vi.stubEnv('AI_DISABLED', '');
    getUser.mockResolvedValue({ data: { user: null } });
  });

  afterEach(() => vi.unstubAllEnvs());

  it('rejects guests on sign-in-only routes with the app error contract', async () => {
    const res = await middleware(jsonPost('/api/explore-ideas'));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      status: 'error',
      code: 'AUTH_REQUIRED',
      message: 'Authentication required',
      data: {},
    });
  });

  it('lets guests through to guest-capable routes', async () => {
    const res = await middleware(jsonPost('/api/generate', { prompt: 'x' }));
    expect(res.headers.get('x-middleware-next')).toBe('1');
  });

  it('lets signed-in users through to sign-in-only routes', async () => {
    getUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
    const res = await middleware(jsonPost('/api/explore-ideas'));
    expect(res.headers.get('x-middleware-next')).toBe('1');
  });

  it('rejects bodies over 100 KiB with 413', async () => {
    const res = await middleware(
      post('/api/generate', '{}', { 'content-length': String(100 * 1024 + 1) })
    );
    expect(res.status).toBe(413);
    expect(await res.json()).toMatchObject({ code: 'PAYLOAD_TOO_LARGE' });
  });

  it('rejects body requests without Content-Length with 411', async () => {
    const res = await middleware(post('/api/generate', null));
    expect(res.status).toBe(411);
    expect(await res.json()).toMatchObject({ code: 'LENGTH_REQUIRED' });
  });

  it('answers AI routes with 503 when AI is disabled, before auth', async () => {
    vi.stubEnv('AI_DISABLED', 'true');
    const res = await middleware(jsonPost('/api/explore-ideas'));
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ code: 'AI_DISABLED' });
  });

  it('keeps /api/health reachable when AI is disabled', async () => {
    vi.stubEnv('AI_DISABLED', 'true');
    const res = await middleware(new NextRequest(`${ORIGIN}/api/health`));
    expect(res.headers.get('x-middleware-next')).toBe('1');
  });
});
