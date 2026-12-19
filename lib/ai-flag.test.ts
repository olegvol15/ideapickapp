import { describe, expect, it } from 'vitest';
import { isAiDisabled } from './ai-flag';

describe('isAiDisabled', () => {
  it('is off when unset or empty', () => {
    expect(isAiDisabled(undefined)).toBe(false);
    expect(isAiDisabled('')).toBe(false);
  });

  it('turns on for common truthy values, ignoring case and spaces', () => {
    for (const value of ['true', 'TRUE', ' 1 ', 'yes', 'On']) {
      expect(isAiDisabled(value)).toBe(true);
    }
  });

  it('stays off for anything else', () => {
    for (const value of ['false', '0', 'no', 'off', 'disabled?']) {
      expect(isAiDisabled(value)).toBe(false);
    }
  });
});
