import { beforeEach, describe, expect, it, vi } from 'vitest';

const getUser = vi.fn();
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser } }),
}));

const { guestKey, resolveCaller } = await import('./caller');

describe('guestKey', () => {
  it('prefers x-real-ip over x-forwarded-for', () => {
    const headers = new Headers({
      'x-real-ip': '1.1.1.1',
      'x-forwarded-for': '9.9.9.9, 2.2.2.2',
    });
    expect(guestKey(headers)).toBe('ip:1.1.1.1');
  });

  it('falls back to the first x-forwarded-for entry', () => {
    const headers = new Headers({ 'x-forwarded-for': ' 9.9.9.9 , 2.2.2.2' });
    expect(guestKey(headers)).toBe('ip:9.9.9.9');
  });

  it('uses a shared key when no address is known', () => {
    expect(guestKey(new Headers())).toBe('ip:unknown');
  });
});

describe('resolveCaller', () => {
  beforeEach(() => getUser.mockReset());

  it('keys a signed-in caller by user id', async () => {
    getUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
    const caller = await resolveCaller(new Request('http://x'));
    expect(caller).toMatchObject({ key: 'user-1', isGuest: false });
  });

  it('keys a guest by IP', async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    const req = new Request('http://x', { headers: { 'x-real-ip': '3.3.3.3' } });
    const caller = await resolveCaller(req);
    expect(caller).toEqual({ key: 'ip:3.3.3.3', isGuest: true, user: null });
  });
});
