import { describe, expect, it } from 'vitest';
import { evidenceScore, scoreTier } from './score-tier';

describe('scoreTier', () => {
  it('maps scores to bands at the boundaries', () => {
    expect(scoreTier(100)).toBe('strong');
    expect(scoreTier(70)).toBe('strong');
    expect(scoreTier(69)).toBe('promising');
    expect(scoreTier(40)).toBe('promising');
    expect(scoreTier(39)).toBe('weak');
    expect(scoreTier(0)).toBe('weak');
  });
});

describe('evidenceScore', () => {
  it('returns the score when evidence was found', () => {
    expect(evidenceScore({ score: 42, totalQuotes: 7 })).toBe(42);
  });

  it('has no score when no evidence was found, even if 0 was stored', () => {
    expect(evidenceScore({ score: 0, totalQuotes: 0 })).toBeUndefined();
    expect(evidenceScore({ totalQuotes: 0 })).toBeUndefined();
  });
});
