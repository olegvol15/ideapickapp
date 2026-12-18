import { describe, expect, it, vi } from 'vitest';

vi.mock('@upstash/redis', () => ({ Redis: { fromEnv: () => ({}) } }));

const { parseGuestBudget } = await import('./rate-limit');

describe('parseGuestBudget', () => {
  it('uses the default when unset or empty, as in .env.example', () => {
    expect(parseGuestBudget(undefined)).toBe(40);
    expect(parseGuestBudget('')).toBe(40);
  });

  it('uses the default for values that are not a whole number', () => {
    expect(parseGuestBudget('lots')).toBe(40);
    expect(parseGuestBudget('-5')).toBe(40);
  });

  it('accepts an explicit budget, including 0 to turn guest mode off', () => {
    expect(parseGuestBudget('100')).toBe(100);
    expect(parseGuestBudget('0')).toBe(0);
  });
});
