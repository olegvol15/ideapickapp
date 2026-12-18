import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Ratelimit } from '@upstash/ratelimit';

interface FakeLimiter {
  remaining: number;
  getRemaining: ReturnType<typeof vi.fn>;
  limit: ReturnType<typeof vi.fn>;
}

function fakeLimiter(remaining: number): FakeLimiter {
  const fake: FakeLimiter = {
    remaining,
    getRemaining: vi.fn(async () => ({ remaining: fake.remaining, reset: Date.now() + 1000 })),
    limit: vi.fn(async () => {
      fake.remaining -= 1;
      return { success: fake.remaining >= 0, reset: Date.now() + 1000 };
    }),
  };
  return fake;
}

const budget = fakeLimiter(10);
vi.mock('../rate-limit', () => ({ guestBudgetLimiter: budget }));
vi.mock('./server', () => ({ createClient: vi.fn() }));

const { checkCallerLimits } = await import('./auth');

const asLimiter = (f: FakeLimiter) => f as unknown as Ratelimit;
const guest = { key: 'ip:1.1.1.1', isGuest: true, user: null };
const member = { key: 'user-1', isGuest: false, user: null };

describe('checkCallerLimits', () => {
  beforeEach(() => {
    budget.remaining = 10;
    budget.limit.mockClear();
  });

  it('consumes nothing when any window is exhausted', async () => {
    const hourly = fakeLimiter(5);
    const daily = fakeLimiter(0);

    await expect(
      checkCallerLimits(member, { user: [asLimiter(hourly), asLimiter(daily)], guest: [] })
    ).rejects.toMatchObject({ statusCode: 429 });

    expect(hourly.limit).not.toHaveBeenCalled();
    expect(daily.limit).not.toHaveBeenCalled();
  });

  it('charges guests against their IP window and the shared budget', async () => {
    const perIp = fakeLimiter(3);

    await checkCallerLimits(guest, { user: [], guest: [asLimiter(perIp)] });

    expect(perIp.limit).toHaveBeenCalledWith('ip:1.1.1.1');
    expect(budget.limit).toHaveBeenCalledWith('global');
  });

  it('does not charge signed-in users to the guest budget', async () => {
    await checkCallerLimits(member, { user: [asLimiter(fakeLimiter(3))], guest: [] });
    expect(budget.limit).not.toHaveBeenCalled();
  });

  it('reports the demo capacity message when the shared budget is spent', async () => {
    budget.remaining = 0;
    await expect(
      checkCallerLimits(guest, { user: [], guest: [asLimiter(fakeLimiter(3))] })
    ).rejects.toThrow(/daily capacity/);
  });
});
